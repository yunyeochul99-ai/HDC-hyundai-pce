import {useCallback,useEffect,useRef,useState} from 'react';
import type {CatalogEquipment} from './catalog';
import DashboardDisclosure from './DashboardDisclosure';
import DailyTeamInterviews from './DailyTeamInterviews';
import type {InterviewFollowUpActions} from './InterviewFollowUp';
import EquipmentPicker from './EquipmentPicker';
import {matchesEquipmentSearch} from './equipment-options';
import {addSpecialPreventive,fetchPreventiveInbox,type PreventiveInboxData,type PreventiveTask} from './preventive-inbox';

export function usePreventiveInbox(){
  const [state,setState]=useState<PreventiveInboxData|null>(null);
  const [error,setError]=useState('');
  const version=useRef(0);
  const refresh=useCallback(async()=>{
    const read=++version.current;
    try{const next=await fetchPreventiveInbox();if(read===version.current){setState(next);setError('');}}
    catch(e){if(read===version.current)setError(e instanceof Error?e.message:'서버 상태를 다시 확인해 주세요.');}
  },[]);
  useEffect(()=>{
    void refresh();
    const timer=window.setInterval(refresh,30000);
    window.addEventListener('focus',refresh);
    return()=>{++version.current;window.clearInterval(timer);window.removeEventListener('focus',refresh);};
  },[refresh]);
  return {state,error,refresh};
}

