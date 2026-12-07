import type {InspectionRequest} from './inspection-hub';
import type {FlowEvent} from './workflow';
import {matchesEquipmentSearch} from './equipment-options';
import './today-intake.css';

export type IntakeWork={id:string;title:string;equipmentName:string;assignee:string;status:string;createdAt?:string};
type Entry={id:string;at:string;label:string;title:string;equipment?:string;assignee:string;status:string;detailId?:string};
const dayFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'});
const timeFormat=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const day=(value:string)=>dayFormat.format(new Date(value));

export default function TodayIntake({requests,work,workflow,search,equipmentName,memberName,onOpen}:{
 requests:InspectionRequest[];work:IntakeWork[];workflow:FlowEvent[];search:string;
 equipmentName:(id:string)=>string;memberName:(id:string)=>string;onOpen:(id:string)=>void;
}){
 const today=day(new Date().toISOString());
 const reception=new Map<string,string>();
 for(const event of workflow){
  if(event.stage==='plan'&&!reception.has(event.entity_id))reception.set(event.entity_id,event.occurred_at);
 }
 const entries:Entry[]=[
  ...requests.filter(r=>!r.archived).map<Entry>(r=>({
   id:r.id,at:r.created_at,label:'점검 요청',title:`${equipmentName(r.equipment_id)} · ${r.symptom}`,
   assignee:memberName(r.assignee_id),status:r.completed_at?'점검 완료':'점검 대기',
   detailId:r.completed_at?r.inspection_id??undefined:undefined,
  })),
  ...work.map<Entry>(r=>({
   id:r.id,at:r.createdAt||reception.get(r.id)||'',label:'보전 작업',title:r.title,equipment:r.equipmentName,
   assignee:r.assignee,status:r.status==='완료'?'수리 완료':r.status,detailId:r.id,
  })),
 ].filter(r=>Number.isFinite(Date.parse(r.at))&&day(r.at)===today)
  .filter(r=>matchesEquipmentSearch(`${r.label} ${r.title} ${r.equipment||''} ${r.assignee} ${r.status}`,search))
  .sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
 const completed=entries.filter(r=>r.status==='점검 완료'||r.status==='수리 완료').length;

 return <section className="today-intake" aria-label="오늘 접수 현황">
  <header className="today-intake-heading">
   <h2>오늘 접수 현황 <span>{entries.length}건</span></h2>
   <div className="today-intake-summary">
    <time dateTime={today}>{today} · 한국시간</time>
    <span className="today-intake-status complete">완료 {completed}건</span>
    <span className="today-intake-status pending">미완료 {entries.length-completed}건</span>
   </div>
  </header>
  <div className="today-intake-list">
   {entries.length?entries.map(r=><div className="today-intake-row" key={r.id}>
    <div>
     <div className="today-intake-title"><b>{r.title}</b><span className={`today-intake-status ${r.status.endsWith('완료')?'complete':'pending'}`}>{r.status}</span></div>
     <small>{timeFormat.format(new Date(r.at))} 등록 · {r.label}{r.assignee?' · 담당 '+r.assignee:''}</small>
    </div>
    {r.detailId&&<button type="button" className="secondary" onClick={()=>onOpen(r.detailId!)}>기록 보기</button>}
   </div>):<p>{search.trim()?'검색 조건에 맞는 오늘 접수 기록이 없습니다.':'오늘 등록된 접수 기록이 없습니다.'}</p>}
  </div>
 </section>;
}
