import {CostEvidence} from './CostEvidence';
import {useState,type ReactNode} from 'react';
import {buildOperations,dateRange,intervalLabel,workStep,type Horizon,type OpsPlan,type OpsRecord} from './operations-board';
import './operations-board.css';
const num=(n:number)=>n.toLocaleString('ko-KR',{maximumFractionDigits:1});
const timeChange=(n:number)=>n>0?num(n)+'분 단축':n<0?num(-n)+'분 증가':'변화 없음';
const ranges={week:'이번 주',month:'이번 달',year:'올해',nextYear:'내년'} as const;

export default function OperationsBoard({records,plans,today,onRecord,onPlan,onGo,costCase,isOwner,afterActions}:{
 records:OpsRecord[];plans:OpsPlan[];today:string;onRecord:(id:string)=>void;onPlan:(id:string)=>void;
 onGo:(tab:string)=>void;costCase:ReactNode;isOwner:boolean;afterActions?:ReactNode;
}){
 const [range,setRange]=useState<Horizon>('month');
 const [view,setView]=useState<'focus'|'periodic'|'statutory'|'recheck'|'emergency'>('focus');
 const [expanded,setExpanded]=useState(false);
 const board=buildOperations(records,plans,today,range);
 const [from,to]=dateRange(today,range);
 const emergency=records.filter(r=>r.type==='workorder'&&r.status!=='완료'&&
  (r.planning?.category==='긴급사후보전'||(r.priority==='긴급'&&r.planning?.category==='고장수리'))&&
  r.date>=from&&r.date<=to).sort((a,b)=>b.date.localeCompare(a.date));
 const legal=board.periodic.filter(plan=>plan.source==='법정 검사');
 const preventive=board.periodic.filter(plan=>plan.source==='예방정비');
 const changes=board.cm.filter(x=>x.metric.saved!==0);
 const positive=changes.filter(x=>x.metric.saved>0).length;
 const waitChanges=board.cm.filter(x=>x.waiting&&x.waiting.saved!==0);
 const largestWait=board.waiting[0];
 const task=(r:OpsRecord,more:ReactNode)=><button type="button" className="ob-line" key={r.id} onClick={()=>onRecord(r.id)}>
  <span><strong>{r.title}</strong><small>{r.equipmentName||'설비 미등록'} · {r.assignee||'담당 미지정'} · {r.dueDate||'기한 미지정'}</small></span>
  <span>{more}<small>근거 기록 열기 ↗</small></span>
 </button>;
 const limit=3;
 const list=<T,>(values:T[])=>expanded?values:values.slice(0,limit);
 const visibleUnlinked=expanded?board.unlinked:board.unlinked.slice(0,Math.max(0,limit-board.focus.length));
 const selectView=(next:typeof view)=>{setView(next);setExpanded(false);};
 return <div className="operations-board">
  <section className="card ob-action" aria-label="예방점검과 정비 후 확인">
   <div className="ob-head"><div><h2>설비보전 중점 점검</h2></div>
    <div className="filter-tabs" role="group" aria-label="조회 기간">{(Object.keys(ranges) as Horizon[]).map(r=><button key={r} type="button" aria-pressed={r===range} className={r===range?'selected':''} onClick={()=>{setRange(r);setExpanded(false);if(r==='nextYear')setView('statutory');}}>{ranges[r]}</button>)}</div>
    <button className="secondary" onClick={()=>onGo('orders')}>작업계획·승인 보기</button></div>
   <div className="filter-tabs" role="group" aria-label="점검 구분">
    <button className="ob-focus-tab" aria-pressed={view==='focus'} onClick={()=>selectView('focus')}>특별점검 <span>{board.focus.length+board.unlinked.length}건</span></button>
    <button className={'ob-emergency-tab '+(view==='emergency'?'selected':'')} aria-pressed={view==='emergency'} onClick={()=>selectView('emergency')}>긴급 수리 · 병목 상황 <span>{emergency.length}건</span></button>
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
    {list(board.focus).map(x=>task(x.record,<>{workStep(x.record)}<small>{x.reasons.join(' · ')}</small></>))}
    {visibleUnlinked.length>0&&<><h3>조치 연결 미확인</h3>{visibleUnlinked.map(r=>task(r,'조치 작업 연결 확인'))}</>}
    {!board.focus.length&&!board.unlinked.length&&<p className="ob-empty">특별점검 후보가 없습니다. 설비 정상 판정은 아닙니다.</p>}
    <button className="text-btn" onClick={()=>onGo('issues')}>주요 이슈 확인·접수 연결 ↗</button></>}
   {(view==='periodic'||view==='statutory')&&<><p className="ob-period">{ranges[range]} 일정{range!=='nextYear'?' 및 이전 미해소 기한':''}</p>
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
   {(view==='focus'?(board.focus.length+board.unlinked.length>limit):view==='statutory'?legal.length>limit:view==='periodic'?(preventive.length>limit||board.dueOrders.length>limit):view==='emergency'?emergency.length>limit:board.recheck.length>limit)&&<button type="button" className="secondary" onClick={()=>setExpanded(!expanded)}>{expanded?'접기':'전체 보기'}</button>}
   <details className="ob-disclosure"><summary>점검 분류 기준</summary><p>특별점검은 긴급·불량·기한 경과를 먼저 표시하고 설비 상태, 생산·품질 영향, 같은 설비와 부품의 90일 내 확인 고장 2건 이상도 검토합니다. 이슈 문구만으로 지정하지 않으며 작업 지시나 운전 판단을 대신하지 않습니다.</p><p>정기점검은 법정 검사일과 예방정비 주기를 구분합니다. 정비 후 확인은 복구 근거가 빠졌거나 확인 고장이 반복된 완료 기록만 보여줍니다.</p></details>
  </section>
  <details className="card ob-flow ob-disclosure"><summary>설비보전 업무 순서</summary><ol>
   {([['issues','발견·이슈','관찰 사실과 임시조치'],['inspection','시설팀 접수·점검','설비·실측·판정 근거'],['orders','작업계획·공장장 승인','일정·비용·정지 영향'],['completion','실행·복구 확인','안전·기능·품질·인계'],['pdm','재점검·표준 반영','재발과 동일 조건 확인'],['report','성과 보고','검증된 결과와 근거']] as const).map(([tab,title,desc])=><li key={tab}><button type="button" className="secondary" onClick={()=>onGo(tab)}><strong>{title}</strong><small>{desc}</small></button></li>)}
  </ol></details>
  {afterActions}
  <section className="card ob-executive" aria-label="회장 보고 요약">
   <div className="ob-head"><div><h2>경영성과 및 운영 리스크</h2>
    <p className="ob-period">{board.start} ~ {board.end}</p></div>
   </div>
   <div className="ob-cards">
    <CostEvidence records={records} start={board.start} end={board.end} today={today} isOwner={isOwner} onRecord={onRecord}/>
    {changes.length>0&&<article className="ob-metric realized"><small>작업시간 개선 추이</small><strong>{positive>0?positive+'건 단축':changes.length+'건 증가'}</strong>{positive>0&&changes.length>positive&&<p>{changes.length-positive}건은 증가</p>}</article>}
    {waitChanges.length>0&&<article className="ob-metric realized"><small>대기시간 전후 비교</small><strong>{waitChanges.length}건 비교</strong><p>{waitChanges.slice(0,2).map(x=>timeChange(x.waiting!.saved)).join(' · ')}{waitChanges.length>2?' 외':''}</p></article>}
    <article className="ob-metric risk"><small>생산 차질에 따른 손실 전망</small><strong>일별 손실 추정</strong><p>대체 생산 물량과 단가 차이로 일별 추가 비용을 산정합니다.</p><a href="#loss-case" onClick={e=>{e.preventDefault();const target=document.getElementById('loss-case') as HTMLDetailsElement|null;if(target){target.open=true;target.querySelector('summary')?.focus({preventScroll:true});target.scrollIntoView({block:'nearest'});}}}>손실 산정 근거 보기 ↗</a></article>
   </div>
   <div className="ob-bottleneck"><h3>병목 검토 대상</h3>{largestWait?
    task(largestWait.record,<strong>대기 {num(largestWait.metric.minutes)}분 · {workStep(largestWait.record)}</strong>)
    :<p>대기시간이 기록된 미완료 작업이 없습니다.</p>}
   </div>
   <details className="ob-disclosure"><summary>작업·대기시간 근거</summary>
    {!changes.length&&!waitChanges.length&&<p>이 기간에 표시할 전후 실측 변화가 없습니다.</p>}
    <p>같은 작업의 개선 전후 실측값을 비교합니다. 대기시간을 전체 작업시간에 더하지 않습니다. 병목 검토 대상는 대기시간이 기록된 미완료 건만 비교합니다.</p>
    {changes.length>0&&<div className="ob-evidence"><h3>작업시간</h3>{changes.slice(0,3).map(x=>task(x.record,<b>{num(x.metric.before)} → {num(x.metric.after)}분 · {timeChange(x.metric.saved)}</b>))}</div>}
    {waitChanges.length>0&&<div className="ob-evidence"><h3>대기시간</h3>{waitChanges.slice(0,3).map(x=>task(x.record,<b>{num(x.waiting!.before)} → {num(x.waiting!.after)}분 · {timeChange(x.waiting!.saved)}</b>))}</div>}
    <button className="text-btn" type="button" onClick={()=>onGo('cm')}>개량보전 전후 비교 ↗</button>
   </details>
   <details className="ob-disclosure ob-loss" id="loss-case"><summary>생산 중단 시 예상 손실 · 기존 비교 자료</summary>{costCase}</details>
  </section>
 </div>;
}
