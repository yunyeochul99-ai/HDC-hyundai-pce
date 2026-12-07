begin;
create table hdc_v2_private.daily_interview_defaults (
 role_code text primary key check (role_code in ('bp','forklift','loader','boiler','electric','supervisor')),
 assignee text not null check (char_length(btrim(assignee)) between 1 and 120)
);
alter table hdc_v2_private.daily_interview_defaults enable row level security;
revoke all on hdc_v2_private.daily_interview_defaults from public,anon,authenticated;

create or replace function hdc_v2_private.read_daily_interviews(p_day date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_today date:=(now() at time zone 'Asia/Seoul')::date; v_day date:=coalesce(p_day,v_today);
begin
 if not hdc_v2_private.can_review_daily_interviews() then return jsonb_build_object('allowed',false); end if;
 if v_day>v_today then raise exception using errcode='22023',message='오늘 이전의 점검일을 선택하세요.'; end if;
 return jsonb_build_object('allowed',true,'day',v_day,'today',v_today,'rows',(
  select coalesce(jsonb_agg(to_jsonb(r)-'recorded_by'),'[]'::jsonb)
  from hdc_v2_private.daily_interviews r where r.day=v_day
 ),'defaults',case when v_day=v_today and extract(isodow from v_day)<>7 then (
  select coalesce(jsonb_object_agg(role_code,assignee),'{}'::jsonb)
  from hdc_v2_private.daily_interview_defaults
 ) else '{}'::jsonb end);
end;
$$;
commit;
