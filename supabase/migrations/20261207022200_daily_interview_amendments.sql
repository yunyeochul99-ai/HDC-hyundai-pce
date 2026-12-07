begin;
create table hdc_v2_private.daily_interview_amendments (
 day date not null, role_code text not null, version integer not null,
 previous_assignee text not null, previous_exceptions jsonb not null,
 assignee text not null, exceptions jsonb not null,
 reason text not null, amended_by uuid not null references auth.users(id),
 amended_name text not null, amended_at timestamptz not null default now(),
 primary key(day,role_code,version),
 foreign key(day,role_code) references hdc_v2_private.daily_interviews(day,role_code)
);
alter table hdc_v2_private.daily_interview_amendments enable row level security;
revoke all on hdc_v2_private.daily_interview_amendments from public,anon,authenticated;
create or replace function hdc_v2_private.read_daily_interviews(p_day date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare d date:=(now() at time zone 'Asia/Seoul')::date; v_day date:=coalesce(p_day,d);
begin
 if not hdc_v2_private.can_review_daily_interviews() then return jsonb_build_object('allowed',false); end if;
 if v_day>d then raise exception using errcode='22023',message='오늘 이전의 점검일을 선택하세요.'; end if;
 return jsonb_build_object('allowed',true,'day',v_day,'today',d,'rows',(
  select coalesce(jsonb_agg((to_jsonb(r)-'recorded_by')||jsonb_build_object('amendments',(
   select coalesce(jsonb_agg(to_jsonb(a)-'amended_by' order by a.version desc),'[]'::jsonb)
   from hdc_v2_private.daily_interview_amendments a where a.day=r.day and a.role_code=r.role_code
  ))),'[]'::jsonb) from hdc_v2_private.daily_interviews r where r.day=v_day
 ),'defaults',case when v_day=d and extract(isodow from v_day)<>7 then (
  select coalesce(jsonb_object_agg(role_code,assignee),'{}'::jsonb) from hdc_v2_private.daily_interview_defaults
 ) else '{}'::jsonb end);
end;
$$;
create function hdc_v2_private.amend_daily_interview(p_day date,p_role text,p_version integer,p_assignee text,p_exceptions jsonb,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare orig hdc_v2_private.daily_interviews%rowtype; allowed_keys text[]; reviewer text;
 v_assignee text:=btrim(coalesce(p_assignee,'')); v_reason text:=btrim(coalesce(p_reason,''));
begin
 if not hdc_v2_private.can_review_daily_interviews() then raise insufficient_privilege; end if;
 if p_day is null or p_day>(now() at time zone 'Asia/Seoul')::date
    or char_length(v_assignee) not between 1 and 120 or char_length(v_reason) not between 1 and 500
    or jsonb_typeof(p_exceptions) is distinct from 'object' then
  raise exception using errcode='22023',message='담당자, 이상 내용과 수정 사유를 확인하세요.';
 end if;
 allowed_keys:=case p_role when 'bp' then array['area','belt','recovery']
  when 'forklift' then array['grease','noise','clean'] when 'loader' then array['grease','clean','brake','leak','noise']
  when 'boiler' then array['grease','noise'] when 'electric' then array['handoff'] when 'supervisor' then array['overview'] end;
 if allowed_keys is null or exists(select 1 from jsonb_each(p_exceptions) n where not(n.key=any(allowed_keys))
  or jsonb_typeof(n.value)<>'string' or char_length(btrim(n.value#>>'{}')) not between 1 and 600) then
  raise exception using errcode='22023',message='이상 항목과 내용을 확인하세요.';
 end if;
 select * into orig from hdc_v2_private.daily_interviews where day=p_day and role_code=p_role for update;
 if not found or orig.completed_at is null or orig.version is distinct from p_version then
  raise sqlstate 'PT409' using message='기록이 바뀌었습니다. 다시 열어 확인하세요.';
 end if;
 if orig.assignee=v_assignee and orig.exceptions=p_exceptions then
  raise exception using errcode='22023',message='변경된 내용이 없습니다.';
 end if;
 select display_name into reviewer from public.hdc_v2_profiles where id=auth.uid();
 if nullif(btrim(reviewer),'') is null then raise insufficient_privilege; end if;
 insert into hdc_v2_private.daily_interview_amendments(day,role_code,version,previous_assignee,previous_exceptions,assignee,exceptions,reason,amended_by,amended_name)
 values(p_day,p_role,orig.version+1,orig.assignee,orig.exceptions,v_assignee,p_exceptions,v_reason,auth.uid(),reviewer);
 update hdc_v2_private.daily_interviews set assignee=v_assignee,exceptions=p_exceptions,version=orig.version+1,updated_at=now()
 where day=p_day and role_code=p_role;
 return hdc_v2_private.read_daily_interviews(p_day);
end;
$$;
create function public.hdc_v2_amend_daily_interview(p_day date,p_role text,p_version integer,p_assignee text,p_exceptions jsonb,p_reason text) returns jsonb
language sql security invoker set search_path='' as $$
 select hdc_v2_private.amend_daily_interview($1,$2,$3,$4,$5,$6);
$$;
revoke all on function hdc_v2_private.amend_daily_interview(date,text,integer,text,jsonb,text),public.hdc_v2_amend_daily_interview(date,text,integer,text,jsonb,text) from public,anon,authenticated;
grant execute on function hdc_v2_private.amend_daily_interview(date,text,integer,text,jsonb,text),public.hdc_v2_amend_daily_interview(date,text,integer,text,jsonb,text) to authenticated;
commit;
