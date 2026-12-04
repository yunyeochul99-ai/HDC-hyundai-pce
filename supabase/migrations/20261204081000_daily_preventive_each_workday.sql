create or replace function hdc_v2_private.populate_preventive_inbox(p_date date default (now() at time zone 'Asia/Seoul')::date)
returns integer language plpgsql security definer set search_path='' as $fn$
declare inserted int;
begin
 if p_date is null or extract(isodow from p_date)=7 then return 0; end if;
 perform pg_catalog.pg_advisory_xact_lock(731904, p_date-date '2000-01-01');
 insert into hdc_v2_private.preventive_inbox(equipment_id,title,kind,template_id,period_key,due_on,items)
 select c.equipment_id,c.title,c.cycle,c.template_id,
        case when c.cycle='일일' then p_date else date_trunc('month',p_date::timestamp)::date end,
        p_date,c.items
 from hdc_v2_private.preventive_candidates() c
 where c.items is not null
   and (c.cycle='일일' or hdc_v2_private.preventive_slot_date(p_date,c.cycle,c.slot)=p_date)
   and not exists (
    select 1 from hdc_v2_private.preventive_inbox existing
    where existing.template_id=c.template_id and existing.due_on=p_date
   )
 on conflict(template_id,period_key) where template_id is not null do nothing;
 get diagnostics inserted=row_count;
 insert into hdc_v2_private.preventive_intake_runs(kst_day,inserted) values(p_date,inserted)
   on conflict(kst_day) do update set completed_at=now(),inserted=preventive_intake_runs.inserted+excluded.inserted;
 return inserted;
end;$fn$;
