insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
 'hdc-v2-completion-stage-photos', 'hdc-v2-completion-stage-photos', false, 5242880,
 array['image/jpeg', 'image/png', 'image/webp']
);

create policy completion_stage_photo_read on storage.objects
for select to authenticated using (
 bucket_id = 'hdc-v2-completion-stage-photos'
 and (select hdc_v2_private.is_approved())
);

create policy completion_stage_photo_add on storage.objects
for insert to authenticated with check (
 bucket_id = 'hdc-v2-completion-stage-photos'
 and (select hdc_v2_private.is_approved())
 and (select (public.hdc_v2_form_approvals()->>'isOwner')::boolean)
 and exists (
  select 1
  from public.hdc_v2_completion_report_evidence e
  cross join lateral regexp_split_to_table(e.result, E'\\r?\\n') as result_line(line)
  cross join lateral string_to_table(substr(line, char_length('사진 보완 필요 · ') + 1), ',') as stage(label)
  where starts_with(line, '사진 보완 필요 · ')
    and btrim(label) <> ''
    and storage.objects.name =
      encode(sha256(convert_to(normalize(e.source_file, NFC), 'UTF8')), 'hex') || '/' ||
      encode(sha256(convert_to(normalize(btrim(label), NFC), 'UTF8')), 'hex')
 )
);
