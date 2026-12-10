create function hdc_v2_private.supplement_completed_cost(p_record text,p_version timestamptz,p_cost bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_plan public.hdc_v2_work_plans%rowtype; v_name text;
begin
 if not coalesce(hdc_v2_private.can_supplement_downtime(p_record),false) then return jsonb_build_object('allowed',false);end if;
 if p_cost is not null then
  if p_cost<0 or p_cost>1000000000000000 then raise exception using errcode='22023',message='실제 비용은 0원 이상의 정수로 입력하세요.';end if;
  perform pg_advisory_xact_lock(hashtextextended(p_record,0));
  perform 1 from public.hdc_v2_records where id=p_record for update;
  if not coalesce(hdc_v2_private.can_supplement_downtime(p_record),false) then raise insufficient_privilege;end if;
  select * into strict v_plan from public.hdc_v2_work_plans where record_id=p_record for update;
  if v_plan.planning->'actualCost'=to_jsonb(p_cost) then
   return hdc_v2_private.completed_downtime(p_record)||jsonb_build_object('cost',v_plan.planning->'actualCost');
  end if;
  if v_plan.updated_at is distinct from p_version then raise sqlstate 'PT409' using message='기록이 변경됐습니다. 다시 열어 최신 내용을 확인하세요.';end if;
  if v_plan.planning->>'actualCost' is not null then raise exception using errcode='22023',message='이미 등록된 실제 비용은 공장장에게 정정을 요청하세요.';end if;
  select display_name into v_name from public.hdc_v2_profiles where id=auth.uid() and approved;
  if nullif(btrim(v_name),'') is null then raise insufficient_privilege;end if;
  update public.hdc_v2_work_plans set planning=planning||jsonb_build_object('actualCost',p_cost),updated_at=clock_timestamp(),updated_by=auth.uid() where record_id=p_record;
  insert into hdc_v2_private.safety_record_entries(id,record_id,actor_id,actor_name,kind,note)
  values(gen_random_uuid(),p_record,auth.uid(),v_name,'check','완료 작업 근거 보완 · 실제 비용 등록');
 end if;
 return (select hdc_v2_private.completed_downtime(p_record)||jsonb_build_object('cost',p.planning->'actualCost') from public.hdc_v2_work_plans p where p.record_id=p_record);
end $$;
create function public.hdc_v2_supplement_completed_cost(p_record text,p_version timestamptz default null,p_cost bigint default null)
returns jsonb language sql security invoker set search_path='' as $$
 select hdc_v2_private.supplement_completed_cost($1,$2,$3);
$$;
revoke all on function hdc_v2_private.supplement_completed_cost(text,timestamptz,bigint),public.hdc_v2_supplement_completed_cost(text,timestamptz,bigint) from public,anon,authenticated;
grant execute on function hdc_v2_private.supplement_completed_cost(text,timestamptz,bigint),public.hdc_v2_supplement_completed_cost(text,timestamptz,bigint) to authenticated;
