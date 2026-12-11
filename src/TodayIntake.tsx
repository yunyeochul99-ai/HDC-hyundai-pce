import {intakeMemo} from './intake-method';
import {useState} from 'react';
import {validWorkTimestamp} from './maintenance';
import type {InspectionRequest} from './inspection-hub';
import type {FlowEvent} from './workflow';
import {matchesEquipmentSearch} from './equipment-options';
import './today-intake.css';

export type IntakeWork={id:string;title:string;equipmentName:string;assignee:string;status:string;createdAt?:string;planning?:{actualEndAt?:string}};
type Entry={id:string;at:string;end?:string;endLabel?:string;label:string;title:string;equipment?:string;assignee:string;status:string;detailId?:string};
const dayFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'});
const timeFormat=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const day=(value:string)=>dayFormat.format(new Date(value));

export default function TodayIntake({requests,work,workflow,search,equipmentName,memberName,onOpen,onOpenRequest}:{
 requests:InspectionRequest[];work:IntakeWork[];workflow:FlowEvent[];search:string;
 equipmentName:(id:string)=>string;memberName:(id:string)=>string;onOpen:(id:string)=>void;onOpenRequest:(id:string)=>void;
}){
 const today=day(new Date().toISOString());
 const [selectedDate,setSelectedDate]=useState('');
 const [filter,setFilter]=useState('all');
 const date=selectedDate||today;
 const dateOf=(at?:string)=>at&&Number.isFinite(Date.parse(at))?day(at):'';
 const isDone=(r:Entry)=>r.status.endsWith('완료');
 const reception=new Map<string,string>();
 for(const event of workflow){
  if(event.stage==='plan'&&!reception.has(event.entity_id))reception.set(event.entity_id,event.occurred_at);
 }
 const completion=new Map<string,string>();
 for(const event of workflow){
  if(event.stage==='complete'&&dateOf(event.occurred_at)&&(!completion.has(event.entity_id)||Date.parse(event.occurred_at)>Date.parse(completion.get(event.entity_id)!)))completion.set(event.entity_id,event.occurred_at);
 }
 const actualEnd=(r:IntakeWork)=>r.planning?.actualEndAt||'';
 const entries:Entry[]=[
  ...requests.filter(r=>!r.archived).map<Entry>(r=>({
   id:r.id,at:r.created_at,end:r.completed_at??undefined,endLabel:'점검 완료',label:'점검 요청',title:`${equipmentName(r.equipment_id)} · ${intakeMemo(r.symptom)}`,
   assignee:memberName(r.assignee_id),status:r.completed_at?'점검 완료':'점검 대기',
   detailId:r.completed_at?r.inspection_id??undefined:undefined,
  })),
  ...work.map<Entry>(r=>({
   id:r.id,at:r.createdAt||reception.get(r.id)||'',end:r.status==='완료'?(validWorkTimestamp(actualEnd(r))?actualEnd(r)+'+09:00':completion.get(r.id)):undefined,endLabel:validWorkTimestamp(actualEnd(r))?'작업 종료':'완료 등록',label:'보전 작업',title:r.title,equipment:r.equipmentName,
   assignee:r.assignee,status:r.status==='완료'?'수리 완료':r.status,detailId:r.id,
  })),
 ].filter(r=>dateOf(r.at)===date||dateOf(r.end)===date)
  .filter(r=>matchesEquipmentSearch(`${r.label} ${r.title} ${r.equipment||''} ${r.assignee} ${r.status}`,search));
 const received=(r:Entry)=>dateOf(r.at)===date;
 const completed=(r:Entry)=>dateOf(r.end)===date;
 const filters=[
  {key:'all',label:'전체',match:(_r:Entry)=>true},
  {key:'received',label:'당일 접수',match:received},
  {key:'complete',label:'당일 완료',match:completed},
  {key:'pending',label:'접수 건 중 현재 미완료',match:(r:Entry)=>received(r)&&!isDone(r)},
 ];
 const activityTime=(r:Entry)=>Math.max(received(r)?Date.parse(r.at):0,completed(r)?Date.parse(r.end!):0);
 const visible=entries.filter((filters.find(item=>item.key===filter)??filters[0]).match)
  .sort((a,b)=>activityTime(b)-activityTime(a));
 const selectDate=(value:string)=>{setSelectedDate(value);setFilter('all');};
 const displayTime=(at:string)=>timeFormat.format(new Date(at));

 return <section className="today-intake" aria-label="일자별 접수·완료 현황">
  <header className="today-intake-heading">
   <h2>{date===today?'오늘 접수 현황':'일자별 접수·수리 현황'}</h2>
   <div className="today-intake-summary today-intake-date">
    <label>조회 날짜 <input type="date" value={date} max={today} onChange={e=>selectDate(e.target.value)}/></label>
    <span>한국시간</span>
    {date!==today&&<button type="button" onClick={()=>selectDate('')}>오늘</button>}
   </div>
   <div className="today-intake-summary" role="group" aria-label="접수·완료 필터">
    {filters.map(({key,label,match})=><button key={key} type="button" aria-pressed={filter===key}
     className={'today-intake-status '+(key==='complete'?'complete':key==='pending'?'pending':'')} onClick={()=>setFilter(key)}>{label} {entries.filter(match).length}건</button>)}
   </div>
  </header>
  <div className="today-intake-list">
   {visible.length?visible.map(r=><div className="today-intake-row" key={r.id}>
    <div>
     <div className="today-intake-title"><b>{r.title}</b><span className={`today-intake-status ${r.status==='접수'?'pending awaiting-intake':r.status.endsWith('완료')?'complete':'pending'}`}>현재 {r.status}</span></div>
     <small>{[received(r)?'접수 '+displayTime(r.at):'',completed(r)?r.endLabel+' '+displayTime(r.end!):'',r.label,r.assignee?'담당 '+r.assignee:''].filter(Boolean).join(' · ')}</small>
     {r.status==='점검 대기'&&<p className="today-intake-next"><strong>다음 담당 · {r.assignee||'지정 담당자 확인 필요'}</strong><br/>시설팀 일일점검 요청에서 담당 점검을 시작하고 결과를 등록합니다.</p>}
    </div>
    {r.status==='점검 대기'&&<button type="button" className="secondary" onClick={()=>onOpenRequest(r.id)}>점검 요청 열기</button>}
    {r.detailId&&<button type="button" className="secondary" onClick={()=>onOpen(r.detailId!)}>기록 보기</button>}
   </div>):<p>선택한 날짜와 조건에 해당하는 기록이 없습니다.</p>}
  </div>
 </section>;
}
