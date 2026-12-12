import {buildOperations,productionImpactGroups,workStep,type OpsPlan,type OpsRecord} from './operations-board';
import {methodLabels,workRecordMethod} from './intake-method';
import DashboardDisclosure from './DashboardDisclosure';
import {WorkflowKpi} from './WorkflowTrail';
import type {FlowEvent} from './workflow';
import {Fragment,useEffect,useState} from 'react';
import {normalizePlan,workIntervalMinutes,type WorkPlan} from './maintenance';
import './management-report.css';
import {supabase,validatedPhoto} from './backend';
import {hasRecordedSafetyAction,loadSafetyInspections,type SafetyInspection} from './safety-inspections';
import {useExternalServiceSchedules} from './ExternalServiceSchedules';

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
function openCompletionEvidence(file:string){
 const details=document.getElementById(completionEvidenceAnchor(file));
 if(!(details instanceof HTMLDetailsElement))return;
 details.open=true;
 details.querySelector('summary')?.focus({preventScroll:true});
 details.scrollIntoView({block:'start'});
}
const completionPhotoFollowupLabel='사진 보완 필요';
const completionPhotoFollowupPrefix=completionPhotoFollowupLabel+' · ';
const completionOriginals=supabase.storage.from('hdc-v2-completion-reports');
const completionStagePhotos=supabase.storage.from('hdc-v2-completion-stage-photos');
const completionMimeTypes:Record<string,string>={pdf:'application/pdf',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
async function completionKey(name:string){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(name.normalize('NFC')));
 return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
}
async function completionOriginalKey(name:string){
 return (await completionKey(name))+'.'+name.split('.').at(-1)?.toLowerCase();
}
function completionPhotoStages(lines:string[]){
 const line=lines.find(line=>line.startsWith(completionPhotoFollowupPrefix));
 return [...new Set(line?.slice(completionPhotoFollowupPrefix.length).split(',').map(stage=>stage.trim()).filter(Boolean))];
}
function saveCompletionFile(data:Blob,name:string){
 const url=URL.createObjectURL(data);
 const link=document.createElement('a');
 link.href=url;
 link.download=name;
 link.click();
 window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function CompletionReportEvidence({rows,failed,isOwner}:{rows:CompletionEvidence[]|null;failed:boolean;isOwner:boolean}){
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 const [originals,setOriginals]=useState<Set<string>|null>(null);
 const [originalsFailed,setOriginalsFailed]=useState(false);
 const [stagePhotos,setStagePhotos]=useState<Record<string,string[]>|null>(null);
 const [stagePhotosFailed,setStagePhotosFailed]=useState(false);
 const [uploadingStage,setUploadingStage]=useState('');
 useEffect(()=>{
  if(!rows)return;
  let active=true;
  setStagePhotos(null);
  setStagePhotosFailed(false);
  async function loadStagePhotos(){
   const reports=(rows??[]).filter(row=>completionPhotoStages(row.result.split(/\r?\n/)).length);
   const entries=await Promise.all(reports.map(async row=>{
    const folder=await completionKey(row.source_file);
    const {data,error}=await completionStagePhotos.list(folder,{limit:100});
    if(error)throw error;
    const stages=completionPhotoStages(row.result.split(/\r?\n/));
    const uploaded=await Promise.all(stages.map(async stage=>{
     const key=await completionKey(stage);
     return data.some(file=>file.id&&file.name===key)?stage:null;
    }));
    return [row.source_file,uploaded.filter(stage=>stage!==null)] as const;
   }));
   if(active)setStagePhotos(Object.fromEntries(entries));
  }
  void loadStagePhotos().catch(()=>{if(active)setStagePhotosFailed(true);});
  return ()=>{active=false;};
 },[rows]);
 useEffect(()=>{
  if(!rows?.length)return;
  let active=true;
  async function loadOriginals(){
   try{
    const entries=await Promise.all((rows??[]).map(async row=>{
     const key=await completionOriginalKey(row.source_file);
     const {data,error}=await completionOriginals.list('',{search:key,limit:1});
     if(error)throw error;
     return data.some(file=>file.name===key)?row.source_file:null;
    }));
    if(active){
     setOriginals(new Set(entries.filter(name=>name!==null)));
     setOriginalsFailed(false);
    }
   }catch{
    if(active)setOriginalsFailed(true);
   }
  }
  void loadOriginals();
  return ()=>{active=false;};
 },[rows]);
 async function downloadOriginal(name:string){
  setMessage('');
  try{
   const {data,error}=await completionOriginals.download(await completionOriginalKey(name));
   if(error)throw error;
   saveCompletionFile(data,name);
  }catch{
   setMessage(name+' · 원본이 등록되었는지와 다운로드 권한을 확인해 주세요.');
  }
 }
 async function attachStagePhoto(name:string,stage:string,file:File){
  setUploadingStage(stage);
  setMessage('');
  try{
   const contentType=await validatedPhoto(file);
   const folder=await completionKey(name);
   const key=await completionKey(stage);
   const {error}=await completionStagePhotos.upload(folder+'/'+key,file,{contentType,upsert:false});
   if(error){
    // Another session may have registered this stage, or a successful response may have been lost.
    const {data}=await completionStagePhotos.list(folder,{search:key,limit:1});
    if(!data?.some(file=>file.id&&file.name===key))throw error;
   }
   setStagePhotos(previous=>({...previous,[name]:[...new Set([...(previous?.[name]??[]),stage])]}));
   setMessage(stage+' · 서버 사진 등록 확인');
  }catch(error){
   const reason=error&&typeof error==='object'&&'message' in error?String(error.message):'서버 등록 요청 실패';
   setMessage(stage+' · '+reason);
  }finally{
   setUploadingStage('');
  }
 }
 async function downloadStagePhoto(name:string,stage:string){
  try{
   const {data,error}=await completionStagePhotos.download((await completionKey(name))+'/'+(await completionKey(stage)));
   if(error)throw error;
   const extension=data.type==='image/png'?'png':data.type==='image/webp'?'webp':'jpg';
   saveCompletionFile(data,stage+'.'+extension);
  }catch{
   setMessage(stage+' · 등록 사진을 다운로드하지 못했습니다.');
  }
 }
 async function uploadOriginals(files:File[]){
  setBusy(true);
  const results:string[]=[];
  for(const file of files){
   const row=rows?.find(row=>row.source_file.normalize('NFC')===file.name.normalize('NFC'));
   const mime=completionMimeTypes[file.name.split('.').at(-1)?.toLowerCase()??''];
   if(!row||!mime||file.size>20*1024*1024){
    results.push(file.name+' · 등록된 보고서 파일명 및 PDF·XLSX 20MB 이하 여부 확인');
    continue;
   }
   try{
    const {error}=await completionOriginals.upload(await completionOriginalKey(row.source_file),file,{contentType:mime,upsert:false});
    if(error)throw error;
    setOriginals(previous=>new Set([...(previous??[]),row.source_file]));
    results.push(file.name+' · 원본 등록 완료');
   }catch(error){
    const reason=error instanceof Error?error.message:'서버 등록 요청 실패';
    results.push(file.name+' · '+reason);
   }
  }
  setMessage(results.join('\n'));
  setBusy(false);
 }
 const dateTime=(value:string)=>value.slice(0,16).replace('T',' ');
 return <section className="card" aria-label="완료보고서 보완 기록">
  <h2>완료보고서 보완 기록 {rows&&<span className="number-pill">{rows.length}건</span>}</h2>
  <p className="footnote">원본 보고서에서 확인한 작업입니다. 완료일과 정비비를 실적에 반영합니다. 동일한 운영 완료 기록이 있으면 운영 기록을 우선합니다.</p>
  {!!rows?.length&&<p role="status">{originalsFailed?'서버 원본 상태 조회 실패':
   originals===null?'서버 원본 등록 상태 확인 중…':`서버 원본 등록 ${originals.size}/${rows.length}건`}</p>}
  {isOwner&&!!rows?.length&&<label>완료보고서 원본 등록
   <input type="file" accept=".pdf,.xlsx" multiple disabled={busy} onChange={event=>{
    const files=Array.from(event.currentTarget.files??[]);
    event.currentTarget.value='';
    if(files.length)void uploadOriginals(files);
   }}/>
  </label>}
  {busy&&<p role="status">완료보고서 원본 등록 중…</p>}
  {message&&<p role="status" className="pre-line">{message}</p>}
  {failed?<p role="alert">완료보고서 기록을 조회하지 못했습니다.</p>:rows===null?<p role="status">완료보고서 조회 중…</p>:rows.length?<>
   {rows.map(row=>{
    const resultLines=row.result.split(/\r?\n/);
    const stages=completionPhotoStages(resultLines);
    const uploaded=stagePhotos?.[row.source_file]??[];
    const pending=stages.filter(stage=>!uploaded.includes(stage));
    const result=stages.length
     ?resultLines.filter(line=>!line.startsWith(completionPhotoFollowupPrefix)).join('\n').trim()
     :row.result;
    return <details key={row.source_file} id={completionEvidenceAnchor(row.source_file)} className="dashboard-disclosure">
    <summary>
     {row.completed_on} · {row.equipment_name} · {row.title}
     {!!pending.length&&<span className="completion-photo-followup">
      <strong>{completionPhotoFollowupLabel}</strong> · {pending.join(', ')}
     </span>}
    </summary>
    {result&&<p>{result}</p>}
    <dl>
     <dt>관리번호</dt><dd>{row.equipment_code??'확인 필요'}</dd>
     <dt>작업 시각(한국시간)</dt><dd>{row.actual_start&&row.actual_end?dateTime(row.actual_start)+' ~ '+dateTime(row.actual_end):'원본 미기재'}</dd>
     <dt>보고서 기재 작업시간</dt><dd>{row.reported_minutes===null?'미확인':row.reported_minutes+'분'}</dd>
     <dt>보고서 정비비</dt><dd>{row.actual_cost===null?'미기재':new Intl.NumberFormat('ko-KR').format(row.actual_cost)+'원'}</dd>
     <dt>원본 파일</dt><dd>{originals?.has(row.source_file)||originalsFailed?
      <button type="button" className="text-btn" onClick={()=>void downloadOriginal(row.source_file)}>{row.source_file}</button>:
      <>{row.source_file} · {originals===null?'등록 상태 확인 중':'서버 미등록'}</>}</dd>
    </dl>
    {!!stages.length&&<section aria-label="작업 단계별 보완 사진">
     <h3>작업 단계별 보완 사진</h3>
     {stagePhotosFailed?<p role="alert">사진 등록 상태를 확인하지 못했습니다. 최신 서버 기록을 다시 조회해 주세요.</p>:
      stagePhotos===null?<p role="status">사진 등록 상태 확인 중…</p>:
      <ul>{stages.map(stage=><li key={stage}>
       {uploaded.includes(stage)?<><span>{stage} · 등록 완료 </span>
        <button type="button" className="text-btn" onClick={()=>void downloadStagePhoto(row.source_file,stage)}>사진 다운로드</button></>:
        isOwner?<label>{stage} 사진 첨부
         <input type="file" accept="image/jpeg,image/png,image/webp" disabled={!!uploadingStage}
          onChange={event=>{
           const file=event.currentTarget.files?.[0];
           event.currentTarget.value='';
           if(file)void attachStagePhoto(row.source_file,stage,file);
          }}/>
        </label>:<span>{stage} · 사진 보완 필요</span>}
      </li>)}</ul>}
     {uploadingStage&&<p role="status">{uploadingStage} · 사진 저장 중…</p>}
    </section>}
   </details>;
   })}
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
function completionRows(works:ReportRecord[],activeIds:Set<string>,evidenceRows:CompletionEvidence[]|null,inRange:(date:string)=>boolean){
 const completedOperations=works.filter(r=>r.status==='완료'&&activeIds.has(r.id));
 const minuteStamp=(value:string|null)=>value?.slice(0,16).replace(' ','T')||'';
 const hasOperationalMatch=(e:CompletionEvidence)=>completedOperations.some(r=>{
  const plan=normalizePlan(r.planning);
  const started=minuteStamp(e.actual_start),ended=minuteStamp(e.actual_end);
  const sameEquipment=e.equipment_code?r.equipmentId===e.equipment_code:r.equipmentName.trim()===e.equipment_name.trim();
  const sameCompletion=completionDate(r)===e.completed_on;
  const bySource=r.note?.includes(e.source_file)&&sameCompletion;
  const byInterval=sameEquipment&&!!started&&!!ended&&started===minuteStamp(plan.actualStartAt)&&ended===minuteStamp(plan.actualEndAt);
  const byTitle=sameEquipment&&sameCompletion&&r.title.trim()===e.title.trim();
  return bySource||byInterval||byTitle;
 });
 const supplemental:ReportRecord[]=(evidenceRows??[]).filter(e=>!hasOperationalMatch(e)).map(e=>({
  id:'completion-report:'+e.source_file,type:'workorder',date:e.completed_on,title:e.title,equipmentId:e.equipment_code??'',
  equipmentName:e.equipment_name,assignee:'',status:'완료',dueDate:'',items:[],evidence:e,
 }));
 return [...completedOperations,...supplemental].filter(r=>inRange(completionDate(r)))
  .sort((a,b)=>completionDate(b).localeCompare(completionDate(a)));
}
const actualCost=(record:ReportRecord)=>record.evidence?record.evidence.actual_cost:normalizePlan(record.planning).actualCost;
const completionDate=(record:ReportRecord)=>record.evidence?.completed_on??normalizePlan(record.planning).actualEndAt.slice(0,10);


type SummaryNavigation={
 onReport?:()=>void;
 onSafety:(id?:string)=>void;
 onFFT:()=>void;
 onTBM:()=>void;
 onRecord:(id:string)=>void;
};

const externalServiceNoticeDays=30;
const externalServiceCountdown=(left:number|null)=>left===null?'':left===0?'D-Day':left>0?`D-${left}`:`D+${-left}`;

function ExecutiveSummary({title,start,end,completed,evidenceRows,evidenceFailed,records,navigation,printLayout=false,refresh=0,productionIssues=[]}:{
 title:string;start:string;end:string;completed:ReportRecord[];evidenceRows:CompletionEvidence[]|null;
 evidenceFailed:boolean;records:ReportRecord[];navigation:SummaryNavigation;printLayout?:boolean;refresh?:number;productionIssues?:OpsRecord[][];
}){
 const today=now();
 const [safety,setSafety]=useState<SafetyInspection[]|null>(null);
 const [safetyFailed,setSafetyFailed]=useState(false);
 useEffect(()=>{
  let active=true;
  loadSafetyInspections().then(rows=>{if(active){setSafety(rows);setSafetyFailed(false);}},()=>{if(active)setSafetyFailed(true);});
  return ()=>{active=false;};
 },[refresh]);
 const service=useExternalServiceSchedules(today);
 const findings=(safety??[]).flatMap(row=>row.items
  .filter(item=>item.result==='불량'&&item.excludedResult===undefined)
  .map(item=>({id:row.id,key:row.id+':'+item.id,date:row.inspection_date,area:row.area,name:item.name,recorded:hasRecordedSafetyAction(item.action)})));
 const pending=findings.filter(item=>!item.recorded).sort((a,b)=>b.date.localeCompare(a.date));
 const selected=findings.filter(item=>item.date>=start&&item.date<=end);
 const visiblePending=printLayout?pending.slice(0,4):pending;
 const safetyCount=safetyFailed?'조회 실패':safety===null?'조회 중':f(pending.length)+'건';
 const costCount=completed.filter(row=>actualCost(row)!==null).length;
 const cost=completed.reduce((sum,row)=>sum+(actualCost(row)??0),0);
 const supplemental=completed.filter(row=>row.evidence).length;
 const evidenceNote=evidenceFailed?'완료보고서 조회 실패 · 운영 기록 기준':evidenceRows===null?'완료보고서 조회 중 · 운영 기록 기준':'운영 '+f(completed.length-supplemental)+'건 · 완료보고서 보완 '+f(supplemental)+'건';
 const cement=records.filter(row=>row.type==='workorder'&&row.status!=='완료'&&row.equipmentId==='USR-CEMENT-ELEVATOR'&&
  row.note?.split(/\r?\n/).some(line=>line==='[PDM:cement-elevator-fft]'||line==='[PDM:cement-transfer-priority]'))
  .sort((a,b)=>b.date.localeCompare(a.date))[0];
 const cementIssue=productionIssues.findIndex(issue=>issue.some(row=>row.equipmentId==='USR-CEMENT-ELEVATOR'));
 const dueServices=service.items.filter(item=>item.left!==null&&item.left<=externalServiceNoticeDays);
 const [nextService,...otherServices]=dueServices;
 const serviceTitle=service.loadError?'외부 정비점검 · 일정 조회 실패':service.rows===null?'외부 정비점검 · 일정 조회 중':
  nextService?nextService.label+' · 외부점검 '+nextService.date+((nextService.left??0)<0?' 기한 경과':' 예정')+' · '+externalServiceCountdown(nextService.left):`외부 정비점검 · ${externalServiceNoticeDays}일 이내 도래 및 경과 없음`;
 const priorities=[
  {id:'safety',attention:pending.length>0,title:'안전 · 조치 확인 필요 '+safetyCount,
   evidence:safetyFailed||safety===null?null:<><p>선택 기간 불량 {selected.length}건 · 조치 기록 {selected.filter(item=>item.recorded).length}건</p>
    {visiblePending.length>0&&<ul>{visiblePending.map(item=><li key={item.key}>{item.date} · {item.area||'구역 미기재'} · {item.name}
     <button type="button" className="text-btn executive-nav" onClick={()=>navigation.onSafety(item.id)}>기록 열기 ↗</button></li>)}</ul>}
    {visiblePending.length<pending.length&&<p>외 {pending.length-visiblePending.length}건은 안전점검의 전체 기간 목록 참조</p>}</>,
   action:'현장 임시조치, 담당자와 완료 예정일 확인',label:'안전점검 열기',open:()=>navigation.onSafety()},
  ...(productionIssues.length?[{id:'production',attention:true,title:'생산 영향 · 대응 확인 필요 '+f(productionIssues.length)+'건',
   evidence:<ul className="executive-production-list">{productionIssues.map((issue,index)=><li key={issue[0].id}>
    {issue.map(row=><div key={row.id}>
     <strong>{row.equipmentName} · {row.title}</strong>
     <p>담당자 {row.assignee||'미지정'} · 진행상태 {row.status}</p>
     <p>다음 조치 · {workStep(row)}</p>
     <button type="button" className="text-btn executive-nav" onClick={()=>navigation.onRecord(row.id)}
      aria-label={row.title+' 기록 열기'}>기록 열기 ↗</button>
    </div>)}
    {index===cementIssue&&cement&&<div>
     <p><strong>동일 조건 재측정 필요</strong> · 같은 위치와 운전 조건에서 영상·FFT 동시 기록</p>
     <button type="button" className="text-btn executive-nav" onClick={navigation.onFFT}>FFT 기록 열기 ↗</button>
    </div>}
   </li>)}</ul>,
   action:null,label:null,open:null}]:[]),
  ...(cement&&cementIssue<0?[{id:'fft',attention:false,title:'시멘트 엘리베이터 · 동일 조건 재측정 필요',
   evidence:<p>{cement.title} · {cement.status} · {cement.assignee||'담당 미지정'}
    <button type="button" className="text-btn executive-nav" onClick={()=>navigation.onRecord(cement.id)}>작업 기록 ↗</button></p>,
   action:'같은 위치와 운전 조건에서 FFT·소음 영상을 다시 기록하고 추세 확인',label:'FFT 기록 열기',open:navigation.onFFT}]:[]),
  {id:'tbm',attention:!!nextService,title:serviceTitle,
   evidence:nextService?<><p>최근 정기점검 {nextService.service?.last_service_date} · 사내 관리 주기 {nextService.service?.interval_months}개월{nextService.service?.vendor?' · '+nextService.service.vendor:''}</p>
    <p>우선 표시 기준 · 한국시간 기준 예정일까지 {externalServiceNoticeDays}일 이내이거나 점검 기한이 지났을 때 표시합니다.</p>
    {otherServices.length>0&&<ul>{otherServices.map(item=><li key={item.key}>{item.label} · {item.date} {(item.left??0)<0?'기한 경과':'예정'} · {externalServiceCountdown(item.left)}</li>)}</ul>}</>:null,
   action:nextService?'외부업체 방문일과 오일·필터 등 점검 범위 확인':'등록 기준일과 다음 점검일 확인',label:'주기보전 일정 열기',open:navigation.onTBM},
 ];
 const stopTimes=completed.filter(row=>!row.evidence).map(row=>{
  const plan=normalizePlan(row.planning);
  return plan.downtimeNone?0:workIntervalMinutes(plan.downtimeStartAt??'',plan.downtimeEndAt??'');
 }).filter((minutes):minutes is number=>minutes!==null);
 const metrics=[
  {label:'완료 작업',value:f(completed.length)+'건',note:evidenceNote,open:printLayout?undefined:navigation.onReport},
  {label:'등록 실제 정비비',value:costCount||!completed.length?f(cost)+'원':'미기록',note:(evidenceRows&&!evidenceFailed?'운영·완료보고서 포함 · ':'')+'비용 미기록 '+f(completed.length-costCount)+'건',open:printLayout?undefined:navigation.onReport},
  {label:'안전조치 확인 필요',value:safetyCount,note:safety&&!safetyFailed?'전체 기간 · 선택 기간 불량 '+f(selected.length)+'건':'전체 기간',open:()=>navigation.onSafety()},
 ];
 return <section className={printLayout?'executive-summary executive-report':'executive-summary'} aria-label={title}>
  <div className="card maintenance-summary-kpis">
   <h2>{title}</h2><p>{start} ~ {end} · 한국시간{end===today?' · 당일 누계':''}</p>
   <div className="executive-kpi-grid">{metrics.map(metric=>{
    const content=<><span>{metric.label}</span><strong>{metric.value}</strong><small>{metric.note}</small></>;
    return metric.open?<button className="executive-kpi" type="button" key={metric.label} onClick={metric.open}>{content}</button>:<div className="executive-kpi" key={metric.label}>{content}</div>;
   })}</div>
   {printLayout&&<p>기록된 설비 정지 {stopTimes.length?f(stopTimes.reduce((total,value)=>total+value,0))+'분':'미기록'} · 정지시간 미확인 {f(completed.length-stopTimes.length)}건</p>}
  </div>
  <div className="card executive-priorities">
   <h3>{printLayout?'우선 확인과 후속 조치':'우선 확인할 항목'}</h3>
   {printLayout?<div className="table-wrap"><table><thead><tr><th>대상</th><th>확인 근거</th><th>다음 조치</th></tr></thead>
    <tbody>{priorities.map(item=><tr key={item.id}><th scope="row">{item.title}</th><td>{item.evidence??'—'}</td><td>{item.action}</td></tr>)}</tbody></table></div>:
    priorities.map(item=><details key={item.id} className={item.attention?'executive-priority needs-attention':'executive-priority'}><summary>{item.title}</summary>
     <div>{item.evidence}{item.action&&<p>{item.action}</p>}{item.open&&<button type="button" className="text-btn" onClick={item.open}>{item.label} ↗</button>}</div>
    </details>)}
  </div>
  {printLayout&&<div className="card executive-recent">
   <h3>최근 완료 작업 근거</h3>
   {completed.length?<div className="table-wrap"><table><thead><tr><th>완료일</th><th>작업과 근거</th><th>실제 정비비</th></tr></thead>
    <tbody>{completed.slice(0,5).map(row=><tr key={row.id}><td>{completionDate(row)}</td><td>{row.equipmentName} · {row.title}<br/><small>{row.evidence?.source_file??'운영 기록'}</small></td>
     <td>{actualCost(row)===null?'미기록':f(actualCost(row)!)+'원'}</td></tr>)}</tbody></table></div>:<p>조회된 완료 작업이 없습니다.</p>}
   <p className="footnote">완료일 기준으로 집계하며, 중복되는 완료보고서는 운영 기록에 합산하지 않습니다.</p>
  </div>}
 </section>;
}

export function DashboardManagementSummary({records,plans,activeIds,today,navigation,refresh}:{records:OpsRecord[];plans:OpsPlan[];activeIds:Set<string>;today:string;navigation:SummaryNavigation;refresh:number}){
 const {rows,failed}=useCompletionReportEvidence(refresh);
 const start=today.slice(0,7)+'-01';
 const completed=completionRows(records.filter(row=>row.type==='workorder'),activeIds,rows,date=>date>=start&&date<=today);
 const board=buildOperations(records,plans,today,'month');
 const {cementImpact,otherImpact}=productionImpactGroups(records,board.focus,Date.now());
 const productionIssues=otherImpact.map(record=>[record]);
 if(cementImpact)productionIssues.unshift(cementImpact);
 return <ExecutiveSummary title={Number(today.slice(5,7))+'월 보전 현황'} start={start} end={today} records={records}
  completed={completed} evidenceRows={rows} evidenceFailed={failed} navigation={navigation} refresh={refresh} productionIssues={productionIssues}/>;
}

export default function ManagementReport({workflow,activeIds,records,onRefresh,onOpenRecord,navigation,isOwner}:{isOwner:boolean;workflow:FlowEvent[];activeIds:Set<string>;records:ReportRecord[];onRefresh:()=>void;onOpenRecord:(id:string)=>void;navigation:SummaryNavigation}){
 const [period,setPeriod]=useState<Period>('월별');const [anchor,setAnchor]=useState(now());const [throughAnchor,setThroughAnchor]=useState(false);
 const [expandedEquipment,setExpandedEquipment]=useState<string>();
 const [evidenceRefresh,setEvidenceRefresh]=useState(0);
 const {rows:evidenceRows,failed:evidenceFailed}=useCompletionReportEvidence(evidenceRefresh);
 const range=reportRange(period,anchor);
 const {start}=range;
 const periodEnd=range.end>now()&&start<=now()?now():range.end;
 const end=throughAnchor&&anchor<periodEnd?anchor:periodEnd;
 const inRange=(s:string)=>!!start&&s>=start&&s<=end;
 const checks=records.filter(r=>r.type==='inspection'&&inRange(r.date));
 const works=records.filter(r=>r.type==='workorder');
 const completed=completionRows(works,activeIds,evidenceRows,inRange);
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
 completed.forEach(r=>{const date=completionDate(r),k=period==='연도별'?date.slice(0,7):date;const g=groups.get(k);if(g){g.done++;g.cost+=actualCost(r)??0;}});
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
 const methodTotals=methodLabels.map(([code,label])=>{
  const rows=completed.filter(record=>workRecordMethod(record)===code);
  return {code,label,rows,operational:rows.filter(r=>!r.evidence).length};
 });
 const exportCsv=()=>{const rows:unknown[][]=[['HDC HYUNDAI PCE 보전 실적 보고서'],['보고 단위',period],['기간',start,end],['집계 시각(KST)',new Date().toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})],['점검 건수',checks.length],['불량 포함 점검',defective.length],['기간 접수 작업',received.length],['기간 계획 작업',planned.length],['완료 작업',completed.length],['등록 실제 비용(원)',cost],['비용 미입력(건)',completed.length-knownCost.length],['등록 작업시간(분)',totalMinutes],['작업시간 미입력(건)',completed.length-timed.length],['전체 완료 기록 중 실제 종료일 미입력·집계 제외(건)',fallback],[],['일자/월','점검(건)','완료(건)','등록 실제 비용(원)'],...[...groups].map(([k,g])=>[k,g.checks,g.done,g.cost]),[],['보전방식별 완료 실적'],['보전 방식','완료 건수','운영 완료','원본 보완'],...methodTotals.map(({label,rows,operational})=>[label,rows.length,operational,rows.length-operational]),[],['완료 작업 상세'],['제목','설비','설비 코드','담당자','기록일','실제 시작','실제 종료','실제 시간(분)','실제 비용(원)','집계일 기준','보전 방식'],...completed.map(r=>{const p=normalizePlan(r.planning);const method=workRecordMethod(r);const methodLabel=methodLabels.find(([code])=>code===method)?.[1]??'미분류';return [r.title,r.equipmentName,r.equipmentId,r.assignee,r.date,r.evidence?.actual_start??p.actualStartAt,r.evidence?.actual_end??p.actualEndAt,minutes(r),actualCost(r),r.evidence?'완료보고서 · '+r.evidence.source_file:'실제 종료일',methodLabel];}),[],['집계 기준','점검·접수는 기록일, 계획은 계획일, 완료는 운영 실제 종료일 또는 원본 완료보고서 완료일. 중복은 한 번만 집계. 현재 저장 상태 기준이며 과거 시점 상태를 복원하지 않습니다.'],['제외','삭제 보관된 기록·기기 임시 저장·과거 수선비 원장·사진 주소는 제외. 작업시간은 생산 손실시간과 다릅니다.']];const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`보전실적_${period}_${start}_${end}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 return <div className="report-content management-report"><section className="card report-controls"><h2>보전 실적 자동 보고서</h2><p>보고 기간을 선택하면 서버에서 조회한 기록으로 즉시 집계합니다.</p><div className="button-row"><label>보고 단위<select value={period} onChange={e=>{setPeriod(e.target.value as Period);setExpandedEquipment(undefined);}}>{(['주별','월별','연도별'] as Period[]).map(p=><option key={p}>{p}</option>)}</select></label><label>기준 날짜<input type="date" required value={anchor} onChange={e=>{if(e.target.value){setAnchor(e.target.value);setExpandedEquipment(undefined);}}}/></label><label><input type="checkbox" checked={throughAnchor} onChange={e=>{setThroughAnchor(e.target.checked);setExpandedEquipment(undefined);}}/>기준 날짜까지만 집계</label><button className="secondary" onClick={()=>{setEvidenceRefresh(v=>v+1);onRefresh();}}>최신 서버 기록 조회</button><button className="secondary" onClick={exportCsv}>실적 보고서 CSV</button></div><p><b>{start} ~ {end}</b> · 한국시간 · 주별은 월요일~일요일(토요일 정상근무)</p></section><ExecutiveSummary title="설비보전 경영 보고" start={start} end={end} records={records} completed={completed}
  evidenceRows={evidenceRows} evidenceFailed={evidenceFailed} navigation={navigation} printLayout refresh={evidenceRefresh}/><section className="card executive-detail"><h2>{period} 보전 실적 상세</h2><p>보고 기간: {start} ~ {end} · 작성일: {now()}</p><div className="report-metrics"><div><b>{checks.length}<small>건</small></b><span>점검 / 불량 포함 {defective.length}건</span></div><div><b>{completed.length}<small>건</small></b><span>기간 완료 작업</span></div><div><b>{f(cost)}<small>원</small></b><span>등록 실제 비용</span></div><div><b>{f(totalMinutes)}<small>분</small></b><span>등록 실제 작업시간</span></div></div><h3>자동 작성 실적 요약</h3><p>이 기간 점검 {checks.length}건 중 불량 포함 점검은 {defective.length}건입니다. 접수된 보전 작업은 {received.length}건, 이 기간에 계획된 작업은 {planned.length}건이며, 완료 실적은 {completed.length}건입니다. 등록된 실제 작업비용은 {f(cost)}원, 실제 작업시간은 {f(totalMinutes)}분입니다.</p><p className="report-data-note">보완 필요: 완료 작업 중 비용 미입력 {completed.length-knownCost.length}건 · 시간 미입력 {completed.length-timed.length}건 · 전체 완료 기록 중 실제 종료일 미입력으로 집계 제외된 작업 {fallback}건. 미입력은 0원·0분 실적으로 확정하지 않습니다.</p><p>현재 미완료 작업 {open.length}건 · 현재 기한 경과 {open.filter(r=>r.dueDate&&r.dueDate<now()).length}건 (선택 기간과 별도의 현재 현황)</p><h3>설비별 실적</h3>{breakdown.length?<div className="table-wrap"><table><thead><tr><th>설비</th><th>점검</th><th>완료</th><th>등록 실제 비용(원)</th></tr></thead><tbody>{breakdown.map(group=>{
 const expanded=expandedEquipment===group.key;
 return <Fragment key={group.key}>
  <tr><td><button type="button" className="text-btn" aria-expanded={expanded} onClick={()=>setExpandedEquipment(expanded?undefined:group.key)}>{group.name} {group.code||'(코드 미등록)'}</button></td><td>{group.checks}</td><td>{group.done}</td><td>{f(group.cost)}</td></tr>
  {expanded&&<tr className="report-equipment-records"><td colSpan={4}>
   {group.records.map(record=>
    <button key={record.id} type="button" className="record-item" onClick={()=>record.evidence?openCompletionEvidence(record.evidence.source_file):onOpenRecord(record.id)}>
     <span><strong>{record.title}</strong><br/><small>{record.type==='inspection'?'점검 · '+record.date:'완료 · '+completionDate(record)}{record.assignee?' · '+record.assignee:''}</small></span>
     <span>{record.evidence?'완료보고서 보기 ↗':'기록 관리 ↗'}</span>
    </button>)}
  </td></tr>}
 </Fragment>;
})}</tbody></table></div>:<p>이 기간에 저장된 실적이 없습니다.</p>}<div className="report-source">점검·접수는 기록일, 계획은 계획일, 완료는 운영 실제 종료일 또는 원본 완료보고서 완료일 기준입니다. 중복은 한 번만 집계합니다. 현재 저장된 상태를 집계하며 과거 시점의 승인·진행 상태를 복원하지 않습니다. 보관 삭제·기기 임시 저장·과거 원장 자료는 제외합니다. 작업시간은 생산 손실시간과 다르며 실제 생산량 손실을 추정하지 않습니다. 기록 수정 시 재조회하면 보고서에 반영됩니다.</div></section><section className="card" aria-label="보전방식별 완료 실적"><h2>보전방식별 완료 실적</h2>
 <p>{start} ~ {end} · 완료 {f(completed.length)}건</p>
 {methodTotals.map(({code,label,rows,operational})=><DashboardDisclosure key={code} label={label+' · '+f(rows.length)+'건 (운영 '+f(operational)+' · 원본 보완 '+f(rows.length-operational)+')'}>
  {rows.length?<ul>{rows.map(row=><li key={row.id}><button type="button" className="text-btn" onClick={()=>row.evidence?openCompletionEvidence(row.evidence.source_file):onOpenRecord(row.id)}>{row.title} ↗</button></li>)}</ul>:<p>완료 기록이 없습니다.</p>}
 </DashboardDisclosure>)}</section><CompletionReportEvidence rows={evidenceRows} failed={evidenceFailed} isOwner={isOwner}/><WorkflowKpi events={workflow} start={start} end={end} activeIds={activeIds}/><section className="card"><DashboardDisclosure label={(period==='연도별'?'월별':'일자별')+' 실적'}><div className="table-wrap"><table><thead><tr><th>기간</th><th>점검</th><th>완료</th><th>등록 실제 비용(원)</th></tr></thead>{[...rowsByMonth].map(([month,rows])=>{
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
