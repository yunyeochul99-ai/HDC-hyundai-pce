create table public.hdc_v2_external_service_schedules (
 equipment_key text primary key check (equipment_key in ('25BAC','D70S-7','80D-9','D70S-5','HL17','HL940')),
 last_service_date date not null,
 interval_months integer not null check (interval_months between 1 and 120),
 vendor text not null default '' check (char_length(vendor)<=120)
);
alter table public.hdc_v2_external_service_schedules enable row level security;
revoke all on public.hdc_v2_external_service_schedules from anon, authenticated;
grant select, insert, update on public.hdc_v2_external_service_schedules to authenticated;
create policy external_service_read on public.hdc_v2_external_service_schedules for select to authenticated
 using ((select hdc_v2_private.is_approved()));
create policy external_service_insert on public.hdc_v2_external_service_schedules for insert to authenticated
 with check ((select hdc_v2_private.is_approved()) and (select (public.hdc_v2_form_approvals()->>'isOwner')::boolean));
create policy external_service_update on public.hdc_v2_external_service_schedules for update to authenticated
 using ((select hdc_v2_private.is_approved()) and (select (public.hdc_v2_form_approvals()->>'isOwner')::boolean))
 with check ((select hdc_v2_private.is_approved()) and (select (public.hdc_v2_form_approvals()->>'isOwner')::boolean));
