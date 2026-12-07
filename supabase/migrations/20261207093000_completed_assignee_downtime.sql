begin;
create function hdc_v2_private.can_supplement_downtime(p_record text)
returns boolean language sql stable security definer set search_path='' as $$
 select hdc_v2_private.is_approved() and exists(
  select 1 from public.hdc_v2_records r
  join public.hdc_v2_work_plans p on p.record_id=r.id
  where r.id=p_record and r.body->>'type'='workorder' and r.body->>'status'='완료'
   and not exists(select 1 from public.hdc_v2_work_archives a where a.record_id=r.id and a.archived)
   and (exists(select 1 from public.hdc_v2_form_owner o where o.owner_id=auth.uid())
    or exists(select 1 from hdc_v2_private.safety_recorders s where s.actor_id=auth.uid()
      and s.assignment_label=btrim(r.body->>'assignee')))
 );
$$;

create function hdc_v2_private.completed_downtime(p_record text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not coalesce(hdc_v2_private.can_supplement_downtime(p_record),false) then
  return jsonb_build_object('allowed',false);
 end if;
 return (select jsonb_build_object('allowed',true,'start',coalesce(p.planning->>'downtimeStartAt',''),
  'end',coalesce(p.planning->>'downtimeEndAt',''),'version',p.updated_at)
  from public.hdc_v2_work_plans p where p.record_id=p_record);
end;
$$;

create function hdc_v2_private.save_completed_downtime(p_record text,p_version timestamptz,p_start text,p_end text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_plan public.hdc_v2_work_plans%rowtype;
 v_actor uuid:=auth.uid();
 v_name text;
 v_start timestamp;
 v_end timestamp;
 v_old_start text;
 v_old_end text;
begin
 if not coalesce(hdc_v2_private.can_supplement_downtime(p_record),false) then raise insufficient_privilege; end if;
 if coalesce(p_start,'') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$'
   or coalesce(p_end,'') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$' then
  raise exception using errcode='22023',message='실제 설비 정지와 생산 재가동 일시를 모두 입력하세요.';
 end if;
 v_start:=p_start::timestamp; v_end:=p_end::timestamp;
 if v_end<=v_start or v_end>(now() at time zone 'Asia/Seoul') then
  raise exception using errcode='22023',message='재가동은 정지 이후여야 하며 미래 시각은 입력할 수 없습니다.';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_record,0));
 perform 1 from public.hdc_v2_records where id=p_record for update;
 if not coalesce(hdc_v2_private.can_supplement_downtime(p_record),false) then raise insufficient_privilege; end if;
 select * into strict v_plan from public.hdc_v2_work_plans where record_id=p_record for update;
 v_old_start:=nullif(v_plan.planning->>'downtimeStartAt','');
 v_old_end:=nullif(v_plan.planning->>'downtimeEndAt','');
 if v_old_start=p_start and v_old_end=p_end then return hdc_v2_private.completed_downtime(p_record); end if;
 if v_plan.updated_at is distinct from p_version then
  raise sqlstate 'PT409' using message='작업이 변경되었습니다. 다시 열고 최신 기록을 확인하세요.';
 end if;
 if (v_old_start is not null and v_old_start<>p_start) or (v_old_end is not null and v_old_end<>p_end) then
  raise exception using errcode='22023',message='기존에 입력된 시각은 공장장 전체 수정에서 정정하세요.';
 end if;
 select display_name into v_name from public.hdc_v2_profiles where id=v_actor and approved;
 if nullif(btrim(v_name),'') is null then raise insufficient_privilege; end if;
 update public.hdc_v2_work_plans
 set planning=jsonb_set(jsonb_set(planning,'{downtimeStartAt}',to_jsonb(p_start)), '{downtimeEndAt}',to_jsonb(p_end)),
  updated_at=clock_timestamp(),updated_by=v_actor
 where record_id=p_record;
 insert into hdc_v2_private.safety_record_entries(id,record_id,actor_id,actor_name,kind,note)
 values(gen_random_uuid(),p_record,v_actor,v_name,'check',
  '완료 작업 정지시간 보완 · 정지 '||p_start||' / 재가동 '||p_end||' (한국시간)');
 return hdc_v2_private.completed_downtime(p_record);
end;
$$;

create function public.hdc_v2_completed_downtime(p_record text)
returns jsonb language sql security invoker set search_path='' as $$
 select hdc_v2_private.completed_downtime($1);
$$;
create function public.hdc_v2_save_completed_downtime(p_record text,p_version timestamptz,p_start text,p_end text)
returns jsonb language sql security invoker set search_path='' as $$
 select hdc_v2_private.save_completed_downtime($1,$2,$3,$4);
$$;

revoke all on function hdc_v2_private.can_supplement_downtime(text),hdc_v2_private.completed_downtime(text),
 hdc_v2_private.save_completed_downtime(text,timestamptz,text,text),public.hdc_v2_completed_downtime(text),
 public.hdc_v2_save_completed_downtime(text,timestamptz,text,text) from public,anon,authenticated;
grant execute on function hdc_v2_private.completed_downtime(text),
 hdc_v2_private.save_completed_downtime(text,timestamptz,text,text),public.hdc_v2_completed_downtime(text),
 public.hdc_v2_save_completed_downtime(text,timestamptz,text,text) to authenticated;
commit;
