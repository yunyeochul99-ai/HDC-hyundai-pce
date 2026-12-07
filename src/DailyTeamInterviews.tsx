import {useEffect,useState} from 'react';
import {readableError,supabase} from './backend';
import InterviewFollowUp,{type InterviewFollowUpActions} from './InterviewFollowUp';

const mobileEquipmentItems=[
 ['grease','지정 급유점 그리스 주입 여부'],
 ['clean','청소 중 확인한 외관 이상'],
 ['brake','브레이크(정지장치) 작동 이상'],
 ['leak','오일 누유'],
 ['noise','이상 소음'],
] as const;

const duties=[
 {id:'bp',title:'B/P · 모래·자갈 이송',items:[
  ['area','이송 컨베이어 주변과 바닥 낙하 자재 확인'],
  ['belt','벨트 외관·이상음 확인'],
  ['recovery','낙하 자재 회수 여부와 이상 사항 확인'],
 ]},
 {id:'forklift',title:'지게차',items:mobileEquipmentItems},
 {id:'loader',title:'휠로더',items:mobileEquipmentItems},
 {id:'boiler',title:'보일러',items:[['grease','지정 급유점 그리스 주입 여부'],['noise','이상 소음']]},
 {id:'electric',title:'전기·용접 협업',items:[['handoff','전기·크레인 고장 수리 협업 및 미조치 인계 확인']]},
 {id:'supervisor',title:'기전팀 진행 총괄',items:[['overview','당일 점검·수리 진행 및 미조치 사항 확인']]},
] as const;
type Amendment={version:number;reason:string;amended_name:string;amended_at:string;previous_assignee:string;assignee:string;previous_exceptions:Record<string,string>;exceptions:Record<string,string>};
type Row={role_code:string;assignee:string;exceptions:Record<string,string>;version:number;completed_at:string|null;recorded_name:string;mobile_checks?:boolean;amendments?:Amendment[]};
type Inbox={allowed:false}|{allowed:true;day:string;today:string;rows:Row[];defaults?:Record<string,string>};
type Draft={assignee:string;exceptions:Record<string,string>};
const empty:Draft={assignee:'',exceptions:{}};

