-- Identity-bound, operator-managed role for recording decisions, not controlling equipment.
create table hdc_v2_private.safety_recorders (
  actor_id uuid primary key references auth.users(id) on delete cascade,
  assignment_label text unique not null check (char_length(btrim(assignment_label)) between 1 and 100)
);
create table hdc_v2_private.safety_record_entries (
  id uuid primary key,
  record_id text not null,
  actor_id uuid not null,
  actor_name text not null,
  kind text not null check (kind in ('accept','check','disassembly','stop','restart')),
  note text not null check (char_length(btrim(note)) between 1 and 2000),
  occurred_at timestamptz not null default clock_timestamp()
);
create index on hdc_v2_private.safety_record_entries(record_id, occurred_at, id);
alter table hdc_v2_private.safety_recorders enable row level security;
alter table hdc_v2_private.safety_record_entries enable row level security;
revoke all on hdc_v2_private.safety_recorders, hdc_v2_private.safety_record_entries from public, anon, authenticated;

create function hdc_v2_private.can_record_safety(p_record text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.hdc_v2_records r
    join public.hdc_v2_form_owner o on o.owner_id=r.owner_id
    join hdc_v2_private.safety_recorders g on g.actor_id=auth.uid()
     and g.assignment_label=btrim(r.body->>'assignee')
    where r.id=p_record and r.body->>'type'='workorder'
      and r.body->>'status' in ('접수','배정','진행','보류')
      and not exists (select 1 from public.hdc_v2_work_archives a where a.record_id=r.id and a.archived)
      and not exists (select 1 from public.hdc_v2_inspection_requests i where i.id=r.id)
      and hdc_v2_private.is_approved()
  );
$$;
revoke all on function hdc_v2_private.can_record_safety(text) from public, anon, authenticated;

create function hdc_v2_private.safety_record_view(p_record text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_can boolean; v_owner boolean;
begin
  v_can := hdc_v2_private.can_record_safety(p_record);
  v_owner := hdc_v2_private.is_approved()
    and exists (select 1 from public.hdc_v2_form_owner o where o.owner_id=auth.uid());
  if not v_can and not v_owner then
    return jsonb_build_object('canWrite',false,'accepted',false,'entries','[]'::jsonb);
  end if;
  return jsonb_build_object(
    'canWrite',v_can,
    'accepted',exists(select 1 from hdc_v2_private.workflow_events where entity_id=p_record and stage='accept'),
    'entries',coalesce((select jsonb_agg(to_jsonb(e)-'actor_id'-'record_id' order by occurred_at,id)
      from hdc_v2_private.safety_record_entries e where e.record_id=p_record),'[]'::jsonb)
  );
end;
$$;

create function hdc_v2_private.safety_record_add(p_record text,p_version integer,p_entry uuid,p_kind text,p_note text)
returns void language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid(); v_version integer; v_name text; v_existing hdc_v2_private.safety_record_entries%rowtype;
begin
  if not hdc_v2_private.can_record_safety(p_record) then
    raise exception using errcode='42501',message='현재 계정에 이 담당 건의 기전·안전 기록 권한이 없습니다.';
  end if;
  select r.version into v_version from public.hdc_v2_records r where r.id=p_record for update;
  if not found or not hdc_v2_private.can_record_safety(p_record) then
    raise exception using errcode='42501',message='담당자 또는 작업 상태가 변경되었습니다.';
  end if;
  if p_entry is null or p_kind is null or p_kind not in ('accept','check','disassembly','stop','restart')
    or p_note is null or char_length(btrim(p_note)) not between 1 and 2000 then
    raise exception using errcode='22023',message='기록 종류와 결과·판단 근거를 입력하세요.';
  end if;
  select * into v_existing from hdc_v2_private.safety_record_entries where id=p_entry;
  if found then
    if v_existing.record_id=p_record and v_existing.actor_id=v_actor and v_existing.kind=p_kind and v_existing.note=btrim(p_note) then return; end if;
    raise sqlstate 'PT409' using message='기록 요청이 충돌했습니다.';
  end if;
  if v_version is distinct from p_version then
    raise sqlstate 'PT409' using message='작업 내용이 변경되었습니다. 최신 기록을 다시 열어 주세요.';
  end if;
  select assignment_label into v_name from hdc_v2_private.safety_recorders where actor_id=v_actor for share;
  if not found then raise exception using errcode='42501',message='기전·안전 기록 권한이 해제되었습니다.'; end if;
  if p_kind='accept' then
    if exists(select 1 from hdc_v2_private.workflow_events where entity_id=p_record and stage='accept') then
      raise sqlstate 'PT409' using message='이미 접수 처리 이력이 있습니다.';
    end if;
    insert into hdc_v2_private.workflow_events(entity_id,stage,actor_id,actor_name)
      values(p_record,'accept',v_actor,v_name);
  end if;
  insert into hdc_v2_private.safety_record_entries(id,record_id,actor_id,actor_name,kind,note)
    values(p_entry,p_record,v_actor,v_name,p_kind,btrim(p_note));
end;
$$;

create function public.hdc_v2_safety_record_view(p_record text) returns jsonb
language sql stable security invoker set search_path='' as $$
  select hdc_v2_private.safety_record_view(p_record);
$$;
create function public.hdc_v2_safety_record_add(p_record text,p_version integer,p_entry uuid,p_kind text,p_note text)
returns void language sql security invoker set search_path='' as $$
  select hdc_v2_private.safety_record_add(p_record,p_version,p_entry,p_kind,p_note);
$$;
revoke all on function hdc_v2_private.safety_record_view(text),
  hdc_v2_private.safety_record_add(text,integer,uuid,text,text),
  public.hdc_v2_safety_record_view(text),
  public.hdc_v2_safety_record_add(text,integer,uuid,text,text) from public, anon, authenticated;
grant execute on function hdc_v2_private.safety_record_view(text),
  hdc_v2_private.safety_record_add(text,integer,uuid,text,text),
  public.hdc_v2_safety_record_view(text),
  public.hdc_v2_safety_record_add(text,integer,uuid,text,text) to authenticated;
