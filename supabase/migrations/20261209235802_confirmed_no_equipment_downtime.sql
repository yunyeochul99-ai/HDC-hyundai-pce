do $migration$
declare f text; updated text;
begin
 f:=pg_get_functiondef('hdc_v2_private.save_planned_record(jsonb,jsonb)'::regprocedure);
 updated:=replace(f,'''downtimeStartAt'',''downtimeEndAt''','''downtimeStartAt'',''downtimeEndAt'',''downtimeNone''');
 updated:=replace(updated,'array[''downtimeStartAt'',''downtimeEndAt'',''downtimeNone''] loop','array[''downtimeStartAt'',''downtimeEndAt''] loop');
 if updated=f then raise exception 'Plan downtime fields not found';end if;
 execute updated;
 f:=pg_get_functiondef('hdc_v2_private.facility_execution_save(text,integer,text,jsonb,text)'::regprocedure);
 updated:=replace(f,'''downtimeStartAt'',''downtimeEndAt''','''downtimeStartAt'',''downtimeEndAt'',''downtimeNone''');
 if updated=f then raise exception 'Execution downtime fields not found';end if;
 execute updated;
 f:=pg_get_functiondef('hdc_v2_private.completed_downtime(text)'::regprocedure);
 updated:=replace(f,'''version'',p.updated_at','''none'',coalesce(p.planning->''downtimeNone'',''false''::jsonb),''version'',p.updated_at');
 if updated=f then raise exception 'Completed downtime response not found';end if;
 execute updated;
end $migration$;
alter table public.hdc_v2_work_plans add constraint hdc_v2_downtime_none_consistent check(
 not (planning ? 'downtimeNone') or
 (jsonb_typeof(planning->'downtimeNone')='boolean' and
  (planning->'downtimeNone'='false'::jsonb or
   (coalesce(planning->>'downtimeStartAt','')='' and coalesce(planning->>'downtimeEndAt','')='')))
);
create function hdc_v2_private.confirm_no_downtime(p_record text,p_version timestamptz)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_plan public.hdc_v2_work_plans%rowtype; v_name text;
begin
 if not coalesce(hdc_v2_private.can_supplement_downtime(p_record),false) then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(hashtextextended(p_record,0));
 perform 1 from public.hdc_v2_records where id=p_record for update;
 if not coalesce(hdc_v2_private.can_supplement_downtime(p_record),false) then raise insufficient_privilege;end if;
 select * into strict v_plan from public.hdc_v2_work_plans where record_id=p_record for update;
 if v_plan.planning->'downtimeNone'='true'::jsonb then return hdc_v2_private.completed_downtime(p_record);end if;
 if v_plan.updated_at is distinct from p_version then
  raise sqlstate 'PT409' using message='다른 변경이 저장됐습니다. 기록을 다시 열어 확인하세요.';
 end if;
 if coalesce(v_plan.planning->>'downtimeStartAt','')<>'' or coalesce(v_plan.planning->>'downtimeEndAt','')<>'' then
  raise exception using errcode='22023',message='기존 정지 시각은 공장장 전체 수정에서 확인하세요.';
 end if;
 select display_name into v_name from public.hdc_v2_profiles where id=auth.uid() and approved;
 if nullif(btrim(v_name),'') is null then raise insufficient_privilege;end if;
 update public.hdc_v2_work_plans set planning=planning||'{"downtimeNone":true}'::jsonb,updated_at=clock_timestamp(),updated_by=auth.uid() where record_id=p_record;
 insert into hdc_v2_private.safety_record_entries(id,record_id,actor_id,actor_name,kind,note)
 values(gen_random_uuid(),p_record,auth.uid(),v_name,'check','완료 작업 정지시간 보완 · 설비 정지 없음');
 return hdc_v2_private.completed_downtime(p_record);
end $$;
create function public.hdc_v2_confirm_no_downtime(p_record text,p_version timestamptz)
returns jsonb language sql security invoker set search_path='' as $$
 select hdc_v2_private.confirm_no_downtime($1,$2);
$$;
revoke all on function hdc_v2_private.confirm_no_downtime(text,timestamptz),public.hdc_v2_confirm_no_downtime(text,timestamptz) from public,anon,authenticated;
grant execute on function hdc_v2_private.confirm_no_downtime(text,timestamptz),public.hdc_v2_confirm_no_downtime(text,timestamptz) to authenticated;
