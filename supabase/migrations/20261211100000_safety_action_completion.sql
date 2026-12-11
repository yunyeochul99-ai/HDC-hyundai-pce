create or replace function hdc_v2_private.validate_safety_action_completion()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  old_items jsonb := '[]'::jsonb;
  old_item jsonb;
  next_item jsonb;
  next_action jsonb;
  result_items jsonb := '[]'::jsonb;
  actor uuid := auth.uid();
begin
  if tg_op = 'UPDATE' then
    old_items := old.items;
  end if;

  for old_item in select value from jsonb_array_elements(old_items) loop
    if old_item->>'result' = '불량' and not (old_item ? 'excludedResult') and not exists (
      select 1 from jsonb_array_elements(new.items) as next(value)
      where value->>'id' = old_item->>'id' and value->>'result' = '불량'
        and not (value ? 'excludedResult')
    ) then
      raise exception using errcode = '22023', message = '저장된 불량 항목은 안전조치 이력을 보존하기 위해 제외하거나 삭제할 수 없습니다.';
    end if;
  end loop;

  for next_item in select value from jsonb_array_elements(new.items) loop
    next_action := next_item->'action';
    select value into old_item from jsonb_array_elements(old_items)
      where value->>'id' = next_item->>'id';

    if nullif(next_action->>'completedAt', '') is not null then
      if next_item->>'result' <> '불량' or (next_item ? 'excludedResult')
        or btrim(coalesce(next_action->>'at', '')) = ''
        or btrim(coalesce(next_action->>'person', '')) = ''
        or btrim(coalesce(next_action->>'description', '')) = '' then
        raise exception using errcode = '22023', message = '조치 완료 전에 조치 일시, 담당자와 조치 내용을 입력하세요.';
      end if;

      if old_item->'action'->>'completedAt' = next_action->>'completedAt'
        and old_item->'action'->>'completedBy' = next_action->>'completedBy'
        and old_item->'action'->>'at' = next_action->>'at'
        and old_item->'action'->>'person' = next_action->>'person'
        and old_item->'action'->>'description' = next_action->>'description' then
        null;
      else
        if actor is distinct from new.created_by then
          raise insufficient_privilege using message = '점검을 등록한 계정만 안전조치를 완료할 수 있습니다.';
        end if;
        next_item := jsonb_set(next_item, '{action}', next_action || jsonb_build_object(
          'completedAt', statement_timestamp(), 'completedBy', actor
        ));
      end if;
    elsif nullif(old_item->'action'->>'completedAt', '') is not null then
      raise exception using errcode = '22023', message = '기록된 안전조치 완료 이력을 해제할 수 없습니다.';
    end if;
    result_items := result_items || jsonb_build_array(next_item);
  end loop;

  new.items := result_items;
  return new;
end;
$$;

create trigger safety_inspection_action_completion
before insert or update of items on public.hdc_v2_safety_inspections
for each row execute function hdc_v2_private.validate_safety_action_completion();
