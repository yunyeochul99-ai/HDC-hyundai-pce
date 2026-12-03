-- Prepared for reviewed deployment. Apply the schema before the UI.
-- Activate the independent database schedule only after the read-only preview and UI smoke test.
begin;

create table hdc_v2_private.preventive_inbox (
  id uuid primary key default gen_random_uuid(),
  equipment_id text not null,
  title text not null,
  kind text not null check (kind in ('special','일일','주간','월간')),
  template_id text,
  period_key date not null,
  due_on date not null,
  items jsonb not null check (jsonb_typeof(items)='array' and jsonb_array_length(items) between 1 and 100),
  reason text not null default '',
  created_at timestamptz not null default now(),
  requested_by uuid references auth.users(id),
  requested_name text,
  completed_at timestamptz,
  completed_by uuid references auth.users(id),
  inspection_id text unique,
  check ((kind='special')=(requested_by is not null))
);
create unique index preventive_occurrence on hdc_v2_private.preventive_inbox(template_id,period_key) where template_id is not null;
create index preventive_pending on hdc_v2_private.preventive_inbox(due_on,created_at) where completed_at is null;
alter table hdc_v2_private.preventive_inbox enable row level security;
revoke all on hdc_v2_private.preventive_inbox from public,anon,authenticated;

create table hdc_v2_private.preventive_intake_runs (
  kst_day date primary key,
  completed_at timestamptz not null default now(),
  inserted integer not null
);
alter table hdc_v2_private.preventive_intake_runs enable row level security;
revoke all on hdc_v2_private.preventive_intake_runs from public,anon,authenticated;

create function hdc_v2_private.can_use_preventive_inbox() returns boolean
language sql stable security definer set search_path='' as $fn$
 select auth.uid() is not null and hdc_v2_private.is_approved() and (
   exists(select 1 from hdc_v2_private.safety_recorders where actor_id=auth.uid()) or
   exists(select 1 from public.hdc_v2_form_owner where owner_id=auth.uid())
 );
$fn$;

create function hdc_v2_private.preventive_slot_date(p_date date,p_cycle text,p_slot int) returns date
language sql immutable set search_path='' as $fn$
 with month_range as (
   select date_trunc('month',p_date::timestamp)::date as first_on,
          (date_trunc('month',p_date::timestamp)+interval '1 month - 1 day')::date as last_on
 ), targets as (
   select first_on,last_on, first_on+(p_slot-1)*7 as week_start from month_range
 )
 select case
   when p_cycle='일일' then date_trunc('week',p_date::timestamp)::date+(p_slot-1)
   when p_cycle='월간' and extract(month from p_date)=p_slot
     then first_on+case when extract(isodow from first_on)=7 then 1 else 0 end
   when p_cycle='주간' and least(week_start+case when extract(isodow from week_start)=7 then 1 else 0 end,last_on)=last_on
     then last_on-case when extract(isodow from last_on)=7 then 1 else 0 end
   when p_cycle='주간' then week_start+case when extract(isodow from week_start)=7 then 1 else 0 end
 end from targets;
$fn$;

