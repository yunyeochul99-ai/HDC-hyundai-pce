import './missing-work-records.css';
import {useState} from 'react';
import {validWorkTimestamp,workIntervalMinutes,type WorkPlan} from './maintenance';

type Row={id:string;title:string;equipmentName:string;assignee:string;date:string;status:string;planning?:WorkPlan};
type Gap={label:string;field?:'actualCost'|'downtimeStartAt'};

function missingFields(record:Row):Gap[]{
 const fields:Gap[]=[];
 if(!record.assignee.trim())fields.push({label:'담당자'});
 if(record.status!=='완료')return fields;
 const plan=record.planning;
 if(!validWorkTimestamp(plan?.actualStartAt||''))fields.push({label:'실제 시작'});
 if(!validWorkTimestamp(plan?.actualEndAt||''))fields.push({label:'실제 종료'});
 if(plan?.actualCost==null)fields.push({label:'실제 비용',field:'actualCost'});
 if(!plan?.downtimeNone&&(plan?.productionImpact||plan?.downtimeStartAt||plan?.downtimeEndAt)){
  const minutes=workIntervalMinutes(plan.downtimeStartAt||'',plan.downtimeEndAt||'');
  if(minutes===null||minutes<0)fields.push({label:'설비 정지·재가동 시각',field:'downtimeStartAt'});
 }
 return fields;
}

export default function MissingWorkRecords({records,userName,isOwner,onOpen}:{
 records:Row[];userName:string;isOwner:boolean;onOpen:(id:string,field?:Gap['field'])=>void;
}){
 const [assignee,setAssignee]=useState(isOwner||!userName.trim()?'all':'mine');
 const [limit,setLimit]=useState(8);
 const [animate,setAnimate]=useState(true);
 const rows=records.flatMap(record=>{
  const fields=missingFields(record);
  return fields.length?[{record,fields}]:[];
 }).sort((a,b)=>b.record.date.localeCompare(a.record.date)||a.record.title.localeCompare(b.record.title,'ko'));
 const byPerson=new Map(records.map(record=>[record.assignee.trim(),0] as [string,number]));
 for(const {record} of rows){
  const name=record.assignee.trim();
  byPerson.set(name,(byPerson.get(name)||0)+1);
 }
 const mine=userName.trim();
 const visible=rows.filter(({record})=>assignee==='all'||record.assignee.trim()===(assignee==='mine'?mine:assignee.slice(7)));
 return <section className={visible.length?("card cm-panel missing-work-attention"+(animate?" missing-work-pulse":"")):"card cm-panel"} aria-labelledby="missing-work-title">
  <div className="section-title"><h2 id="missing-work-title">담당자별 미입력 작업</h2>
   <label>담당자 <select value={assignee} onChange={event=>{setAssignee(event.target.value);setLimit(8);}}>
    <option value="all">전체 담당자 · {rows.length}건</option>
    {!!mine&&<option value="mine">내 기록 · {byPerson.get(mine)||0}건</option>}
    {[...byPerson].sort(([a],[b])=>a.localeCompare(b,'ko')).map(([name,count])=>
     <option key={name} value={'person:'+name}>{name||'담당 미지정'} · {count}건</option>)}
   </select></label>
  </div>
  <div className="missing-work-status">
   <p role="status">보완할 작업 {visible.length}건</p>
   {visible.length>0&&<button type="button" className="text-btn missing-work-animation-control" onClick={()=>setAnimate(value=>!value)}>{animate?'깜박임 끄기':'깜박임 켜기'}</button>}
  </div>
  {visible.length===0?<p>선택한 담당자의 미입력 작업이 없습니다.</p>:visible.slice(0,limit).map(({record,fields})=>
   <button key={record.id} type="button" className="record-item" onClick={()=>onOpen(record.id,fields[0].field)}>
    <span><strong>{record.title}</strong><br/>
    <small>{record.date} · {record.equipmentName} · {record.assignee.trim()||'담당 미지정'}</small><br/>
    <small>미입력 · {fields.map(field=>field.label).join(' · ')}</small></span>
    <span>{isOwner||record.assignee.trim()===mine?'보완 입력':'기록 열기'} ↗</span>
   </button>)}
  {visible.length>limit&&<button type="button" className="secondary" onClick={()=>setLimit(limit+8)}>미입력 작업 더 보기</button>}
 </section>;
}
