import {HistoricalLossCard} from './PreventiveData';
import {CementFftEarlyWarning} from './CementFftComparison';
import {CostEvidence} from './CostEvidence';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {buildOperations,cementFollowUpProgress,cementImpactRelatedWork,completedProductionResponses,dateRange,intervalLabel,workStep,type Horizon,type OpsPlan,type OpsRecord} from './operations-board';
import {workIntervalMinutes} from './maintenance';
import {hasRecordedSafetyAction,loadSafetyInspections,type SafetyInspection} from './safety-inspections';
import './operations-board.css';
const num=(n:number)=>n.toLocaleString('ko-KR',{maximumFractionDigits:1});
const timeChange=(n:number)=>n>0?num(n)+'분 단축':n<0?num(-n)+'분 증가':'변화 없음';
const ranges={week:'이번 주',month:'이번 달',year:'올해',nextYear:'내년'} as const;

function ProductionDelayEstimate({titleOptions}:{titleOptions:{id:string;title:string}[]}){
 const [draft,setDraft]=useState({record:'',hours:'',rate:''});
 const hours=Number(draft.hours),rate=Number(draft.rate),total=hours*rate;
 const ready=titleOptions.some(({id})=>id===draft.record)&&draft.hours!==''&&draft.rate!==''&&hours>=0&&rate>=0&&Number.isFinite(total);
 return <details className="ob-disclosure ob-cost-tools">
  <summary>품의 대기 시 손실 추정 · 대외비</summary>
  <div className="ob-cost-form">
   <label>완료 작업<select value={draft.record} onChange={e=>setDraft({record:e.target.value,hours:'',rate:''})}>
    <option value="">작업 선택</option>{titleOptions.map(({id,title})=><option key={id} value={id}>{title}</option>)}
   </select></label>
   <div className="ob-cost-work">
    <label>영향받을 생산시간 (시간)<input type="number" min={0} step="any" value={draft.hours} onChange={e=>setDraft({...draft,hours:e.target.value})}/></label>
    <label>시간당 추정 손실 (원)<input type="number" min={0} step="any" value={draft.rate} onChange={e=>setDraft({...draft,rate:e.target.value})}/></label>
   </div>
   <p className="footnote">품의 대기 기간 중 실제 생산 예정시간만 넣습니다. 시간당 손실은 비교 가능한 대체생산 추가비 또는 생산 손실 근거로 산정하세요.</p>
   <p aria-live="polite"><strong>{ready?'가정 손실 '+num(Math.round(total))+'원':'작업을 선택하고 가정값을 입력하세요.'}</strong></p>
   <p className="footnote">보고용 임시 계산입니다. 입력값은 저장되지 않으며 검증 비용 개선 집계에 포함되지 않습니다.</p>
  </div>
 </details>;
}