-- Preserve the existing grade, Korean title, ID ordering and slot spans. Never manufacture a criterion.
create function hdc_v2_private.preventive_candidates()
returns table (template_id text, equipment_id text, equipment_name text, title text, cycle text, slot int, items jsonb)
language sql stable security definer set search_path='' as $fn$
 with seed as (select payload from public.hdc_v2_seed where key='factory'),
 assets_all as (
  select e->>'id' id,e body,0 source_rank from seed cross join lateral jsonb_array_elements(payload->'equipment') e
  union all select id,body,1 from public.hdc_v2_custom_equipment
 ), assets as (
  select distinct on (id) id,body from assets_all where id is not null order by id,source_rank
 ), sources_all as (
  select t->>'id' id,t body,0 source_rank from seed cross join lateral jsonb_array_elements(payload->'checklists') t
  union all select id,body,1 from public.hdc_v2_custom_checklists
 ), sources as (
  select distinct on(s.id) s.id,s.body from sources_all s
  where s.id is not null and not exists (select 1 from public.hdc_v2_form_archives a where a.template_id=s.id and a.state='approved')
  order by s.id,s.source_rank
 ), expanded as (
  select k.code||a.id template_id,a.id equipment_id,a.body->>'name' equipment_name,
         left((a.body->>'name')||' '||k.cycle||'점검',200) title,a.body->>'grade' grade,
         k.cycle,k.span,k.source_pattern
  from assets a
  cross join (values
   ('AUTO-DAILY-','일일',6,'일일|매일|시업|daily|(^|[[:space:]])1일'),
   ('AUTO-WEEKLY-','주간',5,'주간|매주|주[[:space:]]*1회|(^|[[:space:]])1주|weekly'),
   ('AUTO-MONTHLY-','월간',12,'월간|매월|월[[:space:]]*1회|(^|[[:space:]])1개월|monthly')
  ) as k(code,cycle,span,source_pattern)
  where coalesce(a.body->>'isStatutoryTarget','false')<>'true'
   and not exists (select 1 from public.hdc_v2_equipment_lifecycle l where l.equipment_id=a.id and l.status='retired')
   and not exists (select 1 from public.hdc_v2_form_archives f where f.template_id=k.code||a.id and f.state='approved')
 ), ranked as (
  select e.*,(((row_number() over (partition by e.cycle order by
     case e.grade when 'A' then 0 when 'B' then 1 when 'C' then 2 else 3 end,
     e.title collate pg_catalog."ko-x-icu", e.template_id collate pg_catalog."en-x-icu"))-1)%e.span+1)::int slot
  from expanded e
 )
 select r.template_id,r.equipment_id,r.equipment_name,r.title,r.cycle,r.slot,x.items
 from ranked r left join lateral (
   select case when bool_or(i.name='' or i.criteria='' or i.criteria ~ '현장 확인 필요|기준 미등록|기준 미확인') then null
               else jsonb_agg(jsonb_build_object('name',i.name,'criteria',i.criteria) order by i.name,i.criteria) end items
   from (
    select distinct btrim(coalesce(a->>'name','')) name,btrim(coalesce(a->>'criteria','')) criteria
    from sources s cross join lateral jsonb_array_elements(s.body->'items') a
    where s.body->>'equipment'=r.equipment_id and s.body->>'cycle'~*r.source_pattern
    order by 1,2 limit 100
   ) i
 ) x on true;
$fn$;

create function hdc_v2_private.populate_preventive_inbox(p_date date default (now() at time zone 'Asia/Seoul')::date)
returns integer language plpgsql security definer set search_path='' as $fn$
declare inserted int;
begin
 if p_date is null or extract(isodow from p_date)=7 then return 0; end if;
 insert into hdc_v2_private.preventive_inbox(equipment_id,title,kind,template_id,period_key,due_on,items)
 select c.equipment_id,c.title,c.cycle,c.template_id,
        (case when c.cycle='일일' then date_trunc('week',p_date::timestamp) else date_trunc('month',p_date::timestamp) end)::date,
        p_date,c.items
 from hdc_v2_private.preventive_candidates() c
 where c.items is not null and hdc_v2_private.preventive_slot_date(p_date,c.cycle,c.slot)=p_date
 on conflict(template_id,period_key) where template_id is not null do nothing;
 get diagnostics inserted=row_count;
 insert into hdc_v2_private.preventive_intake_runs(kst_day,inserted) values(p_date,inserted)
   on conflict(kst_day) do update set completed_at=now(),inserted=preventive_intake_runs.inserted+excluded.inserted;
 return inserted;
end;$fn$;

