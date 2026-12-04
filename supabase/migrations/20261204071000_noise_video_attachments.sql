insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hdc-v2-noise-videos','hdc-v2-noise-videos',false,20971520,array['video/mp4','video/quicktime','video/webm'])
on conflict (id) do nothing;

create function hdc_v2_private.can_attach_noise_video(p_record_id text)
returns boolean language sql stable security definer set search_path='' as $$
 select hdc_v2_private.is_approved()
   and exists (
     select 1 from public.hdc_v2_records r
     where r.id=p_record_id and r.body->>'type' in ('workorder','inspection')
       and (r.owner_id=auth.uid()
         or exists(select 1 from public.hdc_v2_form_owner f where f.owner_id=auth.uid())
         or hdc_v2_private.can_record_safety(r.id))
       and not exists(select 1 from public.hdc_v2_work_archives a where a.record_id=r.id and a.archived)
   );
$$;
revoke all on function hdc_v2_private.can_attach_noise_video(text) from public, anon;
grant execute on function hdc_v2_private.can_attach_noise_video(text) to authenticated;

create policy hdc_v2_noise_video_read on storage.objects for select to authenticated
using (bucket_id='hdc-v2-noise-videos' and exists(
 select 1 from public.hdc_v2_records r where r.id=split_part(name,'/',1)
));

create policy hdc_v2_noise_video_add on storage.objects for insert to authenticated
with check (bucket_id='hdc-v2-noise-videos'
 and name ~ '^[^/]+/[a-f0-9-]{36}\.(mp4|mov|webm)$'
 and hdc_v2_private.can_attach_noise_video(split_part(name,'/',1)));

create function public.hdc_v2_noise_videos(p_record_id text)
returns table(object_path text, location text, operating_state text, stage text, recorded_at timestamptz)
language sql stable security invoker set search_path='' as $$
 select o.name, left(coalesce(o.user_metadata->>'location',''),120),
   left(coalesce(o.user_metadata->>'operatingState',''),240),
   case when o.user_metadata->>'stage'='after' then 'after' else 'before' end, o.created_at
 from storage.objects o
 where o.bucket_id='hdc-v2-noise-videos' and split_part(o.name,'/',1)=p_record_id
 order by o.created_at desc,o.name;
$$;
revoke all on function public.hdc_v2_noise_videos(text) from public, anon;
grant execute on function public.hdc_v2_noise_videos(text) to authenticated;
