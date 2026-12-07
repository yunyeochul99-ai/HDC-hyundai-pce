begin;
alter table hdc_v2_private.daily_interviews add column mobile_checks boolean not null default false;
CREATE OR REPLACE FUNCTION hdc_v2_private.save_daily_interviews(p_day date, p_rows jsonb, p_complete boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_today date:=(now() at time zone 'Asia/Seoul')::date;
 v_actor uuid:=auth.uid(); v_name text; v_row jsonb; v_role text; v_assignee text; v_notes jsonb;
 v_version integer; v_current hdc_v2_private.daily_interviews%rowtype; v_keys text[]; v_mobile boolean;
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
  v_mobile:=v_role='forklift' and coalesce(v_row->'mobile_checks'='true'::jsonb,false);
  v_keys:=case v_role
   when 'bp' then array['area','belt','recovery']
   when 'forklift' then case when v_mobile then array['grease','clean','brake','leak','noise'] else array['grease','noise','clean'] end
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
      and v_current.mobile_checks=v_mobile and v_current.assignee=v_assignee and v_current.exceptions=v_notes then continue; end if;
   raise sqlstate 'PT409' using message='이미 완료된 인터뷰입니다. 목록을 새로고침하세요.';
  end if;
  if coalesce(v_current.version,0)<>v_version then
   raise sqlstate 'PT409' using message='다른 사용자가 먼저 수정했습니다. 목록을 새로고침하세요.';
  end if;
  insert into hdc_v2_private.daily_interviews(day,role_code,assignee,exceptions,version,recorded_by,recorded_name,completed_at,mobile_checks)
  values(p_day,v_role,v_assignee,v_notes,v_version+1,v_actor,v_name,case when p_complete then now() end,v_mobile)
  on conflict(day,role_code) do update set assignee=excluded.assignee,exceptions=excluded.exceptions,version=excluded.version,
   recorded_by=excluded.recorded_by,recorded_name=excluded.recorded_name,updated_at=now(),completed_at=excluded.completed_at,mobile_checks=excluded.mobile_checks;
 end loop;
 return hdc_v2_private.read_daily_interviews(p_day);
end;
$function$;
CREATE OR REPLACE FUNCTION hdc_v2_private.amend_daily_interview(p_day date, p_role text, p_version integer, p_assignee text, p_exceptions jsonb, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare orig hdc_v2_private.daily_interviews%rowtype; allowed_keys text[]; reviewer text;
 v_assignee text:=btrim(coalesce(p_assignee,'')); v_reason text:=btrim(coalesce(p_reason,''));
begin
 if not hdc_v2_private.can_review_daily_interviews() then raise insufficient_privilege; end if;
 if p_day is null or p_day>(now() at time zone 'Asia/Seoul')::date
    or char_length(v_assignee) not between 1 and 120 or char_length(v_reason) not between 1 and 500
    or jsonb_typeof(p_exceptions) is distinct from 'object' then
  raise exception using errcode='22023',message='담당자, 이상 내용과 수정 사유를 확인하세요.';
 end if;
 select * into orig from hdc_v2_private.daily_interviews where day=p_day and role_code=p_role for update;
 if not found or orig.completed_at is null or orig.version is distinct from p_version then
  raise sqlstate 'PT409' using message='기록이 바뀌었습니다. 다시 열어 확인하세요.';
 end if;
 allowed_keys:=case p_role when 'bp' then array['area','belt','recovery']
  when 'forklift' then case when orig.mobile_checks then array['grease','clean','brake','leak','noise'] else array['grease','noise','clean'] end when 'loader' then array['grease','clean','brake','leak','noise']
  when 'boiler' then array['grease','noise'] when 'electric' then array['handoff'] when 'supervisor' then array['overview'] end;
 if allowed_keys is null or exists(select 1 from jsonb_each(p_exceptions) n where not(n.key=any(allowed_keys))
  or jsonb_typeof(n.value)<>'string' or char_length(btrim(n.value#>>'{}')) not between 1 and 600) then
  raise exception using errcode='22023',message='이상 항목과 내용을 확인하세요.';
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
$function$;
commit;