create function hdc_v2_private.get_preventive_inbox() returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare d date:=(now() at time zone 'Asia/Seoul')::date;
begin
 if not hdc_v2_private.can_use_preventive_inbox() then return jsonb_build_object('allowed',false); end if;
 return jsonb_build_object(
   'allowed',true,'date',d,
   'run_confirmed',exists(select 1 from hdc_v2_private.preventive_intake_runs where kst_day=d),
   'workday',extract(isodow from d)<>7,
   'tasks',(with candidates as materialized (select template_id,items from hdc_v2_private.preventive_candidates()) select coalesce(jsonb_agg(to_jsonb(q) order by
       case when q.kind='special' and q.due_on=d then 0 when q.kind='special' then 1 when q.due_on<d then 2 else 3 end,
       q.due_on, q.created_at desc,q.id),'[]'::jsonb)
     from (select i.id,i.equipment_id,i.title,i.kind,i.due_on,i.reason,i.items,
                  i.requested_name,i.created_at,i.completed_at,i.inspection_id,
                  hdc_v2_private.hub_equipment(i.equipment_id)->>'name' equipment_name,
                  exists(select 1 from public.hdc_v2_equipment_lifecycle l where l.equipment_id=i.equipment_id and l.status='retired')
                    or (i.template_id is not null and not exists(select 1 from candidates c where c.template_id=i.template_id and c.items=i.items)) blocked
           from hdc_v2_private.preventive_inbox i
           where i.due_on<=d and (i.completed_at is null or (i.completed_at at time zone 'Asia/Seoul')::date=d)
          ) q),
   'unready',(select coalesce(jsonb_agg(jsonb_build_object('id',c.template_id,'title',c.title,'cycle',c.cycle)
                    order by c.cycle,c.title,c.template_id),'[]'::jsonb)
             from hdc_v2_private.preventive_candidates() c
             where c.items is null and hdc_v2_private.preventive_slot_date(d,c.cycle,c.slot)=d)
 );
end;$fn$;

create function hdc_v2_private.add_special_preventive(p_id uuid,p_equipment text,p_reason text,p_criterion text)
returns uuid language plpgsql security definer set search_path='' as $fn$
declare e jsonb; d date:=(now() at time zone 'Asia/Seoul')::date; v_actor uuid:=auth.uid(); q hdc_v2_private.preventive_inbox%rowtype;
begin
 if not hdc_v2_private.can_use_preventive_inbox() then raise insufficient_privilege; end if;
 if extract(isodow from d)=7 then raise exception using errcode='22023',message='일요일 특별 작업은 기존 긴급 승인 절차를 사용하세요.'; end if;
 if p_id is null or char_length(btrim(coalesce(p_reason,''))) not between 1 and 500
    or char_length(btrim(coalesce(p_criterion,''))) not between 1 and 300 then
   raise exception using errcode='22023',message='특별점검 사유와 현장 확인 항목을 입력하세요.';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('special-preventive:'||p_id,0));
 select * into q from hdc_v2_private.preventive_inbox where id=p_id;
 if found then
   if q.kind='special' and q.requested_by=v_actor and q.equipment_id=p_equipment
     and q.reason=btrim(p_reason) and q.items->0->>'criteria'=btrim(p_criterion) then return q.id; end if;
   raise sqlstate 'PT409' using message='접수 내용이 변경되었습니다. 기존 특별점검을 확인하세요.';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('equipment:'||p_equipment,0));
 e:=hdc_v2_private.hub_equipment(p_equipment);
 if e is null or coalesce(e->>'isStatutoryTarget','false')='true' or
    exists(select 1 from public.hdc_v2_equipment_lifecycle l where l.equipment_id=p_equipment and l.status='retired') then
   raise exception using errcode='22023',message='사용 중인 설비를 선택하세요. 법정검사는 기존 절차를 사용하세요.';
 end if;
 insert into hdc_v2_private.preventive_inbox(id,equipment_id,title,kind,period_key,due_on,items,reason,requested_by,requested_name)
 select p_id,p_equipment,left((e->>'name')||' 특별점검',200),'special',d,d,
   jsonb_build_array(jsonb_build_object('name','특별점검','criteria',btrim(p_criterion))),
   btrim(p_reason),v_actor,display_name from public.hdc_v2_profiles where id=v_actor;
 return p_id;
end;$fn$;

create function hdc_v2_private.finish_preventive_inbox(p_task uuid,p_record jsonb) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare q hdc_v2_private.preventive_inbox%rowtype; e jsonb; d date:=(now() at time zone 'Asia/Seoul')::date;
 a uuid:=auth.uid(); n text; saved jsonb; v_items jsonb; v_status text;
