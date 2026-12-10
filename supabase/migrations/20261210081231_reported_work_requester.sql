alter table hdc_v2_private.workflow_events
 add column reported_requester text,
 drop constraint workflow_events_stage_check,
 add constraint workflow_events_stage_check check (
   (stage in ('request','accept','inspection','plan','approve','start','complete','reopen') and reported_receiver is null and reported_requester is null)
   or (stage='accept_manual' and reported_requester is null and reported_receiver is not null and char_length(btrim(reported_receiver)) between 1 and 100)
   or (stage='request_manual' and reported_receiver is null and reported_requester is not null and char_length(btrim(reported_requester)) between 1 and 100 and char_length(btrim(evidence)) between 1 and 500)
 );
create function hdc_v2_private.save_reported_requester(p_record text,p_name text,p_evidence text,p_previous bigint)
returns void language plpgsql security definer set search_path='' as $fn$
declare
 v_actor uuid:=auth.uid();
 v_editor text;
 v_name text:=btrim(coalesce(p_name,''));
 v_evidence text:=btrim(coalesce(p_evidence,''));
 v_previous hdc_v2_private.workflow_events%rowtype;
begin
 if not coalesce(hdc_v2_private.is_approved(),false)
    or not exists(select 1 from public.hdc_v2_form_owner where owner_id=v_actor) then
  raise insufficient_privilege;
 end if;
 select display_name into v_editor from public.hdc_v2_profiles where id=v_actor;
 if nullif(btrim(v_editor),'') is null then raise insufficient_privilege; end if;
 if char_length(v_name) not between 1 and 100 or char_length(v_evidence) not between 1 and 500 then
  raise exception using errcode='22023',message='실제 요청자 이름과 확인 근거를 입력하세요.';
 end if;
 perform 1 from public.hdc_v2_records r where r.id=p_record and r.body->>'type'='workorder'
  and not exists(select 1 from public.hdc_v2_work_archives a where a.record_id=r.id and a.archived)
  and not exists(select 1 from public.hdc_v2_inspection_requests i where i.id=r.id)
  for update;
 if not found then raise exception using errcode='22023',message='수정할 수 있는 보전 작업을 찾지 못했습니다.'; end if;
 select * into v_previous from hdc_v2_private.workflow_events
 where entity_id=p_record and stage='request_manual' order by id desc limit 1;
 if v_previous.reported_requester=v_name and v_previous.evidence=v_evidence then return; end if;
 if v_previous.id is distinct from p_previous then
  raise sqlstate 'PT409' using message='요청자가 변경되었습니다. 새로고침 후 다시 확인하세요.';
 end if;
 insert into hdc_v2_private.workflow_events(entity_id,stage,actor_id,actor_name,evidence,reported_requester)
 values(p_record,'request_manual',v_actor,v_editor,v_evidence,v_name);
end;
$fn$;
create function public.hdc_v2_save_reported_requester(p_record text,p_name text,p_evidence text,p_previous bigint)
returns void language sql security invoker set search_path='' as $fn$
 select hdc_v2_private.save_reported_requester($1,$2,$3,$4);
$fn$;
revoke all on function hdc_v2_private.save_reported_requester(text,text,text,bigint),public.hdc_v2_save_reported_requester(text,text,text,bigint) from public,anon,authenticated;
grant execute on function hdc_v2_private.save_reported_requester(text,text,text,bigint),public.hdc_v2_save_reported_requester(text,text,text,bigint) to authenticated;
