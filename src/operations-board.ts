import {intakeMethods} from './intake-method';
import {validForecastDate} from './preventive-forecast.ts';
import {cmResult} from './cm-improvement.ts';
import {waitingBaseline,waitingResult} from './bottleneck-review.ts';
import type {WorkPlan} from './maintenance';

export type Horizon='week'|'month'|'year'|'nextYear';
export type OpsRecord={id:string;type:string;equipmentId:string;equipmentName:string;title:string;status:string;priority:string;assignee:string;date:string;dueDate:string;note:string;sourceInspectionId?:string;preventivePlanId?:string;items:{name?:string;result:string}[];planning?:WorkPlan};
export type OpsPlan={id:string;label:string;equipment:string;equipmentId?:string;due:string;issues:string[];activeIds:string[];source:'예방정비'|'법정 검사';interval?:number|null;unit?:'days'|'months';baseline?:string};
const dayMs=86400000;
const fmt=(d:Date)=>d.toISOString().slice(0,10);
const day=(s:string)=>new Date(s+'T00:00:00Z');
export function dateRange(today:string,range:Horizon){
 if(!validForecastDate(today))throw new Error('기준일 확인 필요');
 const d=day(today),y=d.getUTCFullYear(),m=d.getUTCMonth();
 if(range==='year'||range==='nextYear'){const year=range==='nextYear'?y+1:y;return [`${year}-01-01`,`${year}-12-31`] as const;}
 if(range==='month')return [fmt(new Date(Date.UTC(y,m,1))),fmt(new Date(Date.UTC(y,m+1,0)))] as const;
 const start=d.valueOf()-((d.getUTCDay()+6)%7)*dayMs;
 return [fmt(new Date(start)),fmt(new Date(start+6*dayMs))] as const;
}
export function cementImpactRelatedWork(records:OpsRecord[]):[OpsRecord,OpsRecord]|null{
 const cementWork=records.filter(record=>record.type==='workorder'&&record.equipmentId==='USR-CEMENT-ELEVATOR');
 const forMarker=(marker:string)=>cementWork.filter(record=>record.note.split(/\r?\n/).includes(marker));
 const location=forMarker('[PDM:cement-transfer-priority]');
 const vibration=forMarker('[PDM:cement-elevator-fft]');
 if(location.length!==1||vibration.length!==1||location[0].id===vibration[0].id)return null;
 return [location[0],vibration[0]];
}

export function hasPendingRestart(record:OpsRecord,now:number){
 const start=record.planning?.downtimeStartAt;
 return record.type==='workorder'&&!!start&&Date.parse(start+'+09:00')<=now&&!record.planning?.downtimeEndAt;
}

export function productionImpactGroups(records:OpsRecord[],focus:{record:OpsRecord}[],now:number){
 const impactReported=focus.map(({record})=>record)
  .filter(record=>record.planning?.productionImpact&&!hasPendingRestart(record,now));
 const cementPair=cementImpactRelatedWork(records);
 const pairIds=new Set(cementPair?.map(record=>record.id));
 const cementImpact=cementPair&&impactReported.some(record=>pairIds.has(record.id))?cementPair:null;
 const otherImpact=cementImpact?impactReported.filter(record=>!pairIds.has(record.id)):impactReported;
 return {impactReported,cementPair,cementImpact,otherImpact};
}

const cementFollowUpSteps=[
 {name:'카메라·진동 로거 시각 동기화',label:'카메라·로거 시각 맞추기'},
 {name:'현장 영상·FFT 동시 기록',label:'영상·FFT 동시 기록'},
 {name:'‘딱딱’ 충격음과 진동 피크 대조',label:'충격음·진동 피크 대조'},
];
const confirmedChecklistResults=new Set(['양호','불량','해당없음']);

export function cementFollowUpProgress(items:OpsRecord['items']){
 const steps=cementFollowUpSteps.map(step=>{
  const saved=items.filter(item=>item.name===step.name);
  return {...step,confirmed:saved.some(item=>confirmedChecklistResults.has(item.result)),
   defect:saved.some(item=>item.result==='불량')};
 });
 return {
  steps,
  confirmed:steps.filter(step=>step.confirmed).length,
  defects:steps.filter(step=>step.defect).length,
  next:steps.find(step=>!step.confirmed),
 };
}

