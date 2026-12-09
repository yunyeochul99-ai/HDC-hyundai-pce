alter table public.hdc_v2_fft_comparisons
 add column impact_count integer check(impact_count >= 0),
 add column observed_seconds integer check(observed_seconds > 0),
 add constraint fft_impact_observation_consistent check(
  (impact_count is null and observed_seconds is null) or
  (source='video' and impact_count is not null and observed_seconds is not null and impacts_per_min is not null
   and impacts_per_min=round(60::numeric*impact_count/nullif(observed_seconds,0),3))
 );
