-- An inbox due date is a schedule attribute, not a result record's deadline.
-- Keep the actual result date server-derived and the inbox deadline unchanged.
begin;
set local lock_timeout = '3s';
do $fix$
declare
 definition text := pg_get_functiondef('hdc_v2_private.finish_preventive_inbox(uuid,jsonb)'::regprocedure);
 original text := $old$'date',d,'dueDate',q.due_on,$old$;
 replacement text := $new$'date',d,'dueDate','',$new$;
begin
 if strpos(definition,original)=0 then
   raise exception 'Unexpected preventive result date mapping';
 end if;
 execute replace(definition,original,replacement);
end;
$fix$;
commit;
