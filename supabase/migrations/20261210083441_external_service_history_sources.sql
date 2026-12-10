alter table public.hdc_v2_external_service_schedules
 alter column last_service_date drop not null,
 add column history_date date,
 add column history_summary text not null default '',
 add column history_sources text[] not null default '{}';
