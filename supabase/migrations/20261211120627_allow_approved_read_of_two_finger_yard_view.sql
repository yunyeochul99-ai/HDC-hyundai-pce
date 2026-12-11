alter policy hdc_v2_yard_3d_approved_read on storage.objects
using (bucket_id = 'hdc-v2-yard-3d'
  and name in ('yard-view-20261207-v1.html.gz', 'yard-ngii-orthophoto-v1.html.gz', 'yard-drone-surrounding-v1.html.gz', 'yard-drone-surrounding-v2.html.gz', 'yard-drone-surrounding-v3.html.gz')
  and (select public.hdc_v2_is_approved()));

alter policy hdc_v2_yard_3d_read_guard on storage.objects
using (bucket_id <> 'hdc-v2-yard-3d'
  or ((select auth.uid()) is not null
    and (select public.hdc_v2_is_approved())
    and name in ('yard-view-20261207-v1.html.gz', 'yard-ngii-orthophoto-v1.html.gz', 'yard-drone-surrounding-v1.html.gz', 'yard-drone-surrounding-v2.html.gz', 'yard-drone-surrounding-v3.html.gz')));
