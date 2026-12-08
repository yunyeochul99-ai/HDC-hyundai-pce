type ChecklistItem = {name:string;standard:string;result:string;value?:string;note?:string};

export function distinctChecklistItems<T extends ChecklistItem>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  return items.filter(item => {
    const key = JSON.stringify([item.name, item.standard, item.result, item.value ?? '', item.note ?? '']);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
