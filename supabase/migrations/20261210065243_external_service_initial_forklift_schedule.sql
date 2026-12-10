insert into public.hdc_v2_external_service_schedules (equipment_key,last_service_date,interval_months,vendor)
values ('80D-9',date '2026-06-25',6,'유진사')
on conflict (equipment_key) do nothing;
