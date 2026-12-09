import {useState} from 'react';
import type {ReactNode} from 'react';
import DashboardDisclosure from './DashboardDisclosure';
import type {DataGuide} from './PreventiveData';

const guideId='fft-equipment-measurement';
const marker='[PDM:'+guideId+']';
const fields=[
 ['측정 위치·방향','예: 구동측 고정 베어링 하우징 · 수평'],
 ['측정 일시·운전 조건','예: 12월 9일 14:00 · 정상 부하 · 1,470 rpm'],
 ['진동값·주파수','측정값과 단위, 피크 또는 RMS, 주요 주파수(Hz)'],
 ['판정 근거·후속 조치','비교 기준, 원시 파일 위치, 재측정 또는 조치 내용'],
] as const;

type FftRecord={id:string;title:string;equipmentId:string;equipmentName:string;date:string;status:string;note:string};
const prefix=(label:string)=>label+' · ';
export const isFftEquipmentNote=(note:string)=>note.split('\n').includes(marker);
const fieldValue=(note:string,label:string)=>note.split('\n').find(line=>line.startsWith(prefix(label)))?.slice(prefix(label).length)??'';
export const fftEquipmentMemo=(note:string)=>note.split('\n').filter(line=>line!==marker&&!fields.some(([label])=>line.startsWith(prefix(label)))).join('\n');
export function fftEquipmentNote(note:string,memo:string,update?:{label:string;value:string}){
 const readings=fields.map(([label])=>prefix(label)+(update?.label===label?update.value:fieldValue(note,label)));
 return [marker,...readings,memo].join('\n');
}

export function FftEquipmentFields({note,onChange,children}:{note:string;onChange:(note:string)=>void;children?:ReactNode}){
 return <fieldset className="facility-review">
  <legend>FFT 측정 기록</legend>
  {fields.map(([label,hint])=><label key={label}>{label}
   <input value={fieldValue(note,label)} placeholder={hint} maxLength={200}
    onChange={e=>onChange(fftEquipmentNote(note,fftEquipmentMemo(note),{label,value:e.target.value}))}/>
  </label>)}
  {children}
 </fieldset>;
}

const equipmentGuide:DataGuide={
 id:guideId,title:'설비 FFT 측정',target:'작업 양식에서 설비 선택',
 benefit:'동일 조건의 진동 측정 결과를 설비별로 비교합니다.',
 items:['측정점·센서 위치 확인','회전속도·부하 및 측정 조건 확인','진동 실측과 후속 조치 확인'],
 proof:'측정값에 단위를 남기고 설비별 승인 기준 및 동일 조건 기록과 비교합니다.',
};

export default function FftEquipmentRecords({records,onStart,onRecord}:{
 records:FftRecord[];onStart:(guide:DataGuide)=>void;onRecord:(id:string)=>void;
}){
 const [equipment,setEquipment]=useState('');
 const [query,setQuery]=useState('');
 const saved=records.filter(record=>isFftEquipmentNote(record.note)).sort((a,b)=>b.date.localeCompare(a.date)||a.title.localeCompare(b.title,'ko'));
 const options=[...new Map(saved.map(record=>[record.equipmentId,record.equipmentName])).entries()].sort((a,b)=>a[1].localeCompare(b[1],'ko'));
 const search=query.trim().toLowerCase();
 const visible=saved.filter(record=>(!equipment||record.equipmentId===equipment)
  &&[record.title,record.equipmentName,record.equipmentId,record.note].join(' ').toLowerCase().includes(search));
 return <section className="card cm-panel">
  <div className="section-title">
   <h2>다른 설비 FFT 측정 기록</h2>
   <button type="button" className="primary" onClick={()=>onStart(equipmentGuide)}>다른 설비 측정 기록 작성</button>
  </div>
  <DashboardDisclosure label={'설비별 측정 기록 '+saved.length+'건'}>
   <div className="pm-controls">
    <label>설비<select value={equipment} onChange={e=>setEquipment(e.target.value)}><option value="">전체 설비</option>{options.map(([id,name])=><option key={id} value={id}>{name} · {id}</option>)}</select></label>
    <label>측정 기록 검색<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="설비·측정 위치·결과"/></label>
   </div>
   <p role="status">조회 {visible.length}건</p>
   {!visible.length&&<p>조회되는 측정 기록이 없습니다.</p>}
   {visible.map(record=><button type="button" className="planning-task" key={record.id} onClick={()=>onRecord(record.id)}>
    {record.equipmentName} · {record.title} · {record.date} · {record.status} ↗
   </button>)}
  </DashboardDisclosure>
 </section>;
}