export default function OperationsBoard({records,plans,today,onRecord,onPlan,onGo,costCase,isOwner,afterProductionEffects,afterActions,onIntake,onEvidenceEdit,onSafetyRecord,receiverName,onCementRepairDraft}:{
 onCementRepairDraft?:(evidence:string)=>void;
 receiverName?:(record:OpsRecord)=>string|undefined;
 onSafetyRecord:(id:string)=>void;
 records:OpsRecord[];plans:OpsPlan[];today:string;onRecord:(id:string, focusChecklist?:boolean)=>void;onPlan:(id:string)=>void;
 onGo:(tab:string)=>void;onIntake:(view:'오늘 예방점검'|'이상 접수')=>void;costCase:ReactNode;isOwner:boolean;afterProductionEffects?:ReactNode;afterActions?:ReactNode;
 onEvidenceEdit:(id:string,field:'actualCost'|'downtimeStartAt'|'downtimeEndAt'|'approvalNote')=>void;
}){
 const [safetyRows,setSafetyRows]=useState<SafetyInspection[]|null>(null);
 const [safetyError,setSafetyError]=useState(false);
 useEffect(()=>{
  let active=true;
  loadSafetyInspections().then(rows=>{if(active)setSafetyRows(rows);},()=>{if(active)setSafetyError(true);});
  return ()=>{active=false;};
 },[]);
 const [range,setRange]=useState<Horizon>('month');
 const [view,setView]=useState<'focus'|'periodic'|'statutory'|'recheck'|'emergency'>('focus');
 const [expanded,setExpanded]=useState(false);
 const [evidenceView,setEvidenceView]=useState<'missing'|'all'>('missing');
 const emergencyTab=useRef<HTMLButtonElement>(null);
 const historyPanel=useRef<HTMLDetailsElement>(null);
 const [historyPeriod,setHistoryPeriod]=useState<'selected'|'all'|'year'|'month'|'week'>('selected');
 const [historyPeriodStart,setHistoryPeriodStart]=useState('');
 const [historyQuery,setHistoryQuery]=useState('');
 const [historyEquipment,setHistoryEquipment]=useState('');
 const [historyPage,setHistoryPage]=useState(0);
 const [reportPeriod,setReportPeriod]=useState<{year:string;month:string}|null>(null);
 const reportYear=reportPeriod?.year??dateRange(today,range)[0].slice(0,4);
 const reportMonth=reportPeriod?.month??(range==='year'||range==='nextYear'?'':today.slice(5,7));
 const reportYears=[...new Set([today.slice(0,4),dateRange(today,'nextYear')[0].slice(0,4),dateRange(today,range)[0].slice(0,4),...(safetyRows??[]).map(row=>row.inspection_date.slice(0,4)),...records.flatMap(record=>[record.date,record.planning?.actualEndAt||'']).map(date=>date.slice(0,4)).filter(year=>/^20[0-9]{2}$/.test(year))])].sort().reverse();
 const selectedPeriod=reportPeriod?dateRange(reportYear+'-'+(reportMonth||'01')+'-01',reportMonth?'month':'year'):undefined;
 const board=buildOperations(records,plans,today,reportPeriod?(reportMonth?'month':'year'):range,selectedPeriod);
 const safetyFindings=(safetyRows??[])
  .flatMap(row=>row.items.filter(item=>item.result==='불량'&&item.excludedResult===undefined)
   .map(item=>({key:row.id+':'+item.id,id:row.id,date:row.inspection_date,area:row.area||'구역 미기재',name:item.name,actionRecorded:hasRecordedSafetyAction(item.action)})));
 const pendingSafetyFindings=safetyFindings.filter(item=>!item.actionRecorded);
 const periodSafetyFindings=safetyFindings.filter(item=>item.date>=board.start&&item.date<=board.end);
 const recordedSafetyCount=periodSafetyFindings.filter(item=>item.actionRecorded).length;
 const emergency=board.emergencyRepairs;
 const now=Date.now();
 const stopped=records.filter(record=>{
  const start=record.planning?.downtimeStartAt;
  return record.type==='workorder'&&!!start&&Date.parse(start+'+09:00')<=now&&!record.planning?.downtimeEndAt;
 });
 const stoppedIds=new Set(stopped.map(record=>record.id));
 const impactReported=board.focus.map(({record})=>record)
  .filter(record=>record.planning?.productionImpact&&!stoppedIds.has(record.id));
 const allResponses=completedProductionResponses(records,'0001-01-01',today,today);
 const responses=allResponses.filter(({date})=>date>=board.start&&date<=board.end);
 const historyBuckets=new Map<string,string>();
 if(historyPeriod!=='selected'&&historyPeriod!=='all'){
  for(const {date} of allResponses){
   const [start,end]=dateRange(date,historyPeriod);
   historyBuckets.set(start,end);
  }
 }
 const selectedHistoryStart=historyBuckets.has(historyPeriodStart)?historyPeriodStart:historyBuckets.keys().next().value;
 const selectedHistoryEnd=selectedHistoryStart?historyBuckets.get(selectedHistoryStart):undefined;
 const historyEquipmentOptions=[...new Set(allResponses.map(({record})=>record.equipmentName).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ko'));
 const historyTerms=historyQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
 const historyRows=(historyPeriod==='selected'?responses:allResponses).filter(({record,date})=>{
  const searchable=[record.title,record.equipmentName,record.equipmentId,record.assignee,date].join(' ').toLowerCase();
  return (historyPeriod==='all'||historyPeriod==='selected'||(!!selectedHistoryStart&&!!selectedHistoryEnd&&date>=selectedHistoryStart&&date<=selectedHistoryEnd))
   &&(!historyEquipment||record.equipmentName===historyEquipment)
   &&historyTerms.every(term=>searchable.includes(term));
 });
 const historyWithDowntime=historyRows.map(row=>{
  const plan=row.record.planning;
  const downtime=plan?.downtimeNone?0:workIntervalMinutes(plan?.downtimeStartAt||'',plan?.downtimeEndAt||'');
  return {...row,downtime};
 });
 const recordedHistory=historyWithDowntime.filter(row=>row.downtime!==null);
 const downtimeSubtotal=recordedHistory.reduce((sum,row)=>sum+(row.downtime??0),0);
 const unknownDowntimeCount=historyWithDowntime.length-recordedHistory.length;
 const subtotalLabel=historyPeriod==='week'?'주간 소계':historyPeriod==='month'?'월간 소계':historyPeriod==='year'?'연간 소계':historyPeriod==='all'?'전체 합계':'선택 기간 소계';
 const historyPageSize=10;
 const lastHistoryPage=Math.max(0,Math.ceil(historyRows.length/historyPageSize)-1);
 const currentHistoryPage=Math.min(historyPage,lastHistoryPage);
 const firstHistoryIndex=currentHistoryPage*historyPageSize;
 function openHistory(period:'selected'|'all'){
  setHistoryPeriod(period);setHistoryPeriodStart('');setHistoryQuery('');setHistoryEquipment('');setHistoryPage(0);
  const panel=historyPanel.current;
  if(panel){panel.open=true;panel.querySelector('summary')?.focus({preventScroll:true});panel.scrollIntoView({block:'start'});}
 }
 const recovery=board.recheck.filter(record=>{
  const day=record.planning?.actualEndAt?.slice(0,10)||'';
  return day>=board.start&&day<=board.end;
 });
 const legal=board.periodic.filter(plan=>plan.source==='법정 검사');
 const preventive=board.periodic.filter(plan=>plan.source==='예방정비');
 const changes=board.cm.filter(x=>x.metric.saved!==0);
 const positive=changes.filter(x=>x.metric.saved>0).length;
 const waitChanges=board.cm.filter(x=>x.waiting&&x.waiting.saved!==0);
 const largestWait=board.waiting[0];
 const completed=records.filter(r=>r.type==='workorder'&&r.status==='완료').filter(r=>{
  const date=r.planning?.actualEndAt?.slice(0,10)||r.date;
  return date>=board.start&&date<=board.end&&date<=today;
 });
 const completedEvidence=completed.map(record=>{
  const plan=record.planning;
  const missingCost=plan?.actualCost==null;
  const missingDowntime=!plan?.downtimeNone&&workIntervalMinutes(plan?.downtimeStartAt||'',plan?.downtimeEndAt||'')===null;
  const field=missingCost?'actualCost':plan?.downtimeStartAt?'downtimeEndAt':'downtimeStartAt';
  return {record,missingCost,missingDowntime,field} as const;
 });
 const lackingEvidence=completedEvidence.filter(row=>row.missingCost||row.missingDowntime);
 const visibleEvidence=evidenceView==='all'?completedEvidence:lackingEvidence;
 const task=(r:OpsRecord,more:ReactNode)=><button type="button" className="ob-line" key={r.id} onClick={()=>onRecord(r.id)}>
  <span><strong>{r.title}</strong><small>{r.equipmentName||'설비 미등록'} · {r.assignee||'담당 미지정'} · {r.dueDate||'기한 미지정'}</small></span>
  <span>{more}<small>근거 기록 열기 ↗</small></span>
 </button>;
 const limit=3;
 const list=<T,>(values:T[])=>expanded?values:values.slice(0,limit);
 const cementPair=cementImpactRelatedWork(records);
 const cementFollowUp=cementPair?.[1];
 const followUpProgress=cementFollowUp?cementFollowUpProgress(cementFollowUp.items):null;
 const pairIds=new Set(cementPair?.map(record=>record.id));
 const cementImpact=cementPair&&impactReported.some(record=>pairIds.has(record.id))?cementPair:null;
 const otherImpact=cementImpact?impactReported.filter(record=>!pairIds.has(record.id)):impactReported;
 const impactIssues=otherImpact.length+(cementImpact?1:0);
 const impactWork=otherImpact.length+(cementImpact?.length??0);
 const transferWarning=board.earlyWarnings.find(({record})=>record.id===cementPair?.[0].id);
 const relatedFftWarning=transferWarning?board.earlyWarnings.find(({record})=>record.id===cementPair?.[1].id):undefined;
 const fftTrend=<CementFftEarlyWarning isOwner={isOwner} onMeasurements={()=>onGo('fft')} onDraft={onCementRepairDraft}/>;
 const impactTask=(record:OpsRecord)=>task(record,<><b>진행 상태 · {record.status}</b>
  {record.status!=='완료'&&<strong className="priority-pulse" style={{display:'block',padding:'6px 8px',margin:'6px 0 4px'}}>
   다음에 할 일 · {workStep(record)==='승인된 작업의 현장 확인'?'현장에서 승인된 작업의 진행 가능 여부 확인':workStep(record)}
  </strong>}</>);
 const earlyWarnings=board.earlyWarnings.filter(warning=>warning!==relatedFftWarning);
 const earlyWarningCount=earlyWarnings.length+board.unlinked.length;
 const visibleUnlinked=expanded?board.unlinked:board.unlinked.slice(0,Math.max(0,limit-earlyWarnings.length));
 const selectView=(next:typeof view)=>{setView(next);setExpanded(false);};
 return <div className="operations-board">
  <section className="card ob-executive" aria-label="대표 보고 요약">
   <div className="ob-head"><div><h2>생산 차질 대응 및 개선 효과</h2>
    <div className="ob-history-shortcuts" role="group" aria-label="생산 차질 대응 및 개선 효과 조회 기간">
     <label>연도 <select value={reportYear} onChange={e=>{setReportPeriod({year:e.target.value,month:reportMonth});setHistoryPage(0);}}>
      {reportYears.map(year=><option key={year} value={year}>{year}년</option>)}
     </select></label>
     <label>월 <select value={reportMonth} onChange={e=>{setReportPeriod({year:reportYear,month:e.target.value});setHistoryPage(0);}}>
      <option value="">전체</option>
      {Array.from({length:12},(_,i)=>String(i+1).padStart(2,'0')).map(month=><option key={month} value={month}>{Number(month)}월</option>)}
     </select></label>
    </div>
    <p className="ob-period" aria-live="polite">{board.start} ~ {board.end}</p></div>
   </div>
   <div className="ob-executive-grid">
   <section className="ob-priority-section ob-priority-production" aria-labelledby="ob-production-now">
   <h3 id="ob-production-now">생산 차질과 대응</h3>
   {stopped.length?stopped.map(record=>task(record,<><b>설비 정지 · 재가동 기록 없음</b><small>정지 {record.planning?.downtimeStartAt?.replace('T',' ')}</small><small>다음 확인 · 재가동 여부와 실제 시각</small></>))
    :<p className="ob-empty">재가동 미기록 0건</p>}
   {cementFollowUp&&followUpProgress&&['접수','배정','진행','보류'].includes(cementFollowUp.status)&&
    <button type="button" className="ob-urgent-record" onClick={()=>onRecord(cementFollowUp.id,true)}>
     <b>시멘트 엘리베이터 · 다음 할 일</b>
     <small>{followUpProgress.steps.map(step=>step.label).join(' → ')}</small>
     <small aria-live="polite"><b>{followUpProgress.steps.length}개 중 {followUpProgress.confirmed}개 확인</b>
      {followUpProgress.defects>0&&` · 불량 ${followUpProgress.defects}건`}
     </small>
     <small><b>{followUpProgress.next?`다음 · ${followUpProgress.next.label}`:
      followUpProgress.defects?'다음 · 불량 항목 조치 확인':'후속 점검 3개 확인 완료'}</b></small>
     <small><b>후속 점검표 열기 ↗</b></small>
    </button>}
   {impactIssues>0&&<details className="ob-disclosure ob-impact-alert" open={!cementImpact||undefined}>
    <summary>{cementImpact?`생산 영향 ${impactIssues}건 · 관련 작업 ${impactWork}건`:`생산 영향 등록 ${impactIssues}건 · 현장 상태 확인`}</summary>
    {cementImpact&&<section className="ob-cement-related">
     <h4>시멘트 엘리베이터 · 이상음·반복 충격음</h4>
     {cementImpact.map(impactTask)}
     {fftTrend}
    </section>}
    {otherImpact.map(impactTask)}
   </details>}
   {!cementImpact&&impactReported.some(record=>record.equipmentId==='USR-CEMENT-ELEVATOR')&&fftTrend}
   {cementImpact&&<a className="text-btn" href="?fft=peak#fft">14:48:03.750 · 최대 6.85 g 구간 보기 ↗</a>}
   <div className="ob-history-shortcuts">
    <button type="button" className={'secondary ob-completed-responses'+(responses.length?' has-responses':'')} onClick={()=>openHistory('selected')}>
     <span>완료된 생산 차질 대응</span>{' '}
     <strong>{responses.length}건</strong>
    </button>
    <button type="button" className="text-btn" onClick={()=>openHistory('all')}>이력 전체 보기 ↗</button>
   </div>
   <div className="ob-cards">
    <article className="ob-metric risk"><small>미완료 긴급 수리 · 선택 기간</small><strong>{emergency.length}건</strong>
     {emergency.slice(0,2).map(record=><button key={record.id} type="button" className="ob-urgent-record" onClick={()=>onRecord(record.id)}>
      <b>{record.title} ↗</b><small>현재 대응 · {record.status} · {record.assignee||'담당 미지정'}{record.dueDate?' · 기한 '+record.dueDate:''}</small><small>다음 확인 · {workStep(record)}</small>
     </button>)}
     {emergency.length>2&&<button type="button" className="text-btn" onClick={()=>{
      setView('emergency');setExpanded(true);emergencyTab.current?.focus();
     }}>긴급 수리 {emergency.length}건 모두 보기 ↗</button>}
     <a href="#loss-case" onClick={e=>{e.preventDefault();const target=document.getElementById('loss-case') as HTMLDetailsElement|null;if(target){target.open=true;target.querySelector('summary')?.focus({preventScroll:true});target.scrollIntoView({block:'nearest'});}}}>정지 시 손실 추정 ↗</a>
    </article>
   </div>
   </section>
   <section className="ob-priority-section ob-priority-recovery" aria-labelledby="ob-recovery-check">
   <h3 id="ob-recovery-check">조치 결과와 생산 복구</h3>
   {recovery.length?recovery.map(record=>{
    const plan=record.planning;
    const missing=[
     !plan?.safetyChecked&&'안전 확인',!plan?.functionChecked&&'기능 시험',
     !plan?.qualityChecked&&'품질 확인',!plan?.productionHandedOver&&'생산 인계',
    ].filter(Boolean);
    return task(record,<small>{missing.length?`${missing.join(' · ')} 미기록`:'동일 부품 반복 이력 확인'}</small>);
   }):<p className="ob-empty">선택 기간에 후속 확인이 필요한 완료 작업이 없습니다.</p>}
   <div className="ob-cards">
    <article className="ob-metric"><small>완료 작업 근거 보완</small>
     <div className="ob-evidence-counts" role="group" aria-label="완료 작업 조회 범위">
      <button type="button" aria-pressed={evidenceView==='missing'} onClick={()=>setEvidenceView('missing')}>보완 필요 {lackingEvidence.length}건</button>
      <button type="button" aria-pressed={evidenceView==='all'} onClick={()=>setEvidenceView('all')}>전체 완료 {completed.length}건</button>
     </div>
     {!visibleEvidence.length&&<p>{evidenceView==='all'?'이 기간에 완료 기록이 없습니다.':'보완이 필요한 작업이 없습니다.'}</p>}
     {visibleEvidence.map(({record,missingCost,missingDowntime,field})=>{
      const missing=[missingCost&&'실제 비용',missingDowntime&&'설비 정지·재가동 시각'].filter(Boolean).join(' · ');
      return <button key={record.id} type="button" className="ob-urgent-record" onClick={()=>missing&&isOwner?onEvidenceEdit(record.id,field):onRecord(record.id)}>
       <b>{record.title}</b><small>{missing?`${missing} 미기록`:record.planning?.downtimeNone?'비용 기록 있음 · 설비 정지 없음':'비용·정지시간 기록 있음'}</small>
       <small>접수자 · {receiverName?.(record)||'접수 이력 미확인'}</small>
       <small>{missingDowntime&&!isOwner?'정지·재가동 기록 열기 ↗':missing&&isOwner?'근거 입력 ↗':'기록 보기 ↗'}</small>
      </button>;
     })}
    </article>
   </div>
   </section>
   <section className="ob-priority-section ob-priority-effects" aria-labelledby="ob-verified-effects">
   <h3 id="ob-verified-effects">개선 효과와 근거</h3>
   <div className="ob-cards">
    <CostEvidence records={records} start={board.start} end={board.end} today={today} isOwner={isOwner} onRecord={onRecord}/>
    {changes.length>0&&<article className="ob-metric realized"><small>작업시간 개선 추이</small><strong>{positive>0?positive+'건 단축':changes.length+'건 증가'}</strong>{positive>0&&changes.length>positive&&<p>{changes.length-positive}건은 증가</p>}</article>}
    {waitChanges.length>0&&<article className="ob-metric realized"><small>대기시간 전후 비교</small><strong>{waitChanges.length}건 비교</strong><p>{waitChanges.slice(0,2).map(x=>timeChange(x.waiting!.saved)).join(' · ')}{waitChanges.length>2?' 외':''}</p></article>}
   </div>
   <details className="ob-disclosure"><summary>작업·대기시간 근거</summary>
    {largestWait&&task(largestWait.record,<strong>대기 {num(largestWait.metric.minutes)}분 · {workStep(largestWait.record)}</strong>)}
    {!changes.length&&!waitChanges.length&&<p>이 기간에 표시할 전후 실측 변화가 없습니다.</p>}
    <p>같은 작업의 개선 전후 실측값을 비교합니다. 대기시간을 전체 작업시간에 더하지 않습니다. 병목 검토 대상는 대기시간이 기록된 미완료 건만 비교합니다.</p>
    {changes.length>0&&<div className="ob-evidence"><h3>작업시간</h3>{changes.slice(0,3).map(x=>task(x.record,<b>{num(x.metric.before)} → {num(x.metric.after)}분 · {timeChange(x.metric.saved)}</b>))}</div>}
    {waitChanges.length>0&&<div className="ob-evidence"><h3>대기시간</h3>{waitChanges.slice(0,3).map(x=>task(x.record,<b>{num(x.waiting!.before)} → {num(x.waiting!.after)}분 · {timeChange(x.waiting!.saved)}</b>))}</div>}
    <button className="text-btn" type="button" onClick={()=>onGo('cm')}>개량보전 전후 비교 ↗</button>
   </details>
   </section>
   <section className="ob-priority-section ob-priority-safety" aria-label="안전점검 후속 조치">
    <h3>안전점검 · 후속 조치</h3>
    {safetyError?<p role="status">안전점검 기록을 불러오지 못했습니다.</p>:safetyRows===null?<p role="status">안전점검 기록 확인 중…</p>:<>
     <details className="ob-disclosure" open>
      <summary>선택 기간의 불량 발견 {periodSafetyFindings.length}건 · 조치 기록 {recordedSafetyCount}건</summary>
      {periodSafetyFindings.length?<ul>{periodSafetyFindings.map(item=><li key={item.key}>
       <button type="button" className="text-btn" onClick={()=>onSafetyRecord(item.id)}>{item.date} · {item.area} · {item.name} · {item.actionRecorded?'조치 기록 있음':'조치 확인 필요'} ↗</button>
      </li>)}</ul>:<p>선택 기간에 불량으로 기록된 안전점검 항목이 없습니다.</p>}
     </details>
     <details className="ob-disclosure" open>
      <summary>조치 확인 필요 · 전체 기간 <strong>{pendingSafetyFindings.length}건</strong></summary>
      {pendingSafetyFindings.length?<ul>{pendingSafetyFindings.map(item=><li key={item.key}>
       <button type="button" className="text-btn" onClick={()=>onSafetyRecord(item.id)}>{item.date} · {item.area} · {item.name} ↗</button>
      </li>)}</ul>:<p>조치 확인이 필요한 안전점검 항목이 없습니다.</p>}
     </details>
    </>}
   </section>
   </div>
   <details className="ob-disclosure ob-production-history" ref={historyPanel}>
    <summary>생산 차질 대응 이력</summary>
    <div className="pm-controls ob-history-filters">
     <label>조회 단위<select value={historyPeriod} onChange={e=>{setHistoryPeriod(e.target.value as typeof historyPeriod);setHistoryPeriodStart('');setHistoryPage(0);}}>
      <option value="selected">선택 기간 ({board.start} ~ {board.end})</option>
      <option value="all">전체 기간</option>
      <option value="year">연도별</option>
      <option value="month">월별</option>
      <option value="week">주별</option>
     </select></label>
     {historyPeriod!=='selected'&&historyPeriod!=='all'&&<label>{historyPeriod==='year'?'연도':historyPeriod==='month'?'월':'주간'} 선택
      <select value={selectedHistoryStart??''} disabled={!historyBuckets.size} onChange={e=>{setHistoryPeriodStart(e.target.value);setHistoryPage(0);}}>
       {!historyBuckets.size&&<option value="">기록 없음</option>}
       {[...historyBuckets].map(([start,end])=><option key={start} value={start}>{historyPeriod==='year'?start.slice(0,4)+'년':historyPeriod==='month'?start.slice(0,4)+'년 '+Number(start.slice(5,7))+'월':start+' ~ '+end}</option>)}
      </select>
     </label>}
     <label>설비<select value={historyEquipment} onChange={e=>{setHistoryEquipment(e.target.value);setHistoryPage(0);}}>
      <option value="">전체 설비</option>{historyEquipmentOptions.map(name=><option key={name}>{name}</option>)}
     </select></label>
     <label>이력 검색<input type="search" placeholder="작업명·설비코드·담당자" value={historyQuery} onChange={e=>{setHistoryQuery(e.target.value);setHistoryPage(0);}}/></label>
    </div>
    <p role="status">검색 결과 {historyRows.length}건{historyRows.length>0&&` · ${firstHistoryIndex+1}~${Math.min(firstHistoryIndex+historyPageSize,historyRows.length)}건 표시`}</p>
    <div className="ob-evidence" aria-label="설비 정지시간 소계" aria-live="polite">
     <b>설비 정지시간 · {subtotalLabel}</b>{' '}
     {recordedHistory.length?<strong className="ob-history-downtime">{num(downtimeSubtotal)}분</strong>:<span>확인된 정지시간 없음</span>}
     <p className="footnote">확인 {recordedHistory.length}건 · 미확인 {unknownDowntimeCount}건{unknownDowntimeCount>0?' (합계에서 제외)':''}</p>
    </div>
    {!historyRows.length&&<p>조회 조건에 맞는 완료 작업이 없습니다.</p>}
    {historyWithDowntime.slice(firstHistoryIndex,firstHistoryIndex+historyPageSize).map(({record,date,hasActualDate,downtime})=>{
     const plan=record.planning;
     return <div key={record.id} className="ob-history-item">
      {task(record,<><b>{hasActualDate?'완료':'등록일 기준'} · {date}</b>{downtime!==null&&downtime>0?<small className="ob-history-downtime">기록된 설비 정지 <strong>{num(downtime)}분</strong></small>:downtime===0?<small className="ob-history-downtime no-stop">설비 정지 없음 <strong>0분</strong></small>:<small className="ob-history-downtime unknown">실제 설비 정지시간 미확인</small>}<small>{plan?.approvalNote?.trim()?'검토·승인 근거 있음':'검토·승인 근거 미기입'}</small></>)}
      {isOwner&&<button type="button" className="text-btn" onClick={()=>onEvidenceEdit(record.id,'approvalNote')}>구두 보고·조치 근거 기록 ↗</button>}
     </div>;
    })}
    {lastHistoryPage>0&&<div className="button-row ob-history-pagination">
     <button type="button" className="secondary" disabled={currentHistoryPage===0} onClick={()=>setHistoryPage(currentHistoryPage-1)}>이전</button>
     <span>{currentHistoryPage+1} / {lastHistoryPage+1} 페이지</span>
     <button type="button" className="secondary" disabled={currentHistoryPage===lastHistoryPage} onClick={()=>setHistoryPage(currentHistoryPage+1)}>다음</button>
    </div>}
    {isOwner&&historyRows.length>0&&<ProductionDelayEstimate titleOptions={historyRows.map(({record})=>({id:record.id,title:record.title}))}/>}
   </details>
   <details className="ob-disclosure ob-loss" id="loss-case"><summary>과거 대응 사례 · B/P 믹서 수리 중 외부 레미콘 사용</summary>
    <dl className="ob-case-steps">
     <div><dt>발생 상황</dt><dd>B/P 믹서 수리 기간에 자체 생산 차질이 발생했습니다.</dd></div>
     <div><dt>실제 대응</dt><dd>외부 레미콘으로 생산을 이어갔습니다.</dd></div>
     <div><dt>다음 예방조치</dt><dd>분배기 베어링·호퍼 마모 점검과 예비품 확보를 검토하고, 다음 정비에서 대체 물량과 추가 비용을 확인합니다.</dd></div>
    </dl>
    <HistoricalLossCard/>{costCase}</details>
  </section>
  {afterProductionEffects}
  <section className="card ob-daily" aria-label="오늘 설비보전 업무">
   <h2>오늘 할 일</h2>
   <div className="button-row">
    <button type="button" className="primary" onClick={()=>onIntake('이상 접수')}>고장·이상 접수</button>
    <button type="button" className="secondary" onClick={()=>onIntake('오늘 예방점검')}>오늘 예방점검</button>
    <button type="button" className="secondary" onClick={()=>onGo('completion')}>수리 완료 기록</button>
   </div>
  </section>
  <section className="card ob-action" aria-label="생산 차질 대응 현황">
   <div className="ob-head"><div><h2>생산 차질 대응 현황</h2></div>
    <div className="filter-tabs" role="group" aria-label="조회 기간">{(Object.keys(ranges) as Horizon[]).map(r=><button key={r} type="button" aria-pressed={!reportPeriod&&r===range} className={!reportPeriod&&r===range?'selected':''} onClick={()=>{setReportPeriod(null);setRange(r);setExpanded(false);if(r==='nextYear')setView('statutory');}}>{ranges[r]}</button>)}</div>
    <button className="secondary" onClick={()=>onGo('orders')}>작업계획·승인 보기</button></div>
   <div className="filter-tabs" role="group" aria-label="점검 구분">
    <button className="ob-focus-tab" aria-pressed={view==='focus'} onClick={()=>selectView('focus')}>생산 차질 조기경보 <span>{earlyWarningCount}건</span></button>
    <button ref={emergencyTab} className={'ob-emergency-tab '+(view==='emergency'?'selected':'')} aria-pressed={view==='emergency'} onClick={()=>selectView('emergency')}>긴급 수리 · 생산 병목 <span>{emergency.length}건</span></button>
    <button className={view==='periodic'?'selected':''} aria-pressed={view==='periodic'} onClick={()=>selectView('periodic')}>정기점검 <span>{preventive.length}건</span></button>
    <button className={view==='statutory'?'selected':''} aria-pressed={view==='statutory'} onClick={()=>selectView('statutory')}>법정검사 <span>{legal.length}건</span></button>
    <button className={view==='recheck'?'selected':''} aria-pressed={view==='recheck'} onClick={()=>selectView('recheck')}>정비 후 확인 <span>{board.recheck.length}건</span></button>
   </div>
   {view==='emergency'&&<>
    {list(emergency).map(r=>task(r,<>{r.status} · {workStep(r)}<small>병목 상황 · {r.note.split(/\r?\n/).map(line=>line.match(/병목\s*상황\s*[:：]\s*(.+)/)?.[1]).find(Boolean)||'상세 기록 확인'}</small></>))}
    {!emergency.length&&<p className="ob-empty">선택 기간에 접수된 미완료 긴급 수리가 없습니다.</p>}
    <button className="text-btn" onClick={()=>onGo('issues')}>병목 상황 기록·수리 접수 ↗</button>
   </>}
   {view==='focus'&&<>
    {list(earlyWarnings).map(warning=>{
     const {record,reasons}=warning;
     const related=warning===transferWarning?relatedFftWarning:undefined;
     if(!related)return task(record,<>{workStep(record)}
      <small>예상 생산 영향 · {record.planning?.productionImpact?'영향 기록 있음':'현장 확인 필요'}</small>
      <small>{reasons.join(' · ')}</small></>);
     const mergedReasons=[...new Set([...reasons,...related.reasons])];
     const assignees=[...new Set([record.assignee,related.record.assignee].filter(Boolean))].join(' · ');
     return <article className="ob-history-item" key={record.id}>
      {task({...record,title:'시멘트 엘리베이터 · 이상음·반복 충격음 통합 점검',assignee:assignees},<>{workStep(record)}
       <small>예상 생산 영향 · {record.planning?.productionImpact||related.record.planning?.productionImpact?'영향 기록 있음':'현장 확인 필요'}</small>
       <small>{mergedReasons.join(' · ')}</small></>)}
      <button type="button" className="text-btn" onClick={()=>onRecord(related.record.id)}>반복 충격음 FFT 점검 기록 열기 ↗</button>
     </article>;
    })}
    {visibleUnlinked.length>0&&<><h3>불량 점검 · 후속 조치 연결 확인</h3>{visibleUnlinked.map(r=>task(r,'조치 작업 연결 확인'))}</>}
    {!earlyWarningCount&&<p className="ob-empty">등록된 생산 차질 조기경보가 없습니다.</p>}
    <button className="text-btn" onClick={()=>onGo('issues')}>주요 이슈 확인·접수 연결 ↗</button></>}
   {(view==='periodic'||view==='statutory')&&<><p className="ob-period">{reportPeriod?board.start+' ~ '+board.end:ranges[range]} 일정{reportPeriod||range!=='nextYear'?' 및 이전 미해소 기한':''}</p>
    {[view==='statutory'?'법정 검사':'예방정비'].map(source=>{const rows=view==='statutory'?legal:preventive;return <section key={source}><h3>{source} · {rows.length}건</h3>
    {list(rows).map(p=><button type="button" key={p.id} className="ob-line" onClick={()=>onPlan(p.id)}><span><strong>{p.label}</strong><small>{p.equipment}{source==='예방정비'?' · '+intervalLabel(p.interval,p.unit):' · 등록 검사일'}</small></span><span><b>{p.due<today?'기한 경과 · ':''}{p.due}</b><small>{p.activeIds.length?'기존 작업 연결':'예정 · 미접수'}{p.baseline?' · 기준 '+p.baseline:''}</small></span></button>)}
    {!rows.length&&<p className="ob-empty">표시 기간에 근거가 갖춰진 일정이 없습니다.</p>}</section>;})}
    {!!board.missing.length&&<details><summary>기준 보완 필요 {board.missing.length}건 · 일정 미산정</summary>{board.missing.map(p=><button className="ob-line" type="button" key={p.id} onClick={()=>onPlan(p.id)}><strong>{p.label}</strong><small>{p.issues.join(' · ')||'확정 날짜 미등록'}</small></button>)}</details>}
    {view==='periodic'&&!!board.dueOrders.length&&<details><summary>기간 내 등록된 작업 {board.dueOrders.length}건 · 위 일정과 별도</summary>{list(board.dueOrders).map(r=>task(r,workStep(r)))}</details>}
    <button className="text-btn" onClick={()=>onGo('statutory')}>법정 검사 관리대장 ↗</button></>}
   {view==='recheck'&&<>
    {list(board.recheck).map(r=>task(r,<>{r.planning!.actualEndAt.slice(0,10)} 완료<small>{!r.planning!.safetyChecked||!r.planning!.functionChecked||!r.planning!.qualityChecked||!r.planning!.productionHandedOver?'복구 확인 근거 보완':'동일 부품 반복 이력 확인'}</small></>))}
    {!board.recheck.length&&<p className="ob-empty">현재 완료 자료에서 재확인 후보가 확인되지 않았습니다.</p>}
    <p className="ob-period">기간 내 종료 확인 {board.inPeriod.length}건 · 종료일 미확인(전체) {board.undated.length}건</p><button className="text-btn" onClick={()=>onGo('completion')}>완료·복구 확인 기록 ↗</button></>}
   {(view==='focus'?(earlyWarningCount>limit):view==='statutory'?legal.length>limit:view==='periodic'?(preventive.length>limit||board.dueOrders.length>limit):view==='emergency'?emergency.length>limit:board.recheck.length>limit)&&<button type="button" className="secondary" onClick={()=>setExpanded(!expanded)}>{expanded?'접기':'전체 보기'}</button>}
   <details className="ob-disclosure"><summary>점검 분류 기준</summary><p>생산 차질 조기경보에는 상태기반 점검, 체크리스트 불량, 동일 설비·부품의 최근 90일 내 확인 고장이 2건 이상인 후속 작업을 표시합니다. 접수된 긴급 고장수리는 긴급 수리 · 생산 병목에서 확인합니다.</p><p>정기점검은 법정 검사일과 예방정비 주기를 구분합니다. 정비 후 확인은 복구 근거가 빠졌거나 확인 고장이 반복된 완료 기록만 보여줍니다.</p></details>
  </section>
  <details className="card ob-flow ob-disclosure"><summary>설비보전 업무 순서</summary><ol>
   {([['issues','발견·이슈','관찰 사실과 임시조치'],['inspection','시설팀 접수·점검','설비·실측·판정 근거'],['orders','작업계획·공장장 승인','일정·비용·정지 영향'],['completion','실행·복구 확인','안전·기능·품질·인계'],['pdm','재점검·표준 반영','재발과 동일 조건 확인'],['report','성과 보고','검증된 결과와 근거']] as const).map(([tab,title,desc])=><li key={tab}><button type="button" className="secondary" onClick={()=>onGo(tab)}><strong>{title}</strong><small>{desc}</small></button></li>)}
  </ol></details>
  {afterActions}
 </div>;
}
