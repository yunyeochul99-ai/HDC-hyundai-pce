create table public.hdc_v2_fft_comparisons (
 id uuid primary key default gen_random_uuid(),
 measured_at date not null,
 source text not null check (source in ('video','fft')),
 reference text not null check(char_length(btrim(reference)) between 1 and 160),
 conditions text not null check(char_length(btrim(conditions)) between 1 and 160),
 interval_sec numeric check(interval_sec > 0 and interval_sec <= 3600),
 frequency_hz numeric check(frequency_hz > 0 and frequency_hz <= 100000),
 impacts_per_min numeric check(impacts_per_min >= 0 and impacts_per_min <= 100000),
 velocity_rms numeric check(velocity_rms >= 0 and velocity_rms <= 100000),
 created_at timestamptz not null default now(),
 check ((source='video' and velocity_rms is null and num_nonnulls(interval_sec,frequency_hz,impacts_per_min)>0)
     or (source='fft' and interval_sec is null and impacts_per_min is null and num_nonnulls(frequency_hz,velocity_rms)>0))
);
alter table public.hdc_v2_fft_comparisons enable row level security;
revoke all on public.hdc_v2_fft_comparisons from anon, authenticated;
grant select,insert on public.hdc_v2_fft_comparisons to authenticated;
create policy fft_comparison_read on public.hdc_v2_fft_comparisons for select to authenticated
 using ((select hdc_v2_private.is_approved()));
create policy fft_comparison_add on public.hdc_v2_fft_comparisons for insert to authenticated
 with check ((select hdc_v2_private.is_approved()) and exists(select 1 from public.hdc_v2_form_owner f where f.owner_id=(select auth.uid())));
