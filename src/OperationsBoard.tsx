import {CostEvidence} from './CostEvidence';
import {useState,type ReactNode} from 'react';
import {buildOperations,intervalLabel,workStep,type Horizon,type OpsPlan,type OpsRecord} from './operations-board';
import './operations-board.css';
const num=(n:number)=>n.toLocaleString('ko-KR',{maximumFractionDigits:1});
const timeChange=(n:number)=>n>0?num(n)+'분 단축':n<0?num(-n)+'분 증가':'변화 없음';
const ranges={week:'이번 주',month:'이번 달',year:'올해'} as const;

export default function OperationsBoard({records,plans,today,onRecord,onPlan,onGo,costCase,isOwner}:{
 records:OpsRecord[];plans:OpsPlan[];today:string;onRecord:(id:string)=>void;onPlan:(id:string)=>void;
 onGo:(tab:string)=>void;costCase:ReactNode;isOwner:boolean;
}){
 const [range,setRange]=useState<Horizon>('month');
 const [view,setView]=useState<'focus'|'periodic'|'recheck'>('focus');
 const [expanded,setExpanded]=useState(false);
 const board=buildOperations(records,plans,today,range);
 const changes=board.cm.filter(x=>x.metric.saved!==0);
 const positive=board.cm.filter(x=>x.metric.saved>0);
 const waitChanges=board.cm.filter(x=>x.waiting&&x.waiting.saved!==0);
 const largestWait=board.waiting[0];
 const task=(r:OpsRecord,more:ReactNode)=><button type="button" className="ob-line" key={r.id} onClick={()=>onRecord(r.id)}>
  <span><strong>{r.title}</strong><small>{r.equipmentName||'설비 미등록'} · {r.assignee||'담당 미지정'} · {r.dueDate||'기한 미지정'}</small></span>
  <span>{more}<small>근거 기록 열기 ↗</small></span>
 </button>;
 const list=<T,>(values:T[])=>expanded?values:values.slice(0,6);
 const selectView=(next:typeof view)=>{setView(next);setExpanded(false);};
 return <div className="operations-board">
  <section className="card ob-executive" aria-label="회장 보고 요약">
   <div className="ob-head"><div><span className="ob-kicker">경영 보고 · 설비보전이 회사에 주는 효과</span>
    <h2>성과와 손실 위험을 한눈에</h2><p>근거가 있는 실적과 예상 손실은 합산하지 않습니다. 수치를 누르면 근거 기록으로 이동합니다.</p></div>
    <div className="filter-tabs" role="group" aria-label="조회 기간">{(Object.keys(ranges) as Horizon[]).map(r=><button key={r} type="button" aria-pressed={r===range} className={r===range?'selected':''} onClick={()=>setRange(r)}>{ranges[r]}</button>)}</div>
   </div>
   <p className="ob-period">{board.start} ~ {board.end} · 한국 시간</p>
   <div className="ob-cards">
    <CostEvidence records={records} start={board.start} end={board.end} today={today} isOwner={isOwner} onRecord={onRecord}/>
    <article className="ob-metric realized"><small>실측 작업시간 단축</small><strong>{positive.length?positive.length+'건 확인':'확인된 단축 없음'}</strong><p>실제 종료일과 동일 작업의 전후 실측 근거가 있는 완료 건만 집계합니다.</p><button className="text-btn" onClick={()=>onGo('cm')}>개량보전 전후 비교 ↗</button></article>
    <article className="ob-metric realized"><small>실측 대기시간 변화</small><strong>{waitChanges.length?waitChanges.length+'건 확인':'비교 자료 없음'}</strong><p>같은 작업의 대기시간만 비교합니다. 전체 작업시간에 다시 더하지 않습니다.</p><button className="text-btn" onClick={()=>onGo('cm')}>대기 원인·측정 근거 ↗</button></article>
    <article className="ob-metric risk"><small>생산 차질 · 예상 손실</small><strong>실적과 별도</strong><p>대체 생산 단가와 물량으로 예상 추가 비용을 검토합니다. 예방으로 아낀 금액으로 잡지 않습니다.</p><a href="#loss-case" onClick={e=>{e.preventDefault();const target=document.querySelector<HTMLDetailsElement>('#loss-case');if(target){target.open=true;target.scrollIntoView({block:'start'});}}}>손실 시나리오 ↗</a></article>
   </div>
   {changes.length>0&&<div className="ob-evidence"><h3>실측 근거: 작업시간</h3>{changes.slice(0,3).map(x=>task(x.record,<b>{num(x.metric.before)} → {num(x.metric.after)}분 · {timeChange(x.metric.saved)}</b>))}</div>}
   {waitChanges.length>0&&<div className="ob-evidence"><h3>실측 근거: 대기시간</h3>{waitChanges.slice(0,3).map(x=>task(x.record,<b>{num(x.waiting!.before)} → {num(x.waiting!.after)}분 · {timeChange(x.waiting!.saved)}</b>))}</div>}
   <div className="ob-bottleneck"><h3>지금 줄여야 할 병목</h3>{largestWait?<>
    <p>미완료 작업에서 대기시간이 실측된 후보 중 가장 긴 사례입니다. 공장 전체 병목이 확정됐다는 뜻은 아닙니다.</p>
    {task(largestWait.record,<strong>기준 대기 {num(largestWait.metric.minutes)}분 · {workStep(largestWait.record)}</strong>)}
   </>:<p>대기 원인·실측 시간을 갖춘 미완료 건이 없습니다. 추정 순위를 만들지 않습니다.</p>}
   <button className="secondary" onClick={()=>onGo('cm')}>병목 근거 등록·확인</button></div>
   <details className="ob-loss" id="loss-case" open><summary>생산 중단 시 예상 추가 비용 · 비교 사례 보기</summary>{costCase}</details>
  </section>
  <section className="card ob-action" aria-label="예방점검과 정비 후 확인">
   <div className="ob-head"><div><span className="ob-kicker">시설팀 실행 보드</span><h2>무엇을 언제, 왜 확인할지</h2><p>완료·보관 작업을 진행 중으로 집계하지 않습니다. 후보는 작업 지시나 운전 판단이 아닙니다.</p></div>
    <button className="secondary" onClick={()=>onGo('orders')}>작업계획·승인 보기</button></div>
   <div className="filter-tabs" role="group" aria-label="점검 구분">
    <button className={view==='focus'?'selected':''} aria-pressed={view==='focus'} onClick={()=>selectView('focus')}>특별 집중점검 후보 <span>{board.focus.length+board.unlinked.length}건</span></button>
    <button className={view==='periodic'?'selected':''} aria-pressed={view==='periodic'} onClick={()=>selectView('periodic')}>정기 점검·정비 <span>{board.periodic.length}건</span></button>
    <button className={view==='recheck'?'selected':''} aria-pressed={view==='recheck'} onClick={()=>selectView('recheck')}>정비 후 확인 <span>{board.recheck.length}건</span></button>
   </div>
   {view==='focus'&&<><p>긴급 등록, 불량 기록, 기한 경과를 먼저 표시합니다. 상태 확인 작업·생산/품질 영향·동일 설비·부품명으로 기록된 확인 고장 90일 내 2건 이상은 추가 검토 근거입니다. 자유 입력 이슈의 문구만으로 자동 지정하지 않습니다.</p>
    {list(board.focus).map(x=>task(x.record,<>{workStep(x.record)}<small>{x.reasons.join(' · ')}</small></>))}
    {board.unlinked.length>0&&<><h3>조치 연결 미확인 불량 점검</h3><p>저장된 연결이 확인되지 않았습니다. 실제 미조치 여부는 현장에서 확인하세요.</p>{list(board.unlinked).map(r=>task(r,'조치 작업 연결 확인'))}</>}
    {!board.focus.length&&!board.unlinked.length&&<p className="ob-empty">현재 기록에서 특별점검 후보가 확인되지 않았습니다. 설비 정상 판정은 아닙니다.</p>}
    <button className="text-btn" onClick={()=>onGo('issues')}>주요 이슈 확인·접수 연결 ↗</button></>}
   {view==='periodic'&&<><p>{ranges[range]} 기한과 이전 미해소 가능 기한을 조회합니다. 조회 기간과 승인된 반복 주기는 서로 다릅니다. 기존 작업이 연결돼 있으면 중복 발행하지 않습니다.</p>
    {(['법정 검사','예방정비'] as const).map(source=>{const rows=board.periodic.filter(p=>p.source===source);return <section key={source}><h3>{source} · {rows.length}건</h3>
    {list(rows).map(p=><button type="button" key={p.id} className="ob-line" onClick={()=>onPlan(p.id)}><span><strong>{p.label}</strong><small>{p.equipment}{source==='예방정비'?' · '+intervalLabel(p.interval,p.unit):' · 등록 검사일'}</small></span><span><b>{p.due<today?'기한 경과 · ':''}{p.due}</b><small>{p.activeIds.length?'기존 작업 연결':'예정 · 미접수'}{p.baseline?' · 기준 '+p.baseline:''}</small></span></button>)}
    {!rows.length&&<p className="ob-empty">표시 기간에 근거가 갖춰진 일정이 없습니다.</p>}</section>;})}
    {!!board.missing.length&&<details><summary>기준 보완 필요 {board.missing.length}건 · 일정 미산정</summary>{board.missing.map(p=><button className="ob-line" type="button" key={p.id} onClick={()=>onPlan(p.id)}><strong>{p.label}</strong><small>{p.issues.join(' · ')||'확정 날짜 미등록'}</small></button>)}</details>}
    {!!board.dueOrders.length&&<details><summary>기간 내 등록된 작업 {board.dueOrders.length}건 · 위 일정과 별도</summary>{list(board.dueOrders).map(r=>task(r,workStep(r)))}</details>}
    <button className="text-btn" onClick={()=>onGo('statutory')}>법정 검사 관리대장 ↗</button></>}
   {view==='recheck'&&<><p>완료 후 복구 확인 항목이 비어 있거나 같은 설비·부품의 확인 고장이 반복된 기록을 검토 후보로 표시합니다. 완료 상태를 되돌리거나 확인이 필요한 주기를 자동 지정하지 않습니다.</p>
    {list(board.recheck).map(r=>task(r,<>{r.planning!.actualEndAt.slice(0,10)} 완료<small>{!r.planning!.safetyChecked||!r.planning!.functionChecked||!r.planning!.qualityChecked||!r.planning!.productionHandedOver?'복구 확인 근거 보완':'동일 부품 반복 이력 확인'}</small></>))}
    {!board.recheck.length&&<p className="ob-empty">현재 완료 자료에서 재확인 후보가 확인되지 않았습니다.</p>}
    <p>기간 내 실제 종료일 확인 {board.inPeriod.length}건 · 종료 근거 미확인 {board.undated.length}건(전체, 실적 제외)</p><button className="text-btn" onClick={()=>onGo('completion')}>완료·복구 확인 기록 ↗</button></>}
   {(view==='focus'?(board.focus.length>6||board.unlinked.length>6):view==='periodic'?(board.periodic.filter(p=>p.source==='법정 검사').length>6||board.periodic.filter(p=>p.source==='예방정비').length>6||board.dueOrders.length>6):board.recheck.length>6)&&<button type="button" className="secondary" onClick={()=>setExpanded(!expanded)}>{expanded?'접기':'전체 보기'}</button>}
  </section>
  <section className="card ob-flow" aria-label="설비보전 업무 흐름"><h2>업무는 이렇게 이어집니다</h2><ol>
   {([['issues','발견·이슈','관찰 사실과 임시조치'],['inspection','시설팀 접수·점검','설비·실측·판정 근거'],['orders','작업계획·공장장 승인','일정·비용·정지 영향'],['completion','실행·복구 확인','안전·기능·품질·인계'],['pdm','재점검·표준 반영','재발과 동일 조건 확인'],['report','성과 보고','검증된 결과와 근거']] as const).map(([tab,title,desc])=><li key={tab}><button type="button" className="secondary" onClick={()=>onGo(tab)}><strong>{title}</strong><small>{desc}</small></button></li>)}
  </ol></section>
 </div>;
}
