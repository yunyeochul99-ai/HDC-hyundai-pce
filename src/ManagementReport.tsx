import DashboardDisclosure from './DashboardDisclosure';
import {WorkflowKpi} from './WorkflowTrail';
import type {FlowEvent} from './workflow';
import {Fragment,useEffect,useState} from 'react';
import {normalizePlan,workIntervalMinutes,type WorkPlan} from './maintenance';
import './management-report.css';
import {supabase} from './backend';

type CompletionEvidence={
 source_file:string;equipment_code:string|null;equipment_name:string;completed_on:string;
 actual_start:string|null;actual_end:string|null;reported_minutes:number|null;actual_cost:number|null;
 title:string;result:string;
};
function useCompletionReportEvidence(refresh:number){
 const [rows,setRows]=useState<CompletionEvidence[]|null>(null);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
  let active=true;
  async function load(){
   const {data,error}=await supabase.from('hdc_v2_completion_report_evidence')
    .select('source_file,equipment_code,equipment_name,completed_on,actual_start,actual_end,reported_minutes,actual_cost,title,result')
    .order('completed_on',{ascending:false}).order('source_file');
   if(!active)return;
   if(error){setFailed(true);return;}
   setFailed(false);
   setRows(data??[]);
  }
  void load();
  return ()=>{active=false;};
 },[refresh]);
 return {rows,failed};
}
const completionEvidenceAnchor=(file:string)=>'completion-evidence-'+encodeURIComponent(file);
function CompletionReportEvidence({rows,failed}:{rows:CompletionEvidence[]|null;failed:boolean}){
 const dateTime=(value:string)=>value.slice(0,16).replace('T',' ');
 return <section className="card" aria-label="완료보고서 보완 기록">
  <h2>완료보고서 보완 기록 {rows&&<span className="number-pill">{rows.length}건</span>}</h2>
  <p className="footnote">원본 보고서에서 확인한 작업입니다. 완료일과 정비비를 실적에 반영합니다. 동일한 운영 완료 기록이 있으면 운영 기록을 우선합니다.</p>
  {failed?<p role="alert">완료보고서 기록을 조회하지 못했습니다.</p>:rows===null?<p role="status">완료보고서 조회 중…</p>:rows.length?<>
   {rows.map(row=><details key={row.source_file} id={completionEvidenceAnchor(row.source_file)} className="dashboard-disclosure">
    <summary>{row.completed_on} · {row.equipment_name} · {row.title}</summary>
    <p>{row.result}</p>
    <dl>
     <dt>관리번호</dt><dd>{row.equipment_code??'확인 필요'}</dd>
     <dt>작업 시각(한국시간)</dt><dd>{row.actual_start&&row.actual_end?dateTime(row.actual_start)+' ~ '+dateTime(row.actual_end):'원본 미기재'}</dd>
     <dt>보고서 기재 작업시간</dt><dd>{row.reported_minutes===null?'미확인':row.reported_minutes+'분'}</dd>
     <dt>보고서 정비비</dt><dd>{row.actual_cost===null?'미기재':new Intl.NumberFormat('ko-KR').format(row.actual_cost)+'원'}</dd>
     <dt>원본 파일</dt><dd>{row.source_file}</dd>
    </dl>
   </details>)}
  </>:<p>등록된 보완 기록이 없습니다.</p>}
 </section>;
}