export function completedProductionResponses(records:OpsRecord[],start:string,end:string,today:string){
 return records.flatMap(record=>{
  if(record.type!=='workorder'||record.status!=='완료'||record.planning?.productionImpact!==true)return [];
  const actualDay=record.planning.actualEndAt?.slice(0,10)||'';
  const hasActualDate=validForecastDate(actualDay);
  const date=hasActualDate?actualDay:record.date;
  if(!validForecastDate(date)||date<start||date>end||date>today)return [];
  return [{record,date,hasActualDate}];
 }).sort((a,b)=>b.date.localeCompare(a.date)||a.record.id.localeCompare(b.record.id));
}

export function intervalLabel(n?:number|null,unit?:'days'|'months'){
 if(!n||!unit)return '주기 미등록';
 if(unit==='days')return n===1?'일간':n===7?'주간':`${n}일마다`;
 return n===1?'월간':n===12?'연간':`${n}개월마다`;
}
const allowedStatus=new Set(['접수','배정','진행','보류']);
export function workStep(r:OpsRecord){
 const p=r.planning;
 if(r.status==='완료')return '완료 기록';
 if(!r.assignee.trim())return '시설팀 담당 배정';
 if(r.status==='보류')return '보류 사유·재검토일 확인';
 if(r.status==='진행')return '작업 진행·결과 입력';
 if(p?.approval==='반려')return '반려 사유 보완';
 if(p?.approval==='검토요청')return '공장장 검토 대기';
 if(p?.approval==='승인')return '승인된 작업의 현장 확인';
 return '시설팀 접수·계획 확인';
}
export function maintenanceMethodLabel(method:string,category:string,statutory:boolean){
 const pattern=new RegExp('\\b(?:'+intakeMethods.map(([code])=>code).join('|')+')\\b','gi');
 const codes=[...new Set(Array.from(method.matchAll(pattern),match=>match[0].toUpperCase()))];
 if(statutory)return ['법정검사',...codes].join(' · ');
 if(codes.length)return codes.join(' · ');
 if(category==='상태기반')return 'CBM';
 if(category==='예방보전')return '방식 확인 필요';
 return category||'미지정';
}

export function matchesStatutoryPlan(record:OpsRecord,plan:OpsPlan){
 return plan.source==='법정 검사'&&(
  plan.activeIds.includes(record.id)||
  (record.preventivePlanId===plan.id&&(!plan.equipmentId||record.equipmentId===plan.equipmentId))||
  (!record.preventivePlanId&&!!plan.equipmentId&&record.equipmentId===plan.equipmentId&&validForecastDate(plan.due)&&
   (record.dueDate===plan.due||record.planning?.plannedDate===plan.due)&&
   [plan.label,record.equipmentName].some(title=>title===record.title)));
}

export function upcomingStatutoryPlans(plans:OpsPlan[],records:OpsRecord[],today:string){
 const cutoff=fmt(new Date(day(today).valueOf()+30*dayMs));
 return plans.filter(plan=>plan.source==='법정 검사'&&!plan.issues.length&&validForecastDate(plan.due)&&plan.due<=cutoff&&
  !records.some(record=>matchesStatutoryPlan(record,plan)&&
   (record.status!=='완료'||record.dueDate===plan.due||record.planning?.plannedDate===plan.due)))
  .sort((a,b)=>a.due.localeCompare(b.due));
}

