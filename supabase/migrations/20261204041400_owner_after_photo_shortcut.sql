-- Show the same photo-only operation for the designated factory owner.
create or replace function hdc_v2_private.facility_append_after_photos(p_record text,p_version integer,p_photos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_actor uuid:=auth.uid(); v_row public.hdc_v2_records%rowtype; v_item jsonb; v_id text;
 v_existing jsonb; v_ids jsonb:='[]'::jsonb; v_details jsonb:='{}'::jsonb;
 v_owner boolean; v_name text; v_now timestamptz; v_count integer; v_body jsonb;
begin
 -- The dedicated factory owner already has record edit authority.
 v_owner:=hdc_v2_private.is_approved() and exists(select 1 from public.hdc_v2_form_owner where owner_id=v_actor);
 if not v_owner and not hdc_v2_private.can_record_safety(p_record) then raise insufficient_privilege; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_record,0));
 select * into v_row from public.hdc_v2_records where id=p_record for update;
 if not found or v_row.body->>'type' is distinct from 'workorder'
   or coalesce(v_row.body->>'status','') not in ('접수','배정','진행','보류')
   or exists(select 1 from public.hdc_v2_work_archives a where a.record_id=p_record and a.archived)
   or exists(select 1 from public.hdc_v2_inspection_requests i where i.id=p_record) then
   raise insufficient_privilege;
 end if;
 if not v_owner and not hdc_v2_private.can_record_safety(p_record) then raise insufficient_privilege; end if;
 perform 1 from public.hdc_v2_work_plans w where w.record_id=p_record and w.planning->>'approval'='승인' for share;
 if not found then
   raise exception using errcode='42501',message='공장장 승인 후 보수 후 사진을 등록할 수 있습니다.';
 end if;
 if v_row.version is distinct from p_version then
   raise sqlstate 'PT409' using message='업무 기록이 변경됐습니다. 상세를 다시 열어 주세요.';
 end if;
 if v_owner then
   -- Recheck the current owner identity under lock; audit the actual acting account.
   perform 1 from public.hdc_v2_form_owner where owner_id=v_actor for share;
   if not found then raise insufficient_privilege; end if;
   v_name:='공장장';
 else
   select assignment_label into v_name from hdc_v2_private.safety_recorders where actor_id=v_actor for share;
   if not found or v_name is distinct from btrim(v_row.body->>'assignee') then raise insufficient_privilege; end if;
 end if;
 if jsonb_typeof(p_photos) is distinct from 'array' then
   raise exception using errcode='22023',message='추가할 보수 후 사진을 선택하세요.';
 end if;
 v_count:=jsonb_array_length(p_photos);
 v_existing:=coalesce(v_row.body->'photoIds','[]'::jsonb);
 if v_count<1 or v_count+jsonb_array_length(v_existing)>5 then
   raise exception using errcode='22023',message='기존 사진을 포함해 총 5장까지 저장할 수 있습니다.';
 end if;
 for v_item in select value from jsonb_array_elements(p_photos) loop
   if jsonb_typeof(v_item) is distinct from 'object' then raise invalid_parameter_value; end if;
   if (v_item-array['id','part','caption'])<>'{}'::jsonb
     or jsonb_typeof(v_item->'id') is distinct from 'string'
     or jsonb_typeof(v_item->'part') is distinct from 'string'
     or jsonb_typeof(v_item->'caption') is distinct from 'string'
     or char_length(v_item->>'part')>100 or char_length(v_item->>'caption')>500
     or v_item->>'id' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
     raise exception using errcode='22023',message='사진과 부위·설명을 확인하세요.';
   end if;
   v_id:=v_item->>'id';
   if v_existing ? v_id or v_ids ? v_id then
     raise exception using errcode='22023',message='이미 첨부한 사진은 다시 추가할 수 없습니다.';
   end if;
   perform 1 from public.hdc_v2_photos f where f.id=v_id::uuid and f.owner_id=v_actor for share;
   if not found then raise insufficient_privilege; end if;
   v_ids:=v_ids||jsonb_build_array(v_id);
   v_details:=v_details||jsonb_build_object(v_id,(v_item-'id')||'{"stage":"after"}'::jsonb);
 end loop;
 v_now:=clock_timestamp();
 v_body:=v_row.body||jsonb_build_object(
   'photoIds',v_existing||v_ids,
   'photoDetails',coalesce(v_row.body->'photoDetails','{}'::jsonb)||v_details,
   'version',v_row.version+1,'updatedAt',to_char(v_now at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
 );
 update public.hdc_v2_records set body=v_body,version=v_row.version+1,updated_at=v_now where id=p_record;
 insert into hdc_v2_private.safety_record_entries(id,record_id,actor_id,actor_name,kind,note)
 values(gen_random_uuid(),p_record,v_actor,v_name,'check','보수 후 사진 '||v_count||'장 저장');
 return v_body;
end;
$$;
