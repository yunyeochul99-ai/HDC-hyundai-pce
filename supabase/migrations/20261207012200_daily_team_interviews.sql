begin;
create table hdc_v2_private.daily_interview_reviewers (
 actor_id uuid primary key references auth.users(id) on delete cascade
);
create table hdc_v2_private.daily_interviews (
 day date not null,
 role_code text not null check (role_code in ('bp','forklift','loader','boiler','electric','supervisor')),
 assignee text not null check (char_length(assignee) between 1 and 120),
 exceptions jsonb not null check (jsonb_typeof(exceptions)='object'),
 version integer not null,
 recorded_by uuid not null references auth.users(id),
 recorded_name text not null,
 updated_at timestamptz not null default now(),
 completed_at timestamptz,
 primary key(day,role_code)
);
alter table hdc_v2_private.daily_interview_reviewers enable row level security;
alter table hdc_v2_private.daily_interviews enable row level security;
revoke all on hdc_v2_private.daily_interview_reviewers,hdc_v2_private.daily_interviews from public,anon,authenticated;

create function hdc_v2_private.can_review_daily_interviews() returns boolean
language sql stable security definer set search_path='' as $$
 select hdc_v2_private.is_approved() and (
  exists(select 1 from public.hdc_v2_form_owner where owner_id=auth.uid())
  or exists(select 1 from hdc_v2_private.daily_interview_reviewers where actor_id=auth.uid())
 );
$$;

create function public.hdc_v2_daily_interviews(p_day date default null) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
begin
 return hdc_v2_private.read_daily_interviews(p_day);
end;
$$;

create function hdc_v2_private.read_daily_interviews(p_day date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_today date:=(now() at time zone 'Asia/Seoul')::date; v_day date:=coalesce(p_day,v_today);
begin
 if not hdc_v2_private.can_review_daily_interviews() then return jsonb_build_object('allowed',false); end if;
 if v_day>v_today then raise exception using errcode='22023',message='오늘 이전의 점검일을 선택하세요.'; end if;
 return jsonb_build_object('allowed',true,'day',v_day,'today',v_today,'rows',(
  select coalesce(jsonb_agg(to_jsonb(r)-'recorded_by'),'[]'::jsonb)
  from hdc_v2_private.daily_interviews r where r.day=v_day
 ));
end;
$$;

create function hdc_v2_private.save_daily_interviews(p_day date,p_rows jsonb,p_complete boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_today date:=(now() at time zone 'Asia/Seoul')::date;
 v_actor uuid:=auth.uid(); v_name text; v_row jsonb; v_role text; v_assignee text; v_notes jsonb;
 v_version integer; v_current hdc_v2_private.daily_interviews%rowtype; v_keys text[];
begin
 if not hdc_v2_private.can_review_daily_interviews() then raise insufficient_privilege; end if;
 if p_day is null or p_day<>v_today or extract(isodow from p_day)=7 then
  raise exception using errcode='22023',message='한국 시간 기준 오늘(월~토)의 인터뷰만 저장할 수 있습니다.';
 end if;
 if p_complete is null or jsonb_typeof(p_rows) is distinct from 'array' then
  raise exception using errcode='22023',message='저장할 인터뷰를 선택하세요.';
 end if;
 if jsonb_array_length(p_rows) not between 1 and 6 then raise exception using errcode='22023',message='저장할 인터뷰를 선택하세요.'; end if;
 if (select count(distinct j->>'role') from jsonb_array_elements(p_rows) j)<>jsonb_array_length(p_rows) then
  raise exception using errcode='22023',message='같은 담당 업무를 중복으로 선택했습니다.';
 end if;
 select display_name into v_name from public.hdc_v2_profiles where id=v_actor;
 if nullif(btrim(v_name),'') is null then raise insufficient_privilege; end if;
 perform pg_advisory_xact_lock(831241,p_day-date '2000-01-01');
 for v_row in select value from jsonb_array_elements(p_rows) loop
  v_role:=v_row->>'role';
  v_assignee:=btrim(coalesce(v_row->>'assignee',''));
  v_notes:=v_row->'exceptions';
  v_keys:=case v_role
   when 'bp' then array['area','belt','recovery']
   when 'forklift' then array['grease','noise','clean']
   when 'loader' then array['grease','clean','brake','leak','noise']
   when 'boiler' then array['grease','noise']
   when 'electric' then array['handoff']
   when 'supervisor' then array['overview'] end;
  if v_keys is null or char_length(v_assignee) not between 1 and 120 or jsonb_typeof(v_notes) is distinct from 'object'
    or coalesce(v_row->>'version','') !~ '^[0-9]{1,8}$' then
   raise exception using errcode='22023',message='현장 담당자와 점검 결과를 확인하세요.';
  end if;
  if exists(select 1 from jsonb_each(v_notes) n
    where not(n.key=any(v_keys)) or jsonb_typeof(n.value)<>'string'
    or char_length(btrim(n.value#>>'{}')) not between 1 and 600) then
   raise exception using errcode='22023',message='이상 항목과 내용을 확인하세요.';
  end if;
  v_version:=(v_row->>'version')::integer;
  select * into v_current from hdc_v2_private.daily_interviews where day=p_day and role_code=v_role;
  if found and v_current.completed_at is not null then
   if p_complete and v_current.recorded_by=v_actor and v_version+1=v_current.version
      and v_current.assignee=v_assignee and v_current.exceptions=v_notes then continue; end if;
   raise sqlstate 'PT409' using message='이미 완료된 인터뷰입니다. 목록을 새로고침하세요.';
  end if;
  if coalesce(v_current.version,0)<>v_version then
   raise sqlstate 'PT409' using message='다른 사용자가 먼저 수정했습니다. 목록을 새로고침하세요.';
  end if;
  insert into hdc_v2_private.daily_interviews(day,role_code,assignee,exceptions,version,recorded_by,recorded_name,completed_at)
  values(p_day,v_role,v_assignee,v_notes,v_version+1,v_actor,v_name,case when p_complete then now() end)
  on conflict(day,role_code) do update set assignee=excluded.assignee,exceptions=excluded.exceptions,version=excluded.version,
   recorded_by=excluded.recorded_by,recorded_name=excluded.recorded_name,updated_at=now(),completed_at=excluded.completed_at;
 end loop;
 return hdc_v2_private.read_daily_interviews(p_day);
end;
$$;

create function public.hdc_v2_save_daily_interviews(p_day date,p_rows jsonb,p_complete boolean) returns jsonb
language sql security invoker set search_path='' as $$
 select hdc_v2_private.save_daily_interviews(p_day,p_rows,p_complete);
$$;
revoke all on function hdc_v2_private.can_review_daily_interviews(),hdc_v2_private.read_daily_interviews(date),
 hdc_v2_private.save_daily_interviews(date,jsonb,boolean),public.hdc_v2_daily_interviews(date),
 public.hdc_v2_save_daily_interviews(date,jsonb,boolean) from public,anon,authenticated;
grant execute on function hdc_v2_private.read_daily_interviews(date),hdc_v2_private.save_daily_interviews(date,jsonb,boolean),
 public.hdc_v2_daily_interviews(date),public.hdc_v2_save_daily_interviews(date,jsonb,boolean) to authenticated;
commit;
