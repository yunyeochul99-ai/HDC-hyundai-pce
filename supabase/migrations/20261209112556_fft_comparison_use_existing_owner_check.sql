alter policy fft_comparison_add on public.hdc_v2_fft_comparisons
 with check ((select hdc_v2_private.is_approved()) and (select (public.hdc_v2_form_approvals()->>'isOwner')::boolean));
