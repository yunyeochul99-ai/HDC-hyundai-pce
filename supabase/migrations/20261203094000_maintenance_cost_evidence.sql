-- One active comparison per completed work order. Corrections append a revision.
create table hdc_v2_private.cost_evidence(
 id bigint generated always as identity primary key, record_id text not null,
 before_won bigint not null check(before_won between 0 and 1000000000000),
 after_won bigint not null check(after_won between 0 and 1000000000000),
 implementation_won bigint not null check(implementation_won between 0 and 1000000000000),
 verified_on date not null, basis text not null check(char_length(basis) between 10 and 300),
 evidence text not null check(char_length(evidence) between 10 and 500),
 actor_id uuid not null, created_at timestamptz not null default clock_timestamp()
);
create index on hdc_v2_private.cost_evidence(record_id,id desc);
alter table hdc_v2_private.cost_evidence enable row level security;
revoke all on hdc_v2_private.cost_evidence from public,anon,authenticated;
create function hdc_v2_private.cost_evidence_list()
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(e)-'actor_id' order by e.verified_on desc,e.id desc),'[]'::jsonb)
 from (
   select distinct on (c.record_id) c.* from hdc_v2_private.cost_evidence c
   join public.hdc_v2_records r on r.id=c.record_id
   join public.hdc_v2_work_plans p on p.record_id=r.id
   where hdc_v2_private.is_approved() and exists(select 1 from public.hdc_v2_form_owner o where o.owner_id=auth.uid()) and r.body->>'type'='workorder' and r.body->>'status'='완료'
    and substring(p.planning->>'actualEndAt',1,10)<=to_char(c.verified_on,'YYYY-MM-DD')
    and not exists (select 1 from public.hdc_v2_work_archives a where a.record_id=r.id and a.archived)
   order by c.record_id,c.id desc
 ) e;
$$;
create function hdc_v2_private.cost_evidence_add(p_record text,p_previous bigint,p_before bigint,p_after bigint,p_implementation bigint,p_date date,p_basis text,p_evidence text)
returns void language plpgsql security definer set search_path='' as $$
declare v_actual text; v_id bigint;
begin
 if not hdc_v2_private.is_approved() or not exists(select 1 from public.hdc_v2_form_owner where owner_id=auth.uid()) then raise insufficient_privilege; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_record,0));
 select p.planning->>'actualEndAt' into v_actual from public.hdc_v2_records r join public.hdc_v2_work_plans p on p.record_id=r.id
 where r.id=p_record and r.body->>'type'='workorder' and r.body->>'status'='완료'
 and not exists (select 1 from public.hdc_v2_work_archives a where a.record_id=r.id and a.archived)
 for share of r;
 if not found or coalesce(v_actual,'') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$'
   or p_date is null or p_date>(clock_timestamp() at time zone 'Asia/Seoul')::date
   or substring(v_actual,1,10)>to_char(p_date,'YYYY-MM-DD') then
   raise exception using errcode='22023',message='실제 완료일이 확인된 작업만 완료일 이후의 확인일로 등록하세요.';
 end if;
 select max(id) into v_id from hdc_v2_private.cost_evidence where record_id=p_record;
 if v_id is distinct from p_previous then raise sqlstate 'PT409' using message='근거가 변경되었습니다. 다시 조회하세요.'; end if;
 insert into hdc_v2_private.cost_evidence(record_id,before_won,after_won,implementation_won,verified_on,basis,evidence,actor_id)
 values(p_record,p_before,p_after,p_implementation,p_date,btrim(p_basis),btrim(p_evidence),auth.uid());
end;
$$;
create function public.hdc_v2_cost_evidence_list() returns jsonb language sql security invoker stable set search_path='' as $$
 select hdc_v2_private.cost_evidence_list();
$$;
create function public.hdc_v2_cost_evidence_add(p_record text,p_previous bigint,p_before bigint,p_after bigint,p_implementation bigint,p_date date,p_basis text,p_evidence text)
returns void language sql security invoker set search_path='' as $$
 select hdc_v2_private.cost_evidence_add(p_record,p_previous,p_before,p_after,p_implementation,p_date,p_basis,p_evidence);
$$;
revoke all on function hdc_v2_private.cost_evidence_list(),public.hdc_v2_cost_evidence_list(),
 hdc_v2_private.cost_evidence_add(text,bigint,bigint,bigint,bigint,date,text,text),
 public.hdc_v2_cost_evidence_add(text,bigint,bigint,bigint,bigint,date,text,text) from public,anon,authenticated;
grant execute on function hdc_v2_private.cost_evidence_list(),public.hdc_v2_cost_evidence_list(),
 hdc_v2_private.cost_evidence_add(text,bigint,bigint,bigint,bigint,date,text,text),
 public.hdc_v2_cost_evidence_add(text,bigint,bigint,bigint,bigint,date,text,text) to authenticated;
