import {useState} from 'react';

type Row={id:string;title:string;equipmentName:string;equipmentId:string;date:string;status:string;assignee:string;planning?:{plannedDate:string;window:string}};
const choices=['등록 작업','미완료','완료 기록','미계획 보완 필요'] as const;

export default function PbmRecordCounts({records,canEdit,onEdit,onOpen}:{
 records:Row[];canEdit:(id:string)=>boolean;onEdit:(id:string)=>void;onOpen:(id:string)=>void;
}){
 const [selected,setSelected]=useState<number>();
 const open=records.filter(record=>record.status!=='완료');
 const groups=[records,open,records.filter(record=>record.status==='완료'),
  open.filter(record=>!record.planning?.plannedDate||record.planning.window==='unplanned')];
 return <>
  <div className="cm-metrics pbm-counts" role="group" aria-label="계획사후보전 기록 집계">
   {choices.map((label,index)=><button type="button" key={label} className="secondary"
    aria-expanded={selected===index} aria-controls="pbm-count-records"
    onClick={()=>setSelected(selected===index?undefined:index)}>
    {label}<b>{groups[index].length}건</b>
   </button>)}
  </div>
  <section id="pbm-count-records" className="pbm-count-records" hidden={selected===undefined}>
   {selected!==undefined&&<>
    <h3>{choices[selected]} · {groups[selected].length}건</h3>
    {!groups[selected].length&&<p>해당하는 작업이 없습니다.</p>}
    {groups[selected].map(record=><button type="button" className="record-item" key={record.id}
     onClick={()=>canEdit(record.id)?onEdit(record.id):onOpen(record.id)}>
     <span><strong>{record.title}</strong><br/>
      <small>{record.date} · {record.equipmentName} {record.equipmentId} · {record.status}{record.assignee?' · '+record.assignee:''}</small>
     </span>
     <span>{canEdit(record.id)?'기록 수정':'기록 열기'} ↗</span>
    </button>)}
   </>}
  </section>
 </>;
}
