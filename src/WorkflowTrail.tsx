import {useState} from 'react';
import {flowLabels,saveReportedReceiver,saveReportedRequester,type FlowEvent} from './workflow';
import {workflowRequester} from './workflow-requester';
import './workflow.css';
const stamp=(s:string)=>new Date(s).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
type ReceiverEditor={recordId:string;onSaved:(events:FlowEvent[])=>void};

export default function WorkflowTrail({events,ids,receiverEditor}:{events:FlowEvent[];ids:Set<string>;receiverEditor?:ReceiverEditor}){
 const [editing,setEditing]=useState<'request'|'accept'|null>(null);
 const [basis,setBasis]=useState('');
 const [previousRequester,setPreviousRequester]=useState<number|null>(null);
 const [name,setName]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const history=events.filter(e=>ids.has(e.entity_id));
 const recordId=receiverEditor?.recordId??ids.values().next().value;
 const reported=history.filter(e=>e.entity_id===recordId&&e.stage==='accept_manual').at(-1);
 const requester=history.filter(e=>e.entity_id===recordId&&e.stage==='request_manual').reduce<FlowEvent|undefined>((latest,event)=>!latest||event.id>latest.id?event:latest,undefined);
 const last=(stages:string[])=>stages.includes('request')?workflowRequester(history):history.filter(e=>stages.includes(e.stage)).at(-1);
 const stages=[['요청자',['request']],['접수자',['accept']],['승인자',['approve']],['완료자',['complete','inspection']]] as const;

 async function savePerson(){
  if(!receiverEditor||busy||!editing||!name.trim()||(editing==='request'&&!basis.trim()))return;
  setBusy(true);
  setError('');
  try{
   const refreshed=editing==='request'
    ?await saveReportedRequester(receiverEditor.recordId,name.trim(),basis.trim(),previousRequester)
    :await saveReportedReceiver(receiverEditor.recordId,name.trim(),reported?.id??null);
   receiverEditor.onSaved(refreshed);
   setEditing(null);
  }catch(e){
   setError(e instanceof Error?e.message:'저장 결과를 확인하세요.');
  }finally{setBusy(false);}
 }

 return <section className="workflow-trail" aria-label="단계별 실제 처리자">
  <h3>요청 → 접수 → 승인 → 완료</h3>
  <div className="workflow-steps">{stages.map(([label,keys])=>{
   const event=last([...keys]);
   const manual=label==='접수자'?reported:label==='요청자'?requester:undefined;
   return <div key={label} className={'workflow-step '+(label==='요청자'?'request':label==='승인자'?'approval':'facility')}>
    <small>{event&&label==='완료자'?flowLabels[event.stage]:label}</small>
    <b>{manual?.reported_requester||manual?.reported_receiver||event?.actor_name||'처리 이력 없음'}</b>
    <small>{manual?'공장장 입력 · '+stamp(manual.occurred_at):event?stamp(event.occurred_at):'미처리 또는 기존 이력 미수집'}</small>
    {!manual&&event?.recovered&&<small>기존 저장 정보로 확인</small>}
    {label==='요청자'&&receiverEditor&&!editing&&<button type="button" className="secondary" onClick={()=>{
     setName(requester?.reported_requester||event?.actor_name||'');setBasis('');setPreviousRequester(requester?.id??null);setError('');setEditing('request');
    }}>{manual||event?'요청자 수정':'요청자 입력'}</button>}
    {label==='접수자'&&receiverEditor&&!editing&&<button type="button" className="secondary" onClick={()=>{
     setName(manual?.reported_receiver||event?.actor_name||'');setError('');setEditing('accept');
    }}>{manual||event?'접수자 수정':'접수자 입력'}</button>}
   </div>;
  })}</div>
  {editing&&receiverEditor&&<div>
   <label>{editing==='request'?'실제 요청자':'현장 접수자'}<input value={name} maxLength={100} disabled={busy} onChange={event=>setName(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.nativeEvent.isComposing){event.preventDefault();void savePerson();}}}/></label>
   {editing==='request'&&<label>확인 근거<textarea required value={basis} maxLength={500} disabled={busy} onChange={event=>setBasis(event.target.value)} placeholder="예: 작업일지 또는 현장 확인 내용"/></label>}
   <button type="button" className="primary" disabled={busy||!name.trim()||(editing==='request'&&!basis.trim())} onClick={()=>void savePerson()}>{editing==='request'?'요청자 저장':'접수자 저장'}</button>
   <button type="button" className="secondary" disabled={busy} onClick={()=>setEditing(null)}>취소</button>
   {error&&<p role="alert">{error}</p>}
  </div>}
  <details><summary>상세 처리 이력 {history.length}건</summary><ol>{history.map(e=><li key={e.id}>
   <b>{flowLabels[e.stage]} · {e.reported_requester||e.reported_receiver||e.actor_name}</b>
   <span>{stamp(e.occurred_at)} · {e.evidence}{e.reported_requester||e.reported_receiver?' · 입력·수정 계정 '+e.actor_name:''}</span>
  </li>)}</ol><p>수동 입력한 현장 요청자·접수자와 입력·수정 계정은 상세 이력에서 확인할 수 있습니다. 점검 완료와 수리 완료는 별도 단계입니다.</p></details>
 </section>;
}
export function WorkflowKpi({events,start,end,activeIds}:{events:FlowEvent[];start:string;end:string;activeIds:Set<string>}){
 const selected=events.filter(e=>e.stage!=='accept_manual'&&e.stage!=='request_manual'&&activeIds.has(e.entity_id)&&(()=>{const d=new Date(e.occurred_at).toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});return d>=start&&d<=end;})());
 const people=[...new Set(selected.map(e=>e.actor_id))];
 const count=(id:string,stage:string)=>new Set(selected.filter(e=>e.actor_id===id&&e.stage===stage).map(e=>e.entity_id)).size;
 const response=(id:string)=>{const accepted=selected.filter(e=>e.actor_id===id&&e.stage==='accept');const values=accepted.map(e=>{const request=events.find(r=>r.entity_id===e.entity_id&&r.stage==='request');return request?Math.max(0,(Date.parse(e.occurred_at)-Date.parse(request.occurred_at))/60000):null;}).filter((n):n is number=>n!==null);return values.length?`${Math.round(values.reduce((a,b)=>a+b,0)/values.length)}분 (${values.length}건)`:'집계 자료 없음';};
 const rows=people.map(id=>[selected.filter(e=>e.actor_id===id).at(-1)?.actor_name||'이름 미등록',count(id,'request'),count(id,'accept'),count(id,'inspection'),count(id,'approve'),count(id,'complete'),response(id)]);
 const exportCsv=()=>{const c=(v:unknown)=>'"'+String(v??'').replace(/^[\s]*[=+@-]/,"'$&").replace(/"/g,'""')+'"';const data=[['담당자별 처리 KPI',start,end],['처리자','요청(건)','접수(건)','점검완료(건)','승인(건)','수리완료(건)','평균 접수 대기시간(분·표본수)'],...rows,[],['단계별 원본 이력'],['연결 기록 ID','단계','실제 처리자','계정 ID','처리시각(KST)','근거','기존 정보 복원'],...selected.map(e=>[e.entity_id,flowLabels[e.stage],e.actor_name,e.actor_id,stamp(e.occurred_at),e.evidence,e.recovered?'예':'아니요'])].map(r=>r.map(c).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob(['\uFEFF'+data],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`담당자별_KPI_${start}_${end}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 return <section className="card workflow-kpi"><h2>담당자별 처리 KPI</h2><p>{start} ~ {end} · 실제 처리 계정·한국시간 기준 · 재처리·재승인은 같은 기록을 담당자별 1건으로 집계</p><button className="secondary" onClick={exportCsv}>담당자 KPI·처리 이력 CSV</button>{rows.length?<div className="table-wrap"><table><thead><tr>{['처리자','요청','접수','점검 완료','승인','수리 완료','평균 접수 대기시간'].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={people[i]}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table></div>:<p>선택 기간에 확인 가능한 처리 이력이 없습니다.</p>}<p className="footnote">요청~접수 간 경과시간은 휴일·야간을 포함한 실제 대기시간입니다. 과거 접수자·완료자는 근거가 없으면 집계하지 않습니다. 과거 승인 시각은 최종 저장 시각일 수 있습니다. 보관 삭제 기록은 제외하며 원본 이력은 보존합니다. 처리 건수는 인사평가 점수나 업무 난이도를 뜻하지 않습니다.</p></section>;
}
