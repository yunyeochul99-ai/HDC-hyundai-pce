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

const blankCheck=(item:ChecklistItem)=>item.result==='미점검'&&!item.value?.trim()&&!item.note?.trim();
const checklistKey=(item:ChecklistItem)=>JSON.stringify([item.name,item.standard]);

export function checklistRows<T extends ChecklistItem>(record:{
  type?:string;equipmentId?:string;note?:string;items:readonly T[];
}){
  const rows=record.items.map((item,index)=>({item,index}));
  if(record.type!=='workorder'||record.equipmentId!=='USR-CEMENT-ELEVATOR'||
    !record.note?.split(/\r?\n/).includes('[PDM:cement-elevator-fft]'))return rows;

  const recorded=new Set(record.items.filter(item=>!blankCheck(item)).map(checklistKey));
  const seen=new Set<string>();
  return rows.filter(({item})=>{
    if(!blankCheck(item))return true;
    const key=checklistKey(item);
    if(recorded.has(key)||seen.has(key))return false;
    seen.add(key);
    return true;
  });
}
