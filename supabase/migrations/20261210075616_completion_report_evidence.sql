create table public.hdc_v2_completion_report_evidence (
 source_file text primary key,
 equipment_code text,
 equipment_name text not null,
 completed_on date not null,
 actual_start timestamp,
 actual_end timestamp,
 reported_minutes integer check (reported_minutes >= 0),
 actual_cost numeric check (actual_cost >= 0),
 title text not null,
 result text not null,
 check (actual_end is null or actual_end::date=completed_on),
 check (actual_start is null or actual_end is null or actual_end>=actual_start)
);
alter table public.hdc_v2_completion_report_evidence enable row level security;
revoke all on public.hdc_v2_completion_report_evidence from anon, authenticated;
grant select on public.hdc_v2_completion_report_evidence to authenticated;
create policy completion_report_read on public.hdc_v2_completion_report_evidence
 for select to authenticated using ((select hdc_v2_private.is_approved()));
