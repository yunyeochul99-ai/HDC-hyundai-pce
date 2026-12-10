create table public.hdc_v2_fft_warning_thresholds (
 metric text not null check (metric in ('interval_sec','impacts_per_min','frequency_hz','velocity_rms')),
 condition_key text not null check (char_length(condition_key) between 5 and 170 and condition_key ~ '^(video|fft):.+'),
 threshold_percent numeric check (threshold_percent > 0 and threshold_percent < 'Infinity'::numeric),
 primary key (metric, condition_key)
);

alter table public.hdc_v2_fft_warning_thresholds enable row level security;
revoke all on public.hdc_v2_fft_warning_thresholds from anon, authenticated;
grant select, insert, update on public.hdc_v2_fft_warning_thresholds to authenticated;

create policy fft_warning_read on public.hdc_v2_fft_warning_thresholds for select to authenticated
 using ((select hdc_v2_private.is_approved()));
create policy fft_warning_add on public.hdc_v2_fft_warning_thresholds for insert to authenticated
 with check ((select hdc_v2_private.is_approved()) and (select (public.hdc_v2_form_approvals()->>'isOwner')::boolean));
create policy fft_warning_update on public.hdc_v2_fft_warning_thresholds for update to authenticated
 using ((select hdc_v2_private.is_approved()) and (select (public.hdc_v2_form_approvals()->>'isOwner')::boolean))
 with check ((select hdc_v2_private.is_approved()) and (select (public.hdc_v2_form_approvals()->>'isOwner')::boolean));
