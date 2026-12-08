type ChecklistItem = {name:string;standard:string;result:string;value?:string;note?:string};

export function groupChecklistResults(items: readonly ChecklistItem[]) {
  const groups = new Map<string, Map<string, ChecklistItem>>();
  for (const item of items) {
    const name = item.name.normalize('NFC').trim().replace(/\s+/g, ' ');
    const results = groups.get(name) ?? new Map<string, ChecklistItem>();
    const key = JSON.stringify([item.standard, item.result, item.value ?? '', item.note ?? '']);
    if (!results.has(key)) results.set(key, item);
    groups.set(name, results);
  }
  return [...groups].map(([name, results]) => ({name, results: [...results.values()]}));
}