export default function PreventiveInbox({equipment,search,onStart,onView,followUp,inbox}:{
  inbox:ReturnType<typeof usePreventiveInbox>;equipment:CatalogEquipment[];search:string;followUp:InterviewFollowUpActions;onStart:(task:PreventiveTask,date:string)=>void;onView:(id:string)=>void;
}){
  const {state,error,refresh}=inbox;
  const [notice,setNotice]=useState(''),[adding,setAdding]=useState(false);
  const [equipmentId,setEquipment]=useState(''),[reason,setReason]=useState(''),[criterion,setCriterion]=useState('');
  const [busy,setBusy]=useState(false),[formError,setFormError]=useState('');
  const id=useRef(''),saving=useRef(false);
  async function add(e:React.FormEvent){
    e.preventDefault();
    if(saving.current||!state?.allowed||!state.workday||!equipmentId||!reason.trim()||!criterion.trim())return;
    saving.current=true;setBusy(true);setFormError('');setNotice('');
    try{
      id.current||=crypto.randomUUID();
      await addSpecialPreventive(id.current,equipmentId,reason.trim(),criterion.trim());
      id.current='';setEquipment('');setReason('');setCriterion('');setAdding(false);
      setNotice('특별점검을 접수했습니다. 오늘 우선 점검 맨 위에 표시됩니다.');
      await refresh();
    }catch(e){setFormError(e instanceof Error?e.message:'접수 결과가 확인되지 않았습니다. 같은 내용으로 다시 시도하세요.');}
    finally{saving.current=false;setBusy(false);}
  }
  if(!state?.allowed)return <section className="card facility-review"><p role={error?'alert':'status'}>
    {error?'시설팀 접수 목록을 불러오지 못했습니다. '+error:state?'오늘 점검 접수와 결과 등록은 권한이 있는 시설팀과 공장장만 이용합니다.':'오늘 점검 접수 목록 확인 중…'}
  </p>{error&&<button type="button" className="secondary" onClick={refresh}>다시 확인</button>}</section>;
  const matches=(t:PreventiveTask)=>matchesEquipmentSearch(t.title+' '+t.equipment_id+' '+t.reason,search);
  const pending=state.tasks.filter(t=>!t.completed_at&&matches(t)),completed=state.tasks.filter(t=>t.completed_at&&matches(t));
  const groups=[
    {name:'오늘 우선 점검',items:pending.filter(t=>t.kind==='special'&&t.due_on===state.date)},
    {name:'이월 점검',items:pending.filter(t=>t.due_on<state.date)},
    {name:'오늘 정기 예방점검',items:pending.filter(t=>t.kind!=='special'&&t.due_on===state.date)},
  ];
  return <>
    <section className="card facility-review">
      <div className="section-title"><div><p className="facility-review-label">시설팀 · 오늘 할 일</p><h2>오늘 예방점검</h2><p>{state.date} · 한국 시간 · 정기점검은 자동 접수, 특별점검은 필요할 때만 추가</p></div>
        <button type="button" className="secondary" onClick={()=>{setAdding(!adding);setFormError('');}} disabled={busy||!!error||!state.workday}>{adding?'접수 양식 닫기':'특별점검 추가 +'}</button>
      </div>
      {error&&<p role="alert" className="error-msg">최신 상태를 확인하지 못했습니다. <button type="button" className="text-btn" onClick={refresh}>다시 확인</button></p>}
      {state.workday&&!state.run_confirmed&&<p role="status" className="footnote">오늘 정기 자동 접수 결과는 아직 확인되지 않았습니다.</p>}
      {!state.workday&&<p className="footnote">일요일 정기 접수는 건너뜁니다. 기존 긴급 작업 절차는 그대로 적용됩니다.</p>}
      {notice&&<p role="status" className="hub-message">{notice}</p>}
      {adding&&<form className="form-approval-confirm" onSubmit={add}>
        <EquipmentPicker equipment={equipment} value={equipmentId} onChange={setEquipment} disabled={busy}/>
        <label>특별점검 사유<textarea required maxLength={500} disabled={busy} value={reason} onChange={e=>setReason(e.target.value)} /></label>
        <label>확인할 항목과 근거<textarea required maxLength={300} disabled={busy} value={criterion} onChange={e=>setCriterion(e.target.value)} /></label>
        <p className="footnote">당일 우선 점검으로 접수합니다. 법정검사나 현장 작업허가를 대신하지 않습니다.</p>
        {formError&&<p role="alert" className="error-msg">{formError}</p>}
        <button className="primary" disabled={busy||!!error}>{busy?'접수 중…':'오늘 우선 점검으로 접수'}</button>
      </form>}
    </section>
    <DailyTeamInterviews followUp={followUp}/>
    {groups.filter(g=>g.name!=='이월 점검'||g.items.length>0).map(g=>{
      const rows=g.items.length?g.items.map(t=><div className="hub-request" key={t.id}><div><b>{t.title}</b>
        <p>{t.kind==='special'?'특별점검':t.kind+' 정기점검'} · 기한 {t.due_on}{t.requested_name?' · 접수 '+t.requested_name:''}</p>
        {t.reason&&<p>{t.reason}</p>}
      </div>{t.blocked?<span>설비·기준 변경 · 확인 필요</span>:<button type="button" className="primary" disabled={!!error} onClick={()=>onStart(t,state.date)}>점검 시작</button>}</div>):
      <p className="footnote">{search?'검색 결과가 없습니다.':'접수된 항목이 없습니다.'}</p>;
      return <section className="card facility-review" key={g.name}>
        {g.name==='이월 점검'?<DashboardDisclosure label={`이월 점검 ${g.items.length}건`}>{rows}</DashboardDisclosure>:
         <><h3>{g.name} <span className="number-pill">{g.items.length}</span></h3>{rows}</>}
      </section>;
    })}
    {state.unready.length>0&&<details className="card"><summary>기준 확인 필요 {state.unready.length}건</summary><p>판정 기준이 없는 양식은 정기점검으로 접수하지 않습니다.</p>
      {state.unready.filter(t=>matchesEquipmentSearch(t.title,search)).map(t=><p key={t.id}>{t.title}</p>)}</details>}
    {completed.length>0&&<details className="card"><summary>오늘 결과 등록 {completed.length}건</summary>
      {completed.map(t=><div className="hub-request" key={t.id}><b>{t.title}</b>{t.inspection_id&&<button type="button" className="secondary" onClick={()=>onView(t.inspection_id!)}>결과 보기</button>}</div>)}</details>}
  </>;
}