type ReportRecord={id:string;type:string;date:string;title:string;equipmentId:string;equipmentName:string;assignee:string;status:string;dueDate:string;items:{result:string}[];planning?:WorkPlan;note?:string;evidence?:CompletionEvidence};
type Period='주별'|'월별'|'연도별';
const now=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
const day=(s:string)=>new Date(s+'T00:00:00Z');
const iso=(d:Date)=>d.toISOString().slice(0,10);
export function reportRange(period:Period,anchor:string){
 const d=day(anchor);if(!Number.isFinite(d.getTime()))return {start:'',end:''};
 if(period==='연도별')return {start:anchor.slice(0,4)+'-01-01',end:anchor.slice(0,4)+'-12-31'};
 if(period==='월별')return {start:anchor.slice(0,7)+'-01',end:iso(new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)))};
 d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);const start=iso(d);d.setUTCDate(d.getUTCDate()+6);return {start,end:iso(d)};
}
const f=(n:number)=>n.toLocaleString('ko-KR');
const cell=(v:unknown)=>'"'+String(v??'').replace(/^[\s]*[=+@-]/,"'$&").replace(/"/g,'""')+'"';
export default function ManagementReport({workflow,activeIds,records,onRefresh,onOpenRecord}:{workflow:FlowEvent[];activeIds:Set<string>;records:ReportRecord[];onRefresh:()=>void;onOpenRecord:(id:string)=>void}){
 const [period,setPeriod]=useState<Period>('월별');const [anchor,setAnchor]=useState(now());
 const [expandedEquipment,setExpandedEquipment]=useState<string>();
 const [evidenceRefresh,setEvidenceRefresh]=useState(0);
 const {rows:evidenceRows,failed:evidenceFailed}=useCompletionReportEvidence(evidenceRefresh);
 const {start,end}=reportRange(period,anchor);const inRange=(s:string)=>!!start&&s>=start&&s<=end;
 const checks=records.filter(r=>r.type==='inspection'&&inRange(r.date));
 const works=records.filter(r=>r.type==='workorder');
 const completedOperations=works.filter(r=>r.status==='완료'&&activeIds.has(r.id));
 const minuteStamp=(value:string|null)=>value?.slice(0,16).replace(' ','T')||'';
 const completedOn=(record:ReportRecord)=>record.evidence?.completed_on??normalizePlan(record.planning).actualEndAt.slice(0,10);
 const hasOperationalMatch=(e:CompletionEvidence)=>completedOperations.some(r=>{
  const plan=normalizePlan(r.planning);
  const started=minuteStamp(e.actual_start),ended=minuteStamp(e.actual_end);
  const sameEquipment=e.equipment_code?r.equipmentId===e.equipment_code:r.equipmentName.trim()===e.equipment_name.trim();
  const sameCompletion=completedOn(r)===e.completed_on;
  const bySource=r.note?.includes(e.source_file)&&sameCompletion;
  const byInterval=sameEquipment&&!!started&&!!ended&&started===minuteStamp(plan.actualStartAt)&&ended===minuteStamp(plan.actualEndAt);
  const byTitle=sameEquipment&&sameCompletion&&r.title.trim()===e.title.trim();
  return bySource||byInterval||byTitle;
 });
 const supplemental:ReportRecord[]=(evidenceRows??[]).filter(e=>!hasOperationalMatch(e)).map(e=>({
  id:'completion-report:'+e.source_file,type:'workorder',date:e.completed_on,title:e.title,equipmentId:e.equipment_code??'',
  equipmentName:e.equipment_name,assignee:'',status:'완료',dueDate:'',items:[],evidence:e,
 }));
 const completed=[...completedOperations,...supplemental].filter(r=>inRange(completedOn(r)));
 const actualCost=(record:ReportRecord)=>record.evidence?record.evidence.actual_cost:normalizePlan(record.planning).actualCost;
 const received=works.filter(r=>inRange(r.date));
 const planned=works.filter(r=>inRange(normalizePlan(r.planning).plannedDate));
 const open=works.filter(r=>r.status!=='완료');
 const defective=checks.filter(r=>r.items.some(i=>i.result==='불량'));
 const knownCost=completed.filter(r=>actualCost(r)!==null);
 const cost=knownCost.reduce((n,r)=>n+(actualCost(r)??0),0);
 const minutes=(r:ReportRecord)=>{if(r.evidence)return r.evidence.reported_minutes;const p=normalizePlan(r.planning);return workIntervalMinutes(p.actualStartAt,p.actualEndAt)??p.actualMinutes;};
 const timed=completed.filter(r=>minutes(r)!==null);const totalMinutes=timed.reduce((n,r)=>n+(minutes(r)||0),0);
 const fallback=works.filter(r=>r.status==='완료'&&!normalizePlan(r.planning).actualEndAt).length;
 const groups=new Map<string,{checks:number;done:number;cost:number}>();
 const tick=day(start||now());while(start&&iso(tick)<=end){const key=period==='연도별'?iso(tick).slice(0,7):iso(tick);if(!groups.has(key))groups.set(key,{checks:0,done:0,cost:0});tick.setUTCDate(tick.getUTCDate()+1);}
 checks.forEach(r=>{const k=period==='연도별'?r.date.slice(0,7):r.date;const g=groups.get(k);if(g)g.checks++;});
 completed.forEach(r=>{const date=completedOn(r),k=period==='연도별'?date.slice(0,7):date;const g=groups.get(k);if(g){g.done++;g.cost+=actualCost(r)??0;}});
 const rowsByMonth=new Map<string,Array<[string,{checks:number;done:number;cost:number}]>>();
 for(const [date,totals] of groups){
  const month=date.slice(0,7);
  const rows=rowsByMonth.get(month)||[];
  rows.push([date,totals]);
  rowsByMonth.set(month,rows);
 }
 const equipmentGroups=new Map<string,{key:string;name:string;code:string;checks:number;done:number;cost:number;records:ReportRecord[]}>();
 for(const record of [...checks,...completed]){
  const code=record.equipmentId?.trim()||'';
  const name=record.equipmentName.trim()||'설비명 미등록';
  const key=code?'code:'+code:'name:'+name;
  const group=equipmentGroups.get(key)||{key,name,code,checks:0,done:0,cost:0,records:[]};
  group.records.push(record);
  if(record.type==='inspection')group.checks++;
  else{
   group.done++;
   group.cost+=actualCost(record)??0;
  }
  equipmentGroups.set(key,group);
 }
 const breakdown=[...equipmentGroups.values()].sort((a,b)=>a.name.localeCompare(b.name,'ko')||a.code.localeCompare(b.code,'ko',{numeric:true}));
 const exportCsv=()=>{const rows:unknown[][]=[['HDC HYUNDAI PCE 보전 실적 보고서'],['보고 단위',period],['기간',start,end],['집계 시각(KST)',new Date().toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})],['점검 건수',checks.length],['불량 포함 점검',defective.length],['기간 접수 작업',received.length],['기간 계획 작업',planned.length],['완료 작업',completed.length],['등록 실제 비용(원)',cost],['비용 미입력(건)',completed.length-knownCost.length],['등록 작업시간(분)',totalMinutes],['작업시간 미입력(건)',completed.length-timed.length],['전체 완료 기록 중 실제 종료일 미입력·집계 제외(건)',fallback],[],['일자/월','점검(건)','완료(건)','등록 실제 비용(원)'],...[...groups].map(([k,g])=>[k,g.checks,g.done,g.cost]),[],['완료 작업 상세'],['제목','설비','설비 코드','담당자','기록일','실제 시작','실제 종료','실제 시간(분)','실제 비용(원)','집계일 기준'],...completed.map(r=>{const p=normalizePlan(r.planning);return [r.title,r.equipmentName,r.equipmentId,r.assignee,r.date,r.evidence?.actual_start??p.actualStartAt,r.evidence?.actual_end??p.actualEndAt,minutes(r),actualCost(r),r.evidence?'완료보고서 · '+r.evidence.source_file:'실제 종료일'];}),[],['집계 기준','점검·접수는 기록일, 계획은 계획일, 완료는 운영 실제 종료일 또는 원본 완료보고서 완료일. 중복은 한 번만 집계. 현재 저장 상태 기준이며 과거 시점 상태를 복원하지 않습니다.'],['제외','삭제 보관된 기록·기기 임시 저장·과거 수선비 원장·사진 주소는 제외. 작업시간은 생산 손실시간과 다릅니다.']];const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`보전실적_${period}_${start}_${end}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 return <div className="report-content management-report"><section className="card report-controls"><h2>보전 실적 자동 보고서</h2><p>보고 기간을 선택하면 서버에서 조회한 기록으로 즉시 집계합니다.</p><div className="button-row"><label>보고 단위<select value={period} onChange={e=>{setPeriod(e.target.value as Period);setExpandedEquipment(undefined);}}>{(['주별','월별','연도별'] as Period[]).map(p=><option key={p}>{p}</option>)}</select></label><label>기준 날짜<input type="date" required value={anchor} onChange={e=>{if(e.target.value){setAnchor(e.target.value);setExpandedEquipment(undefined);}}}/></label><button className="secondary" onClick={()=>{setEvidenceRefresh(v=>v+1);onRefresh();}}>최신 서버 기록 조회</button><button className="secondary" onClick={exportCsv}>실적 보고서 CSV</button></div><p><b>{start} ~ {end}</b> · 한국시간 · 주별은 월요일~일요일(토요일 정상근무)</p></section><section className="card"><h2>{period} 보전 실적 보고</h2><p>보고 기간: {start} ~ {end} · 작성일: {now()}</p><div className="report-metrics"><div><b>{checks.length}<small>건</small></b><span>점검 / 불량 포함 {defective.length}건</span></div><div><b>{completed.length}<small>건</small></b><span>기간 완료 작업</span></div><div><b>{f(cost)}<small>원</small></b><span>등록 실제 비용</span></div><div><b>{f(totalMinutes)}<small>분</small></b><span>등록 실제 작업시간</span></div></div><h3>자동 작성 실적 요약</h3><p>이 기간 점검 {checks.length}건 중 불량 포함 점검은 {defective.length}건입니다. 접수된 보전 작업은 {received.length}건, 이 기간에 계획된 작업은 {planned.length}건이며, 완료 실적은 {completed.length}건입니다. 등록된 실제 작업비용은 {f(cost)}원, 실제 작업시간은 {f(totalMinutes)}분입니다.</p><p className="report-data-note">보완 필요: 완료 작업 중 비용 미입력 {completed.length-knownCost.length}건 · 시간 미입력 {completed.length-timed.length}건 · 전체 완료 기록 중 실제 종료일 미입력으로 집계 제외된 작업 {fallback}건. 미입력은 0원·0분 실적으로 확정하지 않습니다.</p><p>현재 미완료 작업 {open.length}건 · 현재 기한 경과 {open.filter(r=>r.dueDate&&r.dueDate<now()).length}건 (선택 기간과 별도의 현재 현황)</p><h3>설비별 실적</h3>{breakdown.length?<div className="table-wrap"><table><thead><tr><th>설비</th><th>점검</th><th>완료</th><th>등록 실제 비용(원)</th></tr></thead><tbody>{breakdown.map(group=>{
 const expanded=expandedEquipment===group.key;
 return <Fragment key={group.key}>
  <tr><td><button type="button" className="text-btn" aria-expanded={expanded} onClick={()=>setExpandedEquipment(expanded?undefined:group.key)}>{group.name} {group.code||'(코드 미등록)'}</button></td><td>{group.checks}</td><td>{group.done}</td><td>{f(group.cost)}</td></tr>
  {expanded&&<tr className="report-equipment-records"><td colSpan={4}>
   {group.records.map(record=>
    <button key={record.id} type="button" className="record-item" onClick={()=>onOpenRecord(record.id)}>
     <span><strong>{record.title}</strong><br/><small>{record.type==='inspection'?'점검 · '+record.date:'완료 · '+normalizePlan(record.planning).actualEndAt.slice(0,10)}{record.assignee?' · '+record.assignee:''}</small></span>
     <span>기록 관리 ↗</span>
    </button>)}
  </td></tr>}
 </Fragment>;
})}</tbody></table></div>:<p>이 기간에 저장된 실적이 없습니다.</p>}<div className="report-source">점검·접수는 기록일, 계획은 계획일, 완료는 운영 실제 종료일 또는 원본 완료보고서 완료일 기준입니다. 중복은 한 번만 집계합니다. 현재 저장된 상태를 집계하며 과거 시점의 승인·진행 상태를 복원하지 않습니다. 보관 삭제·기기 임시 저장·과거 원장 자료는 제외합니다. 작업시간은 생산 손실시간과 다르며 실제 생산량 손실을 추정하지 않습니다. 기록 수정 시 재조회하면 보고서에 반영됩니다.</div></section><CompletionReportEvidence rows={evidenceRows} failed={evidenceFailed}/><WorkflowKpi events={workflow} start={start} end={end} activeIds={activeIds}/><section className="card"><DashboardDisclosure label={(period==='연도별'?'월별':'일자별')+' 실적'}><div className="table-wrap"><table><thead><tr><th>기간</th><th>점검</th><th>완료</th><th>등록 실제 비용(원)</th></tr></thead>{[...rowsByMonth].map(([month,rows])=>{
 const subtotal=rows.reduce((sum,[,row])=>({
  checks:sum.checks+row.checks,done:sum.done+row.done,cost:sum.cost+row.cost,
 }),{checks:0,done:0,cost:0});
 return <tbody key={month}>
  {rows.map(([date,totals])=><tr key={date}><td>{date}</td><td>{f(totals.checks)}</td><td>{f(totals.done)}</td><td>{f(totals.cost)}</td></tr>)}
  {period!=='연도별'&&<tr className="report-month-subtotal">
   <th scope="row">{month.slice(0,4)}년 {Number(month.slice(5))}월 소계</th>
   <td>{f(subtotal.checks)}건</td><td>{f(subtotal.done)}건</td><td>{f(subtotal.cost)}원</td>
  </tr>}
 </tbody>;
})}</table></div></DashboardDisclosure></section></div>;
}
