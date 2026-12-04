create function hdc_v2_private.can_delete_noise_video(p_record text, p_uploader text)
returns boolean language sql stable security definer set search_path='' as $$
 select hdc_v2_private.can_attach_noise_video(p_record) and (
   p_uploader=auth.uid()::text
   or exists(select 1 from public.hdc_v2_records r where r.id=p_record and r.owner_id=auth.uid())
   or exists(select 1 from public.hdc_v2_form_owner f where f.owner_id=auth.uid())
 );
$$;
revoke all on function hdc_v2_private.can_delete_noise_video(text,text) from public, anon;
grant execute on function hdc_v2_private.can_delete_noise_video(text,text) to authenticated;

create policy hdc_v2_noise_video_delete on storage.objects
for delete to authenticated using (
 bucket_id='hdc-v2-noise-videos'
 and hdc_v2_private.can_delete_noise_video(split_part(name,'/',1),owner_id)
);
