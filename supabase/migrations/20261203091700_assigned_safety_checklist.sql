-- Edit only existing facility checklist results and measurements. The assignment,
-- approval, status, record owner, checklist definitions and photos stay unchanged.
create function hdc_v2_private.safety_checklist_save(p_record text,p_version integer,p_changes jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_row public.hdc_v2_records%rowtype;
  v_actor uuid:=auth.uid(); v_name text;
  v_items jsonb; v_change jsonb; v_old jsonb; v_new jsonb;
  v_index integer; v_seen integer[]:=array[]::integer[];
  v_result text; v_value text; v_log text;
  v_saved jsonb; v_time timestamptz;
begin
  if not hdc_v2_private.can_record_safety(p_record) then
    raise exception using errcode='42501',message='현재 계정에 이 담당 건의 점검 항목 기록 권한이 없습니다.';
  end if;
  select * into v_row from public.hdc_v2_records where id=p_record for update;
  if not found or not hdc_v2_private.can_record_safety(p_record) then
    raise exception using errcode='42501',message='담당자 또는 작업 상태가 변경되었습니다.';
  end if;
  select assignment_label into v_name from hdc_v2_private.safety_recorders where actor_id=v_actor for share;
  if not found then raise exception using errcode='42501',message='기전·안전 기록 권한이 해제되었습니다.'; end if;
  if v_row.version is distinct from p_version then
    raise sqlstate 'PT409' using message='기록이 변경되었습니다. 최신 상세를 다시 열어 주세요.';
  end if;
  v_items:=v_row.body->'items';
  if jsonb_typeof(v_items) is distinct from 'array' or jsonb_typeof(p_changes) is distinct from 'array' then
    raise exception using errcode='22023',message='기존 점검 항목과 변경 내용을 확인해 주세요.';
  end if;
  if jsonb_array_length(p_changes) not between 1 and 100 then
    raise exception using errcode='22023',message='변경 항목 수를 확인해 주세요.';
  end if;
  for v_change in select value from jsonb_array_elements(p_changes) loop
    if jsonb_typeof(v_change) is distinct from 'object'
      or jsonb_typeof(v_change->'index') is distinct from 'number'
      or coalesce(v_change->>'index','') !~ '^[0-9]{1,3}$'
      or jsonb_typeof(v_change->'result') is distinct from 'string'
      or jsonb_typeof(v_change->'value') is distinct from 'string' then
      raise exception using errcode='22023',message='항목 번호, 판정, 측정값 또는 메모를 확인해 주세요.';
    end if;
    if (v_change-'index'-'result'-'value')<>'{}'::jsonb then
      raise exception using errcode='22023',message='점검 결과와 측정값 또는 메모만 변경할 수 있습니다.';
    end if;
    v_index:=(v_change->>'index')::integer;
    v_old:=v_items->v_index;
    if v_index=any(v_seen) or jsonb_typeof(v_old) is distinct from 'object' then
      raise exception using errcode='22023',message='기존 항목만 한 번씩 입력해 주세요.';
    end if;
    v_seen:=array_append(v_seen,v_index);
    v_result:=v_change->>'result'; v_value:=btrim(v_change->>'value');
    if (v_result not in ('양호','불량','해당없음')
        and not (v_result='미점검' and (v_old->>'result') is not distinct from '미점검'))
      or char_length(v_value)>100 then
      raise exception using errcode='22023',message='판정 또는 메모 길이를 확인해 주세요.';
    end if;
    if (v_old->>'result') is not distinct from v_result and coalesce(v_old->>'value','')=v_value then continue; end if;
    v_new:=v_old||jsonb_build_object('result',v_result,'value',v_value);
    v_items:=jsonb_set(v_items,array[v_index::text],v_new,false);
    v_log:=format('점검 항목 %s · %s: %s → %s%s',
      v_index+1,left(coalesce(v_old->>'name',''),250),coalesce(v_old->>'result','미기록'),v_result,
      case when coalesce(v_old->>'value','')=v_value then ''
           else format(' · 측정값/메모: %s → %s',left(coalesce(nullif(v_old->>'value',''),'없음'),100),coalesce(nullif(v_value,''),'없음')) end);
    insert into hdc_v2_private.safety_record_entries(id,record_id,actor_id,actor_name,kind,note)
      values(gen_random_uuid(),p_record,v_actor,v_name,'check',v_log);
  end loop;
  if v_items is not distinct from v_row.body->'items' then return v_row.body; end if;
  v_time:=clock_timestamp();
  v_saved:=v_row.body||jsonb_build_object('items',v_items,'version',v_row.version+1,
    'updatedAt',to_char(v_time at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
  update public.hdc_v2_records set body=v_saved,version=v_row.version+1,updated_at=v_time where id=p_record;
  return v_saved;
end;
$$;

create function public.hdc_v2_safety_checklist_save(p_record text,p_version integer,p_changes jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select hdc_v2_private.safety_checklist_save(p_record,p_version,p_changes);
$$;
revoke all on function hdc_v2_private.safety_checklist_save(text,integer,jsonb),
  public.hdc_v2_safety_checklist_save(text,integer,jsonb) from public, anon, authenticated;
grant execute on function hdc_v2_private.safety_checklist_save(text,integer,jsonb),
  public.hdc_v2_safety_checklist_save(text,integer,jsonb) to authenticated;
