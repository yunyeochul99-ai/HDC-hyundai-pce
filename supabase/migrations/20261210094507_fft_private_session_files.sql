insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('hdc-v2-fft-session-files','hdc-v2-fft-session-files',false,20971520,array['application/pdf','application/octet-stream','image/jpeg','video/mp4'])
on conflict(id) do nothing;
create policy fft_session_file_read on storage.objects for select to authenticated
 using(bucket_id='hdc-v2-fft-session-files' and (select hdc_v2_private.is_approved()));
create policy fft_session_file_add on storage.objects for insert to authenticated
 with check(bucket_id='hdc-v2-fft-session-files' and name in (
 'cement-elevator/2026-12-10/report.pdf','cement-elevator/2026-12-10/raw.vibration','cement-elevator/2026-12-10/export.xls',
 'cement-elevator/2026-12-10/location.jpg','cement-elevator/2026-12-10/142850.mp4','cement-elevator/2026-12-10/143144.mp4','cement-elevator/2026-12-10/143426.mp4')
 and (select hdc_v2_private.is_approved()) and (select (public.hdc_v2_form_approvals()->>'isOwner')::boolean));
