import {useState} from 'react';
import {buildIntake,completedOn,intakeActivityTime,intakeDay,isDone,needsCompletionTime,receivedOn,timeFormat} from './today-intake';
import type {IntakeEntry,IntakeWork} from './today-intake';
import type {InspectionRequest} from './inspection-hub';
import type {FlowEvent} from './workflow';
import {matchesEquipmentSearch} from './equipment-options';
import './today-intake.css';

export type {IntakeWork} from './today-intake';

export default function TodayIntake({requests,work,workflow,search,equipmentName,memberName,onOpen}:{
 requests:InspectionRequest[];work:IntakeWork[];workflow:FlowEvent[];search:string;
 equipmentName:(id:string)=>string;memberName:(id:string)=>string;onOpen:(id:string)=>void;
}){
 const today=intakeDay(new Date().toISOString());
 const [selectedDate,setSelectedDate]=useState('');
 const [filter,setFilter]=useState('all');
 const date=selectedDate||today;
 const entries=buildIntake(requests,work,workflow,equipmentName,memberName)
  .filter(r=>receivedOn(r,date)||completedOn(r,date))
  .filter(r=>matchesEquipmentSearch(`${r.label} ${r.title} ${r.equipment||''} ${r.assignee} ${r.status}`,search));
 const received=(r:IntakeEntry)=>receivedOn(r,date);
 const completed=(r:IntakeEntry)=>completedOn(r,date);
 const filters=[
  {key:'all',label:'전체',match:(_r:IntakeEntry)=>true},
  {key:'received',label:'당일 접수',match:received},
  {key:'complete',label:'당일 완료',match:completed},
  {key:'pending',label:'접수 건 중 현재 미완료',match:(r:IntakeEntry)=>received(r)&&!isDone(r)},
 ];
 const activityTime=(r:IntakeEntry)=>intakeActivityTime(r,date);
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
     <div className="today-intake-title"><b>{r.title}</b><span className={`today-intake-status ${r.status.endsWith('완료')?'complete':'pending'}`}>현재 {r.status}</span></div>
     <small>{[received(r)?'접수 '+displayTime(r.at):'',completed(r)?r.endLabel+' '+displayTime(r.end!):'',needsCompletionTime(r)?'완료 시각 미등록 · 보완 필요':'',r.label,r.assignee?'담당 '+r.assignee:''].filter(Boolean).join(' · ')}</small>
    </div>
    {r.detailId&&<button type="button" className="secondary" onClick={()=>onOpen(r.detailId!)}>기록 보기</button>}
   </div>):<p>선택한 날짜와 조건에 해당하는 기록이 없습니다.</p>}
  </div>
 </section>;
}
