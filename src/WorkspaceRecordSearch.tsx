import {useState} from 'react';
import {matchesEquipmentSearch} from './equipment-options';
import type {WorkPlan} from './maintenance';

type SearchRecord={
 id:string; type:'inspection'|'workorder'; title:string; equipmentName:string;
 equipmentId:string; assignee:string; date:string; status:string; note:string; planning?:WorkPlan;
};

export default function WorkspaceRecordSearch({query,records,onOpen}:{
 query:string; records:SearchRecord[]; onOpen:(id:string)=>void;
}){
 const [limit,setLimit]=useState(8);
 const words=query.trim().split(/\s+/);
 const matches=records.filter(record=>{
  const plan=record.planning;
  const fields=[record.title,record.equipmentName,record.equipmentId,record.assignee,record.date,
   record.note,plan?.failurePart,plan?.failureCause,plan?.failureRemedy,plan?.failureEvidence].join(' ');
  return words.every(word=>matchesEquipmentSearch(fields,word));
 }).sort((a,b)=>Number(matchesEquipmentSearch(b.title,query))-Number(matchesEquipmentSearch(a.title,query))
   || b.date.localeCompare(a.date));
 return <section className="card cm-panel" aria-labelledby="workspace-record-search">
  <h2 id="workspace-record-search">작업·점검 검색 결과</h2>
  <p role="status">{matches.length?matches.length+'건':'일치하는 작업·점검 기록이 없습니다.'}</p>
  {matches.slice(0,limit).map(record=><button key={record.id} type="button" className="record-item" onClick={()=>onOpen(record.id)}>
   <span><strong>{record.title}</strong><br/>
    <small>{record.type==='inspection'?'점검 기록':'보전 작업'} · {record.status} · {record.date} · {record.equipmentName}{record.assignee?' · '+record.assignee:''}</small></span>
   <span>기록 열기 ↗</span>
  </button>)}
  {matches.length>limit&&<button type="button" className="secondary" onClick={()=>setLimit(value=>value+8)}>검색 결과 더 보기</button>}
 </section>;
}