export function buildOperations(records:OpsRecord[],plans:OpsPlan[],today:string,range:Horizon,selectedPeriod?:readonly [string,string]){
 const [start,end]=selectedPeriod??dateRange(today,range),inRange=(s:string)=>validForecastDate(s)&&s>=start&&s<=end;
 const open=records.filter(r=>r.type==='workorder'&&allowedStatus.has(r.status));
 const completed=records.filter(r=>r.type==='workorder'&&r.status==='완료');
 const workIds=new Set(open.map(r=>r.id));
 const dated=completed.filter(r=>{const d=r.planning?.actualEndAt?.slice(0,10)||'';return validForecastDate(d)&&d<=today;});
 const repairCounts=new Map<string,number>();
 const last90=fmt(new Date(day(today).valueOf()-89*dayMs));
 for(const r of dated){
  const p=r.planning;
  if(r.equipmentId&&p?.failurePart?.trim()&&p.failureCauseStatus==='확인'&&p.failureEvidence?.trim()&&p.actualEndAt.slice(0,10)>=last90&&['고장수리','긴급사후보전'].includes(p.category)){
   const key=r.equipmentId+'\u0000'+p.failurePart.trim();
   repairCounts.set(key,(repairCounts.get(key)||0)+1);
  }
 }
 const isStatutoryWork=(record:OpsRecord)=>plans.some(plan=>matchesStatutoryPlan(record,plan));
 const focus=open.flatMap(record=>{
  if(isStatutoryWork(record))return [];
  if(range==='nextYear'&&!inRange(record.dueDate)&&!inRange(record.planning?.plannedDate||''))return [];
  const reasons:string[]=[];
  if(record.priority==='긴급')reasons.push('등록 우선순위: 긴급');
  if(validForecastDate(record.dueDate)&&record.dueDate<today)reasons.push('작업 기한 경과');
  if(record.items.some(x=>x.result==='불량'))reasons.push('체크리스트 불량 기록');
  if(record.planning?.category==='상태기반')reasons.push('상태 확인 작업');
  if(record.priority==='높음')reasons.push('등록 우선순위: 높음');
  if(record.planning?.productionImpact)reasons.push('생산 영향 등록');
  if(record.planning?.qualityImpact)reasons.push('품질 영향 등록');
  if(record.equipmentId&&record.planning?.failurePart?.trim()&&(repairCounts.get(record.equipmentId+'\u0000'+record.planning.failurePart.trim())||0)>=2)reasons.push('동일 설비·부품 확인 고장 90일 내 2건 이상');
  return reasons.length?[{record,reasons,rank:record.priority==='긴급'?0:reasons.includes('체크리스트 불량 기록')?1:reasons.includes('작업 기한 경과')?2:3}]:[];
 }).sort((a,b)=>a.rank-b.rank||(a.record.dueDate||'9999').localeCompare(b.record.dueDate||'9999')||a.record.id.localeCompare(b.record.id));
 const isReactiveRepair=(r:OpsRecord)=>r.planning?.category==='고장수리'||r.planning?.category==='긴급사후보전';
 const earlyWarnings=focus.filter(({record,reasons})=>!isReactiveRepair(record)&&reasons.some(reason=>
  reason==='상태 확인 작업'||reason==='체크리스트 불량 기록'||reason==='동일 설비·부품 확인 고장 90일 내 2건 이상'));
 const emergencyRepairs=open.filter(r=>!isStatutoryWork(r)&&isReactiveRepair(r)&&
  (r.priority==='긴급'||r.planning?.category==='긴급사후보전')&&inRange(r.date))
  .sort((a,b)=>b.date.localeCompare(a.date));
 const linked=new Set(records.filter(r=>r.type==='workorder').map(r=>r.sourceInspectionId).filter(Boolean));
 const unlinked=records.filter(r=>r.type==='inspection'&&r.items.some(i=>i.result==='불량')&&!linked.has(r.id)&&(range!=='nextYear'||inRange(r.date)));
 const periodic=plans.filter(p=>!p.issues.length&&validForecastDate(p.due))
   .filter(p=>(range!=='nextYear'&&p.due<today)||inRange(p.due)).sort((a,b)=>a.due.localeCompare(b.due)||a.id.localeCompare(b.id));
 const missing=plans.filter(p=>p.issues.length||!validForecastDate(p.due));
 const dueOrders=open.filter(r=>!isStatutoryWork(r)&&(inRange(r.dueDate)||inRange(r.planning?.plannedDate||'')));
 const inPeriod=dated.filter(r=>inRange(r.planning!.actualEndAt.slice(0,10)));
 const recheck=dated.filter(r=>{
   const p=r.planning!;
   if(!p.safetyChecked||!p.functionChecked||!p.qualityChecked||!p.productionHandedOver)return true;
   const key=r.equipmentId+'\u0000'+p.failurePart?.trim();
   return repairCounts.has(key)&&(repairCounts.get(key)||0)>=2;
 }).sort((a,b)=>b.planning!.actualEndAt.localeCompare(a.planning!.actualEndAt));
 const undated=completed.filter(r=>!dated.some(d=>d.id===r.id));
 const cm=inPeriod.flatMap(record=>{const metric=cmResult(record);return metric?[{record,metric,waiting:waitingResult(record)}]:[];});
 const waiting=open.flatMap(record=>{const metric=waitingBaseline(record);return metric?[{record,metric}]:[];}).sort((a,b)=>b.metric.minutes-a.metric.minutes);
 return {start,end,open,focus,earlyWarnings,emergencyRepairs,unlinked,periodic,missing,inPeriod,recheck,undated,cm,waiting,dueOrders,workIds};
}
