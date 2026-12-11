import {useEffect,useState} from 'react';
import {supabase} from './backend';
import {loadSafetyInspections,type SafetyInspection} from './safety-inspections';

type RecordEntry={id:string;type:string;title:string;status:string;createdAt?:string;updatedAt?:string};
type FftEntry={id:string;reference:string;source:string;measured_at:string;created_at:string};
type FftSession={id:string;title:string};
type Entry={key:string;group:string;label:string;status:string;at?:string;open:()=>void};

const day=(time:string)=>new Date(time).toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
const hour=(time:string)=>new Date(time).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit'});
const timestamp=(value?:string)=>value&&Number.isFinite(Date.parse(value))?value:undefined;

function changes(id:string,group:string,label:string,status:string,created?:string,updated?:string,open:()=>void=()=>{}):Entry[]{
 const at=timestamp(created);
 const latest=timestamp(updated);
 const rows:Entry[]=[{key:id+'-created',group,label,status:at?'등록 · '+status:'등록일 미확인 · '+status,at,open}];
 if(latest&&(!at||Date.parse(latest)>Date.parse(at)))rows.push({key:id+'-updated',group,label,status:'최근 갱신 · '+status,at:latest,open});
 return rows;
}

async function loadFft(){
 const rows:FftEntry[]=[];
 const pageSize=500;
 for(let from=0;;from+=pageSize){
  const {data,error}=await supabase.from('hdc_v2_fft_comparisons').select('id,reference,source,measured_at,created_at')
   .order('created_at',{ascending:false}).order('id').range(from,from+pageSize-1);
  if(error)throw error;
  rows.push(...data);
  if(data.length<pageSize)return rows;
 }
}

export default function RegistrationHistory({records,refresh,openRecord,openSafety,openFFT}:{
 records:RecordEntry[];refresh:number;openRecord:(id:string)=>void;openSafety:(id:string)=>void;openFFT:()=>void;
}){
 const [safety,setSafety]=useState<SafetyInspection[]>([]);
 const [fft,setFft]=useState<FftEntry[]>([]);
 const [sessions,setSessions]=useState<FftSession[]>([]);
 const [filter,setFilter]=useState('');
 const [state,setState]=useState<{loading:boolean;errors:string[]}>({loading:true,errors:[]});
 useEffect(()=>{
  let active=true;
  setState({loading:true,errors:[]});
  void Promise.allSettled([loadSafetyInspections(),loadFft(),supabase.from('hdc_v2_fft_sessions').select('id,title').order('id').then(({data,error})=>{
   if(error)throw error;
   return data;
  })]).then(([inspection,comparison,session])=>{
   if(!active)return;
   setSafety(inspection.status==='fulfilled'?inspection.value:[]);
   setFft(comparison.status==='fulfilled'?comparison.value:[]);
   setSessions(session.status==='fulfilled'?session.value:[]);
   setState({loading:false,errors:[inspection.status==='rejected'?'안전점검':'',comparison.status==='rejected'?'FFT 비교 기록':'',session.status==='rejected'?'FFT 원본 묶음':''].filter(Boolean)});
  });
  return ()=>{active=false;};
 },[refresh]);
 const entries=[
  ...records.flatMap(r=>changes(r.id,r.type==='inspection'?'설비점검':'보전작업',r.title,r.status,r.createdAt,r.updatedAt,()=>openRecord(r.id))),
  ...safety.flatMap(r=>changes(r.id,'안전점검',r.area,r.cadence+' · '+r.status,r.created_at,r.updated_at,()=>openSafety(r.id))),
  ...fft.map<Entry>(r=>({key:r.id,group:'FFT·소음',label:r.reference,status:'등록 · '+(r.source==='fft'?'측정':'영상')+' · 측정일 '+r.measured_at,at:timestamp(r.created_at),open:openFFT})),
  ...sessions.map<Entry>(r=>({key:r.id,group:'FFT·소음',label:r.title,status:'원본 자료 · 등록일 미확인',open:openFFT})),
 ].sort((a,b)=>(b.at??'').localeCompare(a.at??''));
 const days=new Map<string,Entry[]>();
 for(const row of entries){
  if(filter&&row.group!==filter)continue;
  const date=row.at?day(row.at):'등록일 미확인';
  const group=days.get(date)??[];
  group.push(row);days.set(date,group);
 }
 return <section className="card" aria-label="날짜별 데이터 등록·갱신">
  <h2>날짜별 데이터 등록·갱신</h2>
  <p>서버에 남은 등록 시각과 최근 갱신 시각을 한국시간 기준으로 표시합니다.</p>
  <label>업무 항목 <select value={filter} onChange={event=>setFilter(event.target.value)}>
   <option value="">전체</option>
   {['설비점검','안전점검','보전작업','FFT·소음'].map(group=><option key={group}>{group}</option>)}
  </select></label>
  {state.loading&&<p role="status">서버 기록 조회 중…</p>}
  {state.errors.length>0&&<p role="alert">{state.errors.join('·')} 조회에 실패했습니다. 최신 서버 기록 조회로 다시 확인할 수 있습니다.</p>}
  {!state.loading&&!days.size&&<p>표시할 기록이 없습니다.</p>}
  {[...days].map(([date,rows],index)=><details className="dashboard-disclosure" key={date} open={index===0}>
   <summary>{date} · {rows.length}건</summary>
   <ul>{rows.map(row=><li key={row.key}><button type="button" className="text-btn" onClick={row.open}>
    {row.at&&hour(row.at)+' · '}{row.group} · {row.label} · {row.status} ↗
   </button></li>)}</ul>
  </details>)}
 </section>;
}
