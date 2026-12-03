-- Keep the current canonical validation intact. Private copies are callable only
-- from the narrow execution RPC below; ordinary save and owner paths are unchanged.
do $migration$
declare v text; v_anchor text;
begin
 v:=pg_get_functiondef('hdc_v2_private.save_record(jsonb)'::regprocedure);
 v_anchor:='v_existing.owner_id <> v_actor and not hdc_v2_private.is_admin()';
 if position(v_anchor in v)=0 then raise exception 'Unexpected record save validator version'; end if;
 v:=replace(v,'FUNCTION hdc_v2_private.save_record(', 'FUNCTION hdc_v2_private.facility_save_record_internal(');
 v:=replace(v,v_anchor,'v_existing.owner_id <> v_actor and not hdc_v2_private.can_record_safety(v_id) and not hdc_v2_private.is_admin()');
 execute v;
 v:=pg_get_functiondef('hdc_v2_private.save_planned_record(jsonb,jsonb)'::regprocedure);
 v_anchor:='v_saved:=hdc_v2_private.save_record(p_record);';
 if position(v_anchor in v)=0 then raise exception 'Unexpected planned save validator version'; end if;
 v:=replace(v,'FUNCTION hdc_v2_private.save_planned_record(', 'FUNCTION hdc_v2_private.facility_save_planned_internal(');
 v:=replace(v,v_anchor,'v_saved:=hdc_v2_private.facility_save_record_internal(p_record);');
 execute v;
end;
$migration$;
revoke all on function hdc_v2_private.facility_save_record_internal(jsonb),
  hdc_v2_private.facility_save_planned_internal(jsonb,jsonb) from public,anon,authenticated;

create function hdc_v2_private.facility_execution_save(p_record text,p_version integer,p_status text,p_actual jsonb,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_row public.hdc_v2_records%rowtype; v_plan jsonb; v_saved jsonb; v_actor uuid:=auth.uid(); v_name text; v_kind text;
begin
 if p_status is null or p_status not in ('진행','완료') or jsonb_typeof(p_actual) is distinct from 'object'
   or char_length(coalesce(btrim(p_note),'')) not between 1 and 2000 then
   raise exception using errcode='22023',message='실제 작업 내용과 등록 단계를 확인하세요.';
 end if;
 if exists(select 1 from jsonb_object_keys(p_actual) k where k not in (
  'actualStartAt','actualEndAt','actualCost','safetyChecked','functionChecked','qualityChecked','productionHandedOver',
  'installInspection','installInspectionDate','installNote','installTrainingChecked','cmAfterMinutes','cmEvidence',
  'cmWaitAfterMinutes','cmWorkersAfter','failurePart','failureCause','failureRemedy','failureEvidence','failureCauseStatus','downtimeStartAt','downtimeEndAt'
 )) then raise exception using errcode='42501',message='시설팀은 승인된 계획을 변경할 수 없습니다.'; end if;
 if not hdc_v2_private.can_record_safety(p_record) then raise insufficient_privilege; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_record,0));
 select * into v_row from public.hdc_v2_records where id=p_record for update;
 if not found or not hdc_v2_private.can_record_safety(p_record) then raise insufficient_privilege; end if;
 if v_row.version is distinct from p_version then raise sqlstate 'PT409' using message='업무 기록이 변경됐습니다. 상세를 다시 열어 주세요.'; end if;
 select assignment_label into v_name from hdc_v2_private.safety_recorders where actor_id=v_actor for share;
 if not found then raise insufficient_privilege; end if;
 select planning into v_plan from public.hdc_v2_work_plans where record_id=p_record for update;
 if v_plan->>'approval' is distinct from '승인' then
   raise exception using errcode='42501',message='공장장이 승인한 작업계획에서만 실행·완료를 등록할 수 있습니다.';
 end if;
 -- Never use the correction/admin path. Its validation differs from execution.
 if hdc_v2_private.is_admin() or exists(select 1 from public.hdc_v2_form_owner where owner_id=v_actor) then
   raise exception using errcode='42501',message='관리자 계정은 기존 실행·완료 화면을 사용하세요.';
 end if;
 v_saved:=hdc_v2_private.facility_save_planned_internal(v_row.body||jsonb_build_object('status',p_status,'version',v_row.version),v_plan||p_actual);
 if v_saved->'planning'->>'approval' is distinct from '승인' then
   raise exception using errcode='42501',message='실제 고액 비용 등 변경에 대한 공장장의 재검토가 필요합니다.';
 end if;
 v_kind:=case when p_status='완료' then '작업 완료 결과: ' else '작업 시작·진행 결과: ' end;
 insert into hdc_v2_private.safety_record_entries(id,record_id,actor_id,actor_name,kind,note)
   values(gen_random_uuid(),p_record,v_actor,v_name,'check',v_kind||left(btrim(p_note),2000-char_length(v_kind)));
 return v_saved;
end;
$$;
create function public.hdc_v2_facility_execution_save(p_record text,p_version integer,p_status text,p_actual jsonb,p_note text)
returns jsonb language sql security invoker set search_path='' as $$
 select hdc_v2_private.facility_execution_save(p_record,p_version,p_status,p_actual,p_note);
$$;
revoke all on function hdc_v2_private.facility_execution_save(text,integer,text,jsonb,text),
 public.hdc_v2_facility_execution_save(text,integer,text,jsonb,text) from public,anon,authenticated;
grant execute on function hdc_v2_private.facility_execution_save(text,integer,text,jsonb,text),
 public.hdc_v2_facility_execution_save(text,integer,text,jsonb,text) to authenticated;

-- The author and factory owner can read submitted entries after closeout.
create or replace function hdc_v2_private.safety_record_view(p_record text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_can boolean; v_owner boolean; v_actor uuid:=auth.uid();
begin
 if v_actor is null or not hdc_v2_private.is_approved() then
   return jsonb_build_object('canWrite',false,'accepted',false,'entries','[]'::jsonb);
 end if;
 v_can:=hdc_v2_private.can_record_safety(p_record);
 v_owner:=exists (select 1 from public.hdc_v2_form_owner o where o.owner_id=v_actor);
 return jsonb_build_object(
   'canWrite',v_can,
   'accepted',(v_can or v_owner) and exists(select 1 from hdc_v2_private.workflow_events where entity_id=p_record and stage='accept'),
   'entries',coalesce((select jsonb_agg(to_jsonb(e)-'actor_id'-'record_id' order by occurred_at,id)
     from hdc_v2_private.safety_record_entries e where e.record_id=p_record and (v_owner or v_can or e.actor_id=v_actor)),'[]'::jsonb));
end;
$$;
