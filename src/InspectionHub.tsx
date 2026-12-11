import {intakeMethods,intakeNote,intakeMemo,suggestIntakeMethod,type IntakeSelection} from './intake-method';
import DashboardDisclosure from './DashboardDisclosure';
import {getAssigneePreferences,type AssigneePreferences} from './InspectionAssigneeSettings';
import WorkflowTrail from './WorkflowTrail';
import {linkedFlowIds,type FlowEvent} from './workflow';
import WorkArchivePanel from './WorkArchivePanel';
import RequestEditor from './RequestEditor';
import RequestAssignee from './RequestAssignee';
import {useEffect,useRef,useState} from 'react';
import type {Catalog,CatalogChecklist} from './catalog';
import {assignInspectionSlots,inspectionCycles} from './inspection-templates';
import {createInspectionRequest,equipmentAction,type InspectionHubState,type InspectionRequest} from './inspection-hub';
import FormApprovalPanel from './FormApprovalPanel';

import EquipmentPicker from './EquipmentPicker';
import PreventiveInbox,{usePreventiveInbox} from './PreventiveInbox';
import type {InterviewFollowUpActions} from './InterviewFollowUp';
import type {PreventiveTask} from './preventive-inbox';
import RoleZones from './RoleZones';
import {matchesEquipmentSearch} from './equipment-options';
import type {FormApprovalState} from './checklist-approval';
import './inspection-hub.css';
type Props={requestFocus:{id:string}|null;onDirectRepair:()=>void;initialView:'오늘 예방점검'|'이상 접수';interviewFollowUp:InterviewFollowUpActions;workflow:FlowEvent[];catalog:Catalog;templates:CatalogChecklist[];state:InspectionHubState;approval:FormApprovalState;userId:string;isAdmin:boolean;search:string;onSearchChange:(value:string)=>void;onRefresh:()=>Promise<void>;onStart:(template:CatalogChecklist,request?:InspectionRequest)=>void;onStartPreventive:(task:PreventiveTask,date:string)=>void;onViewPreventive:(id:string)=>void;onAddForm:()=>void;inspectionCount:number;todayInspectionCount:number;history:(todayOnly:boolean)=>React.ReactNode};
export default function InspectionHub(p:Props){
 const [method,setMethod]=useState<IntakeSelection>('');
 const [view,setView]=useState<string>(p.initialView),[cycle,setCycle]=useState('일일'),[equipment,setEquipment]=useState(''),[selectedAssignee,setAssignee]=useState<string|null>(null),[symptom,setSymptom]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const [slot,setSlot]=useState('');
 const [todayOnly,setTodayOnly]=useState(false);
 const [summaryTarget,setSummaryTarget]=useState('');
 function openView(next:string,target=''){
  setView(next);setError('');setMessage('');setSummaryTarget(target);
 }
 useEffect(()=>{
  if(!p.requestFocus)return;
  setView('시설팀 일일점검 요청');
  setSummaryTarget('hub-request-'+p.requestFocus.id);
 },[p.requestFocus]);
 useEffect(()=>{
  if(!summaryTarget)return;
  const heading=document.getElementById(summaryTarget)??document.getElementById('hub-request-heading');
  heading?.focus({preventScroll:true});
  heading?.scrollIntoView({block:'start'});
  setSummaryTarget('');
 },[summaryTarget,view]);
 const [deleteRequest,setDeleteRequest]=useState<{id:string;title:string;equipmentName:string;version:number}|null>(null);
 const [assigneePreferences,setAssigneePreferences]=useState<AssigneePreferences|null>(null);
 useEffect(()=>{
  let active=true;
  void getAssigneePreferences().then(value=>{if(active)setAssigneePreferences(value);}).catch(()=>{if(active)setAssigneePreferences(null);});
  return ()=>{active=false;};
 },[p.userId]);
 const preferred=assigneePreferences?.overrides[p.userId]||assigneePreferences?.defaultId;
 const assignee=selectedAssignee??(p.state.members.some(member=>member.id===preferred)?preferred||'':'');
 const filter=p.search,setFilter=p.onSearchChange;
 const requestId=useRef('REQ-'+crypto.randomUUID()),lock=useRef(false);
 const [asset,setAsset]=useState<{id:string;action:string;name:string;model:string;category:string;date:string;reason:string;version:number}|null>(null);
 const retired=new Set(p.state.lifecycle.filter(e=>e.status==='retired').map(e=>e.equipment_id)),archived=new Set(p.approval.forms.filter(f=>f.state==='approved').map(f=>f.template_id));
 const active=p.catalog.equipment.filter(e=>!retired.has(e.id));
 const available=p.templates.filter(t=>!retired.has(t.equipment)&&!archived.has(t.id));
 const allRequests=p.state.requests.filter(r=>!r.completed_at&&!r.archived);
 const requests=allRequests.filter(r=>matchesEquipmentSearch(`${p.catalog.equipment.find(eq=>eq.id===r.equipment_id)?.name||''} ${r.equipment_id} ${r.symptom} ${p.workflow.filter(e=>e.entity_id===r.id).map(e=>e.actor_name).join(' ')} ${p.state.members.find(m=>m.id===r.assignee_id)?.name||''}`,filter));
 const inbox=usePreventiveInbox();
 const inspectionStartCount=requests.filter(r=>available.some(t=>t.equipment===r.equipment_id&&t.cycle==='일일')&&(r.assignee_id===p.userId||p.isAdmin)).length;
 const preventiveState=inbox.state;
 const preventiveStartCount=preventiveState?.allowed&&!inbox.error?preventiveState.tasks.filter(t=>!t.completed_at&&!t.blocked&&t.due_on<=preventiveState.date&&matchesEquipmentSearch(t.title+' '+t.equipment_id+' '+t.reason,filter)).length:null;
 const pendingForms=p.approval.forms.filter(f=>f.state==='pending').length;
 const period=inspectionCycles.find(value=>value===cycle);
 const assignments=period?assignInspectionSlots(available,active,period):[];
 const scheduledTemplates=period?(slot?assignments.find(group=>group.label===slot)?.templates||[]:assignments.flatMap(group=>group.templates)):available.filter(t=>!t.id.startsWith('AUTO-'));
 const assignedLabels=new Map(assignments.flatMap(group=>group.templates.map(t=>[t.id,group.label] as const)));
 const matchingTemplates=scheduledTemplates.filter(t=>matchesEquipmentSearch(`${t.title} ${t.equipment} ${t.equipmentName||''}`,filter));
 const matchingAssets=p.catalog.equipment.filter(eq=>matchesEquipmentSearch(`${eq.name} ${eq.id} ${eq.model||''} ${eq.category||''}`,filter));
 async function submit(e:React.FormEvent){e.preventDefault();if(lock.current)return;lock.current=true;setBusy(true);setError('');setMessage('서버에 점검요청을 등록하고 있습니다…');try{await createInspectionRequest(requestId.current,equipment,assignee,intakeNote(symptom,method||suggestIntakeMethod(symptom)||'unclassified'));requestId.current='REQ-'+crypto.randomUUID();setSymptom('');setMethod('');setMessage('서버 등록 완료 · 지정 담당자의 일일점검 요청 1건이 생성됐습니다.');await p.onRefresh();}catch(e){setError(e instanceof Error?e.message:'등록 결과 확인 필요');setMessage('서버 등록 여부를 확인하지 못했습니다. 목록을 확인하고 다시 시도하세요.');}finally{lock.current=false;setBusy(false);}}
 async function saveAsset(e:React.FormEvent){e.preventDefault();if(!asset||lock.current)return;lock.current=true;setBusy(true);setError('');try{await equipmentAction(asset.id,asset.action,asset,asset.version);setAsset(null);setMessage('설비 변경 내용을 서버에 저장했습니다.');await p.onRefresh();}catch(e){setError(e instanceof Error?e.message:'서버 처리 실패');}finally{lock.current=false;setBusy(false);}}
 return <div className="inspection-hub"><RoleZones/><div className="hub-summary"><button type="button" onClick={()=>openView('설비·양식 관리','hub-equipment-heading')}>사용 설비 <b>{active.length}</b> <span aria-hidden="true">↗</span></button><button type="button" onClick={()=>openView('시설팀 일일점검 요청','hub-request-heading')}>점검요청 대기 <b className={allRequests.length?'hub-count hub-count-pending':undefined}>{allRequests.length}</b> <span aria-hidden="true">↗</span></button><button type="button" onClick={()=>{setCycle('일일');setSlot('');openView('정기점검','hub-periodic-heading');}}>주기별 기본 양식 <b>{p.templates.filter(t=>t.id.startsWith('AUTO-')&&!retired.has(t.equipment)&&!archived.has(t.id)).length}</b> <span aria-hidden="true">↗</span></button></div><nav className="hub-tabs" aria-label="점검 업무 구분">
 <div className="hub-today-tabs" role="group" aria-label="오늘 예방점검과 점검 기록">
  <button type="button" className={view==='오늘 예방점검'?'facility-tab selected':'facility-tab'} aria-current={view==='오늘 예방점검'?'page':undefined} onClick={()=>openView('오늘 예방점검')}>오늘 예방점검 {preventiveStartCount!==null&&<span className={preventiveStartCount?'hub-count hub-count-pending':'hub-count'}>시작 {preventiveStartCount}건</span>}</button>
  <button type="button" className={view==='점검 기록'?'selected':''} aria-current={view==='점검 기록'?'page':undefined} onClick={()=>{if(view!=='점검 기록')setTodayOnly(view==='오늘 예방점검');openView('점검 기록');}}>점검 기록 <span className="number-pill">{p.inspectionCount}건 · 오늘 {p.todayInspectionCount}건</span></button>
 </div>
 {[
  {v:'이상 접수',count:inspectionStartCount,label:'시작',attention:inspectionStartCount>0},
  {v:'시설팀 일일점검 요청',count:requests.length,label:'대기',attention:inspectionStartCount>0},
  {v:'정기점검',count:matchingTemplates.length,label:'양식',attention:false},
  {v:'설비·양식 관리',count:pendingForms,label:'승인 대기',attention:p.approval.isOwner&&pendingForms>0},
 ].map(({v,count,label,attention})=><button type="button" key={v} className={`${v==='정기점검'?'facility-tab ':''}${view===v?'selected':''}`} aria-current={view===v?'page':undefined} onClick={()=>openView(v,v==='시설팀 일일점검 요청'?'hub-request-heading':'')}>{v} <span className={attention?'hub-count hub-count-pending':'hub-count'}>{label} {count}건</span></button>)}
 </nav>{filter.trim()&&<p className="hub-message" role="status">검색어 “{filter}” · 현재 화면의 설비·점검 목록에 바로 적용됩니다. <button type="button" className="text-btn" onClick={()=>setFilter('')}>검색 지우기</button></p>}{message&&<p className="hub-message" role="status">{message}</p>}{error&&<p className="error-msg" role="alert">{error}</p>}
 {view==='오늘 예방점검'&&<PreventiveInbox inbox={inbox} followUp={p.interviewFollowUp} equipment={active} search={filter} onStart={p.onStartPreventive} onView={p.onViewPreventive}/>}
 {(view==='이상 접수'||view==='시설팀 일일점검 요청')&&<section className="card facility-review"><p className="facility-review-label">시설팀 · 접수 확인과 점검·완료 등록</p><h2 id="hub-request-heading" tabIndex={-1}>시설팀 일일점검 요청 <span className="number-pill">대기 {requests.length}건</span> <span className={inspectionStartCount?'hub-count hub-count-pending':'hub-count'}>시작 {inspectionStartCount}건</span></h2><p className="footnote">‘담당 점검 시작’을 누르면 실제 접수자·접수 시각이 서버에 저장됩니다. 입력 화면을 취소해도 접수 이력은 유지됩니다. 점검 완료와 불량 설비의 수리 완료는 구분합니다.</p>{requests.length?requests.map(r=>{const eq=p.catalog.equipment.find(e=>e.id===r.equipment_id),template=available.find(t=>t.equipment===r.equipment_id&&t.cycle==='일일');return <div className="hub-request" key={r.id} id={'hub-request-'+r.id} tabIndex={-1}><div><b>{eq?.name||r.equipment_id}</b><p>{intakeMemo(r.symptom)}</p><p><strong>다음 담당 · {p.state.members.find(m=>m.id===r.assignee_id)?.name||'지정 담당자 확인 필요'}</strong> · {retired.has(r.equipment_id)?'설비 상태를 관리자에게 확인':template?'담당 점검을 시작하고 결과 등록':'일일점검 양식 복원 요청'}</p><small>최초 요청자 {p.workflow.find(e=>e.entity_id===r.id&&e.stage==='request')?.actor_name||p.state.members.find(m=>m.id===r.reporter_id)?.name||'기존 요청자 확인 필요'}</small><WorkflowTrail events={p.workflow} ids={linkedFlowIds(r,p.state.requests)}/><small>지정 담당자 {p.state.members.find(m=>m.id===r.assignee_id)?.name||'담당자 확인'} · {new Date(r.created_at).toLocaleDateString('ko-KR')}</small>{r.dates_managed&&<small>공장장 지정 · 기록 일자 {r.date} · 완료 기한 {r.dueDate||'미지정'}</small>}<RequestAssignee key={r.assignee_id} request={r} members={p.state.members} isOwner={p.approval.isOwner} onChanged={p.onRefresh}/><RequestEditor request={r} equipment={active} members={p.state.members} isOwner={p.approval.isOwner} onChanged={p.onRefresh}/>{p.approval.isOwner&&<button type="button" className="secondary role-approval-button" onClick={()=>setDeleteRequest({id:r.id,title:(eq?.name||r.equipment_id)+' 일일점검 요청',equipmentName:eq?.name||r.equipment_id,version:r.version})}>점검요청 삭제</button>}</div>{retired.has(r.equipment_id)?<span>폐기 설비 · 관리자 확인 필요</span>:template?<button type="button" className="primary" disabled={r.assignee_id!==p.userId&&!p.isAdmin} onClick={()=>p.onStart(template,r)}>담당 점검 시작</button>:<span>일일 양식 삭제됨 · 승인자에게 복원 요청</span>}</div>;}):<p className="footnote">{filter.trim()?'검색 조건에 맞는 대기 점검요청이 없습니다.':'대기 중인 점검요청이 없습니다.'}</p>}{p.approval.isOwner&&<WorkArchivePanel kind="점검요청" records={p.state.requests.map(r=>({id:r.id,title:(p.catalog.equipment.find(e=>e.id===r.equipment_id)?.name||r.equipment_id)+' 일일점검 요청',equipmentName:r.symptom,version:r.version}))} archives={p.state.requests.filter(r=>r.archived).map(r=>({record_id:r.id,archived:true,reason:r.archive_reason||'',updated_at:r.archive_at||r.created_at}))} selection={deleteRequest} onSelect={setDeleteRequest} onChanged={p.onRefresh}/>}</section>}
 {view==='이상 접수'&&<section className="card role-zone-discoverer"><p className="role-zone-label">이상징후 발견자 · 설비 선택과 증상 등록</p><div className="card-heading"><h2>고장·이상 접수</h2><button type="button" className="secondary" onClick={p.onDirectRepair}>확인된 고장 수리 접수</button></div><p className="footnote">원인이 불확실하면 설비·증상·담당자를 지정해 점검을 요청하세요. 이미 확인된 고장은 바로 수리로 접수할 수 있습니다.</p><form onSubmit={submit}><EquipmentPicker equipment={active} value={equipment} onChange={setEquipment} disabled={busy} searchValue={filter} onSearchChange={setFilter}/><div className="form-grid"><label>시설팀 점검 담당자<select required value={assignee} onChange={e=>setAssignee(e.target.value)}><option value="">점검 담당자 지정</option>{p.state.members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label></div><label>보전 방식<select value={method} onChange={e=>setMethod(e.target.value as IntakeSelection)}><option value="">자동 분류</option><option value="unclassified">미분류 유지</option>{intakeMethods.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><label>발견한 증상<textarea required maxLength={1980} value={symptom} placeholder="예: 운전 중 평소와 다른 소음 발생" onChange={e=>setSymptom(e.target.value)}/></label><button className="primary" disabled={busy}>{busy?'서버 등록 중…':'이상 접수 · 일일점검 요청 생성'}</button></form></section>}
 {view==='정기점검'&&<><section className="card facility-review"><p id="hub-periodic-heading" tabIndex={-1} className="facility-review-label">시설팀 · 정기점검 주기 선택과 점검 결과 등록</p><DashboardDisclosure label="정기점검 주기와 설비 검색" open><div className="hub-controls"><div className="hub-tabs">{[...inspectionCycles,'기존 양식'].map(c=><button type="button" className={cycle===c?'selected':''} key={c} onClick={()=>{setCycle(c);setSlot('');}}>{c}</button>)}</div><label>설비 검색<input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="설비명 또는 코드"/></label></div></DashboardDisclosure>{period&&<><div className="hub-tabs" role="group" aria-label="예방정비 품목 배정 기간">
 <button type="button" className={!slot?'selected':''} aria-pressed={!slot} onClick={()=>setSlot('')}>전체</button>
 {assignments.map(group=><button type="button" className={slot===group.label?'selected':''} aria-pressed={slot===group.label} key={group.label} onClick={()=>setSlot(group.label)}>{group.label} · {group.templates.length}</button>)}
 </div><p>설비 등급과 이름을 기준으로 집중 점검 품목을 분산 배정했습니다. 설비별 기존 점검 주기는 그대로 적용합니다.</p>{period==='주간'&&<p className="footnote">5주차가 없는 달은 해당 품목을 월말에 함께 확인하세요.</p>}</>}<p className="footnote">기존 자료의 해당 주기 기준을 연결했습니다. ‘현장 확인 필요’ 양식은 정식 기준 확정 전의 확인용 초안입니다. 수치·운전 시험 기준은 임의로 만들지 않습니다.</p></section><p className="footnote" role="status">현재 주기 점검 양식 {matchingTemplates.length}개{filter.trim()?` · 검색어: ${filter}`:''}</p>{matchingTemplates.length===0&&<p className="footnote">검색 조건에 맞는 점검 양식이 없습니다. 검색어 또는 주기를 바꿔 주세요.</p>}<div className="inspection-templates">{matchingTemplates.map(t=><section className="card facility-review" key={t.id}><p className="facility-review-label">시설팀 · 점검 시작과 결과 등록</p><span className="tag blue">{t.cycle}{assignedLabels.has(t.id)?` · ${assignedLabels.get(t.id)} 배정`:null}</span><h3>{t.title}</h3><p>{t.items.length}개 항목 · {t.items.some(i=>i.criteria.includes('현장 확인 필요'))?'현장 확인 필요':'기존 기준 연결'}</p><button className="primary" onClick={()=>p.onStart(t)}>점검 시작 →</button></section>)}</div></>}
 {view==='설비·양식 관리'&&<><FormApprovalPanel templates={p.templates} state={p.approval} onChanged={p.onRefresh} searchValue={filter} onSearchChange={setFilter}/><section className="card"><div className="card-heading"><div><h2 id="hub-equipment-heading" tabIndex={-1}>설비 구입·폐기 관리</h2><p>폐기해도 과거 기록을 보존합니다. 새 설비는 일일·주간·월간 기본 양식에 자동 포함됩니다.</p></div><div className="form-approval-buttons"><button type="button" className="secondary" onClick={p.onAddForm}>장비·양식 추가</button>{p.isAdmin&&<button type="button" className="primary" onClick={()=>setAsset({id:'USR-EQ-'+crypto.randomUUID().toUpperCase(),action:'purchase',name:'',model:'',category:'기타',date:new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'}),reason:'',version:0})}>구입 설비 등록</button>}</div></div><p className="footnote" role="status">설비 검색 결과 {matchingAssets.length}개 / 전체 {p.catalog.equipment.length}개</p>{matchingAssets.map(eq=>{const life=p.state.lifecycle.find(l=>l.equipment_id===eq.id);return <div className="hub-request" key={eq.id}><div><b>{eq.name}</b><small>{eq.id} · {retired.has(eq.id)?'폐기·사용 종료':'사용 중'}{life?` · ${life.effective_on} · ${life.reason}`:''}</small></div>{p.isAdmin&&<button type="button" className="secondary" onClick={()=>setAsset({id:eq.id,action:retired.has(eq.id)?'reactivate':'retire',name:eq.name,model:eq.model||'',category:eq.category||'',date:new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'}),reason:'',version:life?.version||0})}>{retired.has(eq.id)?'재사용 등록':'폐기·사용 종료'}</button>}</div>;})}{asset&&<form className="form-approval-confirm" onSubmit={saveAsset}><h3>{asset.action==='purchase'?'구입 설비 등록':asset.action==='retire'?'폐기·사용 종료':'재사용 등록'}</h3>{asset.action==='purchase'&&<><label>설비 코드<input required maxLength={100} value={asset.id} onChange={e=>setAsset({...asset,id:e.target.value.toUpperCase()})}/></label><label>설비명<input required maxLength={200} value={asset.name} onChange={e=>setAsset({...asset,name:e.target.value})}/></label><label>모델<input maxLength={200} value={asset.model} onChange={e=>setAsset({...asset,model:e.target.value})}/></label><label>분류<input maxLength={100} value={asset.category} onChange={e=>setAsset({...asset,category:e.target.value})}/></label></>}<label>적용일<input required type="date" value={asset.date} onChange={e=>setAsset({...asset,date:e.target.value})}/></label><label>사유<textarea required maxLength={1000} value={asset.reason} onChange={e=>setAsset({...asset,reason:e.target.value})}/></label><div className="form-approval-buttons"><button type="button" className="secondary" disabled={busy} onClick={()=>setAsset(null)}>취소</button><button className="primary" disabled={busy}>{busy?'저장 중…':'서버에 저장'}</button></div></form>}</section></>}
 {view==='점검 기록'&&<><div className='hub-tabs' role='group' aria-label='점검 기록 조회 기간'><button type='button' className={todayOnly?'selected':''} aria-pressed={todayOnly} onClick={()=>setTodayOnly(true)}>오늘</button><button type='button' className={!todayOnly?'selected':''} aria-pressed={!todayOnly} onClick={()=>setTodayOnly(false)}>전체 기간</button></div>{p.history(todayOnly)}</>}
 </div>;
}
