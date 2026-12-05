-- Match the named JSON parameters used by the preventive inbox client.
begin;
set local lock_timeout = '3s';
drop function public.hdc_v2_finish_preventive_inbox(uuid, jsonb) restrict;
create function public.hdc_v2_finish_preventive_inbox(p_task uuid, p_record jsonb)
returns jsonb language sql security invoker set search_path='' as $fn$
 select hdc_v2_private.finish_preventive_inbox(p_task, p_record);
$fn$;
revoke all on function public.hdc_v2_finish_preventive_inbox(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.hdc_v2_finish_preventive_inbox(uuid, jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