export default function DailyTeamInterviews({followUp}:{followUp:InterviewFollowUpActions}){
 const [state,setState]=useState<Inbox|null>(null);
 const [day,setDay]=useState('');
 const [edits,setEdits]=useState<Record<string,Draft>>({});
 const [chosen,setChosen]=useState<string[]>([]);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [amending,setAmending]=useState('');
 const [reason,setReason]=useState('');
 async function load(date?:string){
  const {data,error}=await supabase.rpc('hdc_v2_daily_interviews',{p_day:date||null});
  if(error)throw Error(readableError(error));
  return data as Inbox;
 }
 useEffect(()=>{let active=true;void load(day).then(value=>{if(active)setState(value);})
  .catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[day]);
 function draft(id:string,row?:Row):Draft{ return edits[id]||row||{...empty,assignee:state?.allowed?state.defaults?.[id]||'':''}; }
 async function save(ids:string[],complete:boolean){
  if(busy||!state?.allowed)return;
  const rows=ids.map(id=>{
   const row=state.rows.find(x=>x.role_code===id);
   const value=draft(id,row);
   return {role:id,version:row?.version||0,assignee:value.assignee.trim(),exceptions:value.exceptions,mobile_checks:id==='forklift'};
  });
  if(!rows.length||rows.some(r=>!r.assignee||Object.values(r.exceptions).some(note=>!note.trim()))){
   setError('현장 담당자를 입력하고 선택한 이상 항목의 내용을 적으세요.');return;
  }
  if(ids.length>1&&rows.some(r=>Object.keys(r.exceptions).length)){
   setError('이상 사항이 있는 역할은 건별로 완료하세요.');return;
  }
  setBusy(true);setError('');setNotice('');
  try{
   const {data,error}=await supabase.rpc('hdc_v2_save_daily_interviews',{p_day:state.day,p_rows:rows,p_complete:complete});
   if(error)throw Error(readableError(error));
   setState(data as Inbox);
   setEdits(old=>Object.fromEntries(Object.entries(old).filter(([id])=>!ids.includes(id))));
   setChosen(old=>old.filter(id=>!ids.includes(id)));
   setNotice(complete?`${rows.length}건의 인터뷰 점검을 완료했습니다.`:'담당자와 작성 내용을 저장했습니다.');
  }catch(e){setError(e instanceof Error?e.message:'저장 결과를 확인하세요.');}
  finally{setBusy(false);}
 }
 async function amend(row:Row,value:Draft){
  if(!state?.allowed||busy||!reason.trim()||!value.assignee.trim()||Object.values(value.exceptions).some(note=>!note.trim()))return;
  setBusy(true);setError('');setNotice('');
  try{
   const response=await supabase.rpc('hdc_v2_amend_daily_interview',{
    p_day:state.day,p_role:row.role_code,p_version:row.version,p_assignee:value.assignee.trim(),p_exceptions:value.exceptions,p_reason:reason.trim(),
   });
   if(response.error)throw Error(readableError(response.error));
   setState(response.data as Inbox);closeAmendment();setNotice('완료 기록을 수정했습니다. 수정 이력에서 확인할 수 있습니다.');
  }catch(e){setError(e instanceof Error?e.message:'수정 결과를 확인하세요.');}
  finally{setBusy(false);}
 }
 function closeAmendment(){
  setEdits(old=>Object.fromEntries(Object.entries(old).filter(([id])=>id!==amending)));
  setAmending('');setReason('');
 }
 if(state&&!state.allowed)return null;
 if(!state)return error?<p role="alert">{error}</p>:null;
 const writable=state.day===state.today&&new Date(state.today+'T00:00:00Z').getUTCDay()!==0;
 return <details className="card facility-review daily-interview-disclosure">
  <summary>기전팀 일일 인터뷰 점검 <span className="number-pill">{state.rows.filter(row=>row.completed_at).length}/{duties.length}</span></summary>
  <p>기본 담당자가 자동으로 입력됩니다. 담당자가 달라지면 해당 날짜의 이름을 바꿔 저장하세요. 인터뷰를 마친 정상 항목은 선택해 일괄 완료할 수 있습니다.</p>
  <label>인터뷰 점검일 <input type="date" value={day||state.day} max={state.today} disabled={busy} onChange={event=>{
   if(Object.keys(edits).length&&!window.confirm('저장하지 않은 입력을 버리고 점검일을 바꿀까요?'))return;
   setAmending('');setReason('');setState(null);setDay(event.target.value);setEdits({});setChosen([]);setError('');setNotice('');
  }}/></label>
  {writable&&<button type="button" className="primary" disabled={busy||!chosen.length} onClick={()=>void save(chosen,true)}>선택 {chosen.length}건 이상 없음 일괄 기록·완료</button>}
  {error&&<p role="alert" className="error-msg">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
  {duties.map(duty=>{
   const row=state.rows.find(x=>x.role_code===duty.id);
   const value=draft(duty.id,row);
   const isAmending=amending===duty.id;
   const canEdit=!busy&&(isAmending||(writable&&!row?.completed_at));
   const update=(patch:Partial<Draft>)=>setEdits(old=>({...old,[duty.id]:{...value,...patch}}));
   const abnormal=Object.keys(value.exceptions).length>0;
   const legacyForklift=duty.id==='forklift'&&!!row?.completed_at&&!row.mobile_checks;
   const items=legacyForklift?duty.items.filter(([key])=>key!=='brake'&&key!=='leak'):duty.items;
   return <fieldset key={duty.id} className="form-approval-confirm">
    <legend>{duty.title} · {row?.completed_at?(abnormal?'이상 있음 · 완료':'이상 없음 · 완료'):'확인 대기'}</legend>
    <label>현장 담당자<input maxLength={120} value={value.assignee} disabled={!canEdit} placeholder="인터뷰한 담당자 이름" onChange={e=>update({assignee:e.target.value})}/></label>
    {duty.id==='bp'&&<p className="footnote">회수는 정지·에너지 차단 등 사내 안전 절차를 따라야 합니다.</p>}
    {duty.id==='electric'&&<p className="footnote">전기·용접 협업 사항만 확인합니다. 수리 실행과 완료는 보전 작업에서 기록합니다.</p>}
    {legacyForklift&&<p className="footnote">당시 점검표에는 브레이크와 오일 누유 항목이 없었습니다.</p>}
    {items.map(([key,label])=><div key={key}>
     {canEdit?<label><input type="checkbox" checked={key in value.exceptions} onChange={e=>{
      const exceptions={...value.exceptions};
      if(e.target.checked){exceptions[key]='';setChosen(old=>old.filter(id=>id!==duty.id));}
      else delete exceptions[key];
      update({exceptions});
     }}/> 이상 · {label}</label>:<p>{label} · {key in value.exceptions?'이상':row?.completed_at?'이상 없음':'확인 대기'}</p>}
     {key in value.exceptions&&<label>이상 내용<textarea value={value.exceptions[key]} maxLength={600} disabled={!canEdit} onChange={e=>update({exceptions:{...value.exceptions,[key]:e.target.value}})}/></label>}
     {row?.completed_at&&!isAmending&&row.exceptions[key]?.trim()&&<InterviewFollowUp actions={followUp} day={state.day} role={duty.id} item={key} section={duty.title} label={label} note={row.exceptions[key]}/>}
    </div>)}
    {row&&<p className="footnote">기록자 {row.recorded_name}{row.completed_at?' · 완료 '+new Date(row.completed_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):''}</p>}
    {row?.completed_at&&!isAmending&&<button type="button" className="secondary" disabled={busy||!!amending} onClick={()=>{setError('');setNotice('');setAmending(duty.id);}}>기록 수정</button>}
    {row&&isAmending&&<div>
     <label>수정 사유<input maxLength={500} value={reason} disabled={busy} onChange={e=>setReason(e.target.value)}/></label>
     <button type="button" className="secondary" disabled={busy} onClick={closeAmendment}>수정 취소</button>
     <button type="button" className="primary" disabled={!canEdit||!reason.trim()||!value.assignee.trim()||Object.values(value.exceptions).some(note=>!note.trim())} onClick={()=>void amend(row,value)}>수정 저장</button>
     {error&&<p role="alert" className="error-msg">{error}</p>}
    </div>}
    {!!row?.amendments?.length&&<details><summary>수정 이력 {row.amendments.length}건</summary>
     {row.amendments.map(a=><article key={a.version}>
      <p>{a.amended_name} · {new Date(a.amended_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})} · {a.reason}</p>
      <p>수정 전 담당자 {a.previous_assignee} · 수정 후 담당자 {a.assignee}</p>
      {items.filter(([key])=>a.previous_exceptions[key]!==a.exceptions[key]).map(([key,label])=><p key={key}>{label} · 수정 전 {a.previous_exceptions[key]||'이상 없음'} · 수정 후 {a.exceptions[key]||'이상 없음'}</p>)}
     </article>)}
    </details>}
    {canEdit&&!isAmending&&<>
     <label><input type="checkbox" checked={chosen.includes(duty.id)} disabled={abnormal||!value.assignee.trim()} onChange={e=>setChosen(old=>e.target.checked?[...old,duty.id]:old.filter(id=>id!==duty.id))}/> 인터뷰 확인 · 이상 없음</label>
     <div className="button-row"><button type="button" className="secondary" disabled={!value.assignee.trim()} onClick={()=>void save([duty.id],false)}>담당·메모 저장</button>
      <button type="button" className="primary" disabled={!value.assignee.trim()} onClick={()=>void save([duty.id],true)}>{abnormal?'이상 내용 기록·완료':'이상 없음 기록·완료'}</button></div>
    </>}
   </fieldset>;
  })}
 </details>;
}