begin
 if not hdc_v2_private.can_use_preventive_inbox() then raise insufficient_privilege; end if;
 select * into q from hdc_v2_private.preventive_inbox where id=p_task for update;
 if not found or q.due_on>d then raise exception using errcode='22023',message='접수된 오늘·미완료 점검을 다시 선택하세요.'; end if;
 if q.completed_at is not null then
   if q.completed_by=a and q.inspection_id=p_record->>'id' then
     select body into saved from public.hdc_v2_records where id=q.inspection_id;
     if saved is not null then return saved; end if;
   end if;
   raise sqlstate 'PT409' using message='이미 결과가 등록된 점검입니다. 목록을 확인하세요.';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('equipment:'||q.equipment_id,0));
 e:=hdc_v2_private.hub_equipment(q.equipment_id);
 if e is null or exists(select 1 from public.hdc_v2_equipment_lifecycle l where l.equipment_id=q.equipment_id and l.status='retired')
   or (q.template_id is not null and not exists(select 1 from hdc_v2_private.preventive_candidates() c where c.template_id=q.template_id and c.items=q.items)) then
   raise sqlstate 'PT409' using message='설비 또는 점검 기준이 바뀌었습니다. 시설팀이 기준을 확인해 주세요.';
 end if;
 if p_record->>'type' is distinct from 'inspection' or p_record->>'equipmentId' is distinct from q.equipment_id
   or p_record->>'version' is distinct from '0' or jsonb_typeof(p_record->'items') is distinct from 'array' then
   raise exception using errcode='22023',message='해당 설비의 새 점검 결과를 등록하세요.';
 end if;
 v_items:=p_record->'items';
 if jsonb_array_length(v_items)<>jsonb_array_length(q.items)
   or exists(select 1 from jsonb_array_elements(v_items) with ordinality v(x,pos)
      where v.x->>'name' is distinct from q.items->((v.pos-1)::int)->>'name'
         or v.x->>'standard' is distinct from q.items->((v.pos-1)::int)->>'criteria'
         or coalesce(v.x->>'result','') not in ('양호','불량','해당없음')
         or (v.x->>'result'='해당없음' and btrim(coalesce(v.x->>'note',''))='')) then
   raise exception using errcode='22023',message='현재 접수의 모든 항목을 확인하고 해당없음에는 사유를 적으세요.';
 end if;
 if exists(select 1 from public.hdc_v2_records where id=p_record->>'id') then
   raise sqlstate 'PT409' using message='이미 사용한 기록 번호입니다.';
 end if;
 select display_name into n from public.hdc_v2_profiles where id=a;
 v_status:=case when exists(select 1 from jsonb_array_elements(v_items) u where u->>'result'='불량') then '접수' else '완료' end;
 saved:=hdc_v2_private.save_planned_record(p_record||jsonb_build_object(
   'title',q.title,'equipmentName',e->>'name','assignee',n,'date',d,'dueDate',q.due_on,
   'status',v_status,'priority',case when q.kind='special' then '높음' else '보통' end),null);
 update hdc_v2_private.preventive_inbox set completed_at=now(),completed_by=a,inspection_id=saved->>'id' where id=q.id;
 return saved;
end;$fn$;

create function public.hdc_v2_preventive_inbox() returns jsonb language sql stable security invoker set search_path='' as $fn$
 select hdc_v2_private.get_preventive_inbox();
$fn$;
create function public.hdc_v2_add_special_preventive(uuid,text,text,text) returns uuid language sql security invoker set search_path='' as $fn$
 select hdc_v2_private.add_special_preventive($1,$2,$3,$4);
$fn$;
create function public.hdc_v2_finish_preventive_inbox(uuid,jsonb) returns jsonb language sql security invoker set search_path='' as $fn$
 select hdc_v2_private.finish_preventive_inbox($1,$2);
$fn$;

revoke all on function hdc_v2_private.can_use_preventive_inbox(),
 hdc_v2_private.preventive_slot_date(date,text,int),hdc_v2_private.preventive_candidates(),hdc_v2_private.populate_preventive_inbox(date),
 hdc_v2_private.get_preventive_inbox(),hdc_v2_private.add_special_preventive(uuid,text,text,text),hdc_v2_private.finish_preventive_inbox(uuid,jsonb),
 public.hdc_v2_preventive_inbox(),public.hdc_v2_add_special_preventive(uuid,text,text,text),public.hdc_v2_finish_preventive_inbox(uuid,jsonb)
 from public,anon,authenticated;
grant execute on function hdc_v2_private.get_preventive_inbox(),hdc_v2_private.add_special_preventive(uuid,text,text,text),
 hdc_v2_private.finish_preventive_inbox(uuid,jsonb),public.hdc_v2_preventive_inbox(),
 public.hdc_v2_add_special_preventive(uuid,text,text,text),public.hdc_v2_finish_preventive_inbox(uuid,jsonb)
 to authenticated;
commit;
