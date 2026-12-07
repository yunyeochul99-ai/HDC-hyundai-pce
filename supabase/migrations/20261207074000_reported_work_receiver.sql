begin;
alter table hdc_v2_private.workflow_events
 add column reported_receiver text,
 drop constraint workflow_events_stage_check,
 add constraint workflow_events_stage_check check (
   stage in ('request','accept','inspection','plan','approve','start','complete','reopen')
     and reported_receiver is null
   or stage='accept_manual' and reported_receiver is not null
     and char_length(btrim(reported_receiver)) between 1 and 100
 );

create function hdc_v2_private.save_reported_receiver(p_record text,p_name text,p_previous bigint)
returns void language plpgsql security definer set search_path='' as $fn$
declare
 v_actor uuid:=auth.uid();
 v_name text:=btrim(coalesce(p_name,''));
 v_editor text;
 v_previous bigint;
 v_current text;
begin
 if not coalesce(hdc_v2_private.is_approved(),false)
    or not exists(select 1 from public.hdc_v2_form_owner where owner_id=v_actor) then
  raise insufficient_privilege;
 end if;
 select display_name into v_editor from public.hdc_v2_profiles where id=v_actor;
 if nullif(btrim(v_editor),'') is null then raise insufficient_privilege; end if;
 if char_length(v_name) not between 1 and 100 then
  raise exception using errcode='22023',message='현장 접수자 이름을 입력하세요.';
 end if;
 perform 1 from public.hdc_v2_records r where r.id=p_record and r.body->>'type'='workorder'
  and not exists (select 1 from public.hdc_v2_work_archives a where a.record_id=r.id and a.archived)
  and not exists (select 1 from public.hdc_v2_inspection_requests i where i.id=r.id)
  for update;
 if not found then raise exception using errcode='22023',message='수정할 수 있는 보전 작업을 찾지 못했습니다.'; end if;
 select id,reported_receiver into v_previous,v_current
 from hdc_v2_private.workflow_events where entity_id=p_record and stage='accept_manual' order by id desc limit 1;
 if v_current=v_name then return; end if;
 if v_previous is distinct from p_previous then
  raise sqlstate 'PT409' using message='접수자가 변경되었습니다. 새로고침 후 다시 확인하세요.';
 end if;
 insert into hdc_v2_private.workflow_events(entity_id,stage,actor_id,actor_name,evidence,reported_receiver)
 values(p_record,'accept_manual',v_actor,v_editor,'현장 접수자 수동 입력',v_name);
end;
$fn$;
create function public.hdc_v2_save_reported_receiver(p_record text,p_name text,p_previous bigint)
returns void language sql security invoker set search_path='' as $fn$
 select hdc_v2_private.save_reported_receiver($1,$2,$3);
$fn$;
revoke all on function hdc_v2_private.save_reported_receiver(text,text,bigint),public.hdc_v2_save_reported_receiver(text,text,bigint) from public,anon,authenticated;
grant execute on function hdc_v2_private.save_reported_receiver(text,text,bigint),public.hdc_v2_save_reported_receiver(text,text,bigint) to authenticated;
commit;
