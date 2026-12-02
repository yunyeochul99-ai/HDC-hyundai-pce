import type {Catalog,CatalogChecklist} from './catalog';
export const inspectionCycles=['일일','주간','월간'] as const;
export function periodicTemplates(catalog:Catalog):CatalogChecklist[]{return catalog.equipment.flatMap(eq=>inspectionCycles.map((cycle,index)=>{
 const sources=catalog.checklists.filter(t=>t.equipment===eq.id&&[/일일|매일|시업|daily|(?:^|\s)1일/i,/주간|매주|주\s*1회|(?:^|\s)1주|weekly/i,/월간|매월|월\s*1회|(?:^|\s)1개월|monthly/i][index].test(t.cycle));
 const items=[...new Map(sources.flatMap(t=>t.items).map(i=>[i.name+'\0'+i.criteria,i])).values()].slice(0,100);
 return {id:`AUTO-${['DAILY','WEEKLY','MONTHLY'][index]}-${eq.id}`,equipment:eq.id,equipmentName:eq.name,title:`${eq.name} ${cycle}점검`.slice(0,200),cycle,items:items.length?items:[{id:`${eq.id}-${index}-review`,name:index===0?'외관·이상 증상 확인':index===1?'주간 이상 이력·미조치 사항 확인':'월간 정비 이력·제조사 점검 주기 확인',criteria:'현장 확인 필요 · 승인된 점검 항목과 판정 기준이 미등록입니다. 담당자가 제조사 기준·현장 안전절차를 확인한 후 결과와 확인 근거를 기록하세요.'}]};
}));}

export const inspectionSlots={
 '일일':['월','화','수','목','금','토'],
 '주간':['1주차','2주차','3주차','4주차','5주차'],
 '월간':Array.from({length:12},(_,index)=>`${index+1}월`),
};
export function assignInspectionSlots(templates:CatalogChecklist[],equipment:Catalog['equipment'],cycle:typeof inspectionCycles[number]){
 const labels=inspectionSlots[cycle];
 const groups=labels.map(label=>({label,templates:[] as CatalogChecklist[]}));
 const byId=new Map(equipment.map(asset=>[asset.id,asset]));
 const rank=(id:string)=>{const grade=byId.get(id)?.grade;return grade==='A'?0:grade==='B'?1:grade==='C'?2:3;};
 const candidates=templates.filter(t=>t.id.startsWith('AUTO-')&&t.cycle===cycle);
 candidates.sort((a,b)=>rank(a.equipment)-rank(b.equipment)
  ||a.title.localeCompare(b.title,'ko')||a.id.localeCompare(b.id));
 candidates.forEach((template,index)=>groups[index%labels.length].templates.push(template));
 return groups;
}
