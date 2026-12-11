import {methodLabels,workRecordMethod,type IntakeMethod} from './intake-method';
import DashboardDisclosure from './DashboardDisclosure';
import FailureResultFields from './FailureResultFields';
import {workCostLabel} from './work-cost-label';
import ImprovementFields from './ImprovementFields';
import InstallationFields from './InstallationFields';
import {isInstallation} from './maintenance';
import WorkflowTrail from './WorkflowTrail';
import {linkedFlowIds,type FlowEvent} from './workflow';
import type {InspectionRequest} from './inspection-hub';
import {useState} from 'react';
import {normalizePlan,workIntervalMinutes,type WorkPlan,type MaintenancePolicy} from './maintenance';
import {PlanSummary} from './WorkPlanning';
type Row={id:string;note?:string;title:string;equipmentName:string;assignee:string;status:string;planning?:WorkPlan;sourceInspectionId?:string};
export default function MaintenanceCompletion({isOwner,onOwnerEdit,onDelete,onWorkflowSaved,onAssignedCompletion,workflow,requests,allRecords,records,onEdit,onView,onPlan,canEdit}:{isOwner:boolean;onOwnerEdit:(id:string)=>void;onDelete:(id:string)=>void;onWorkflowSaved:(events:FlowEvent[])=>void;onAssignedCompletion:(record:Row)=>void;workflow:FlowEvent[];requests:InspectionRequest[];allRecords:Row[];records:Row[];onEdit:(id:string,status:string)=>void;onView:(record:Row)=>void;onPlan:()=>void;canEdit:(id:string)=>boolean}){
 const [filter,setFilter]=useState('완료 기록');const matches=(r:Row,v:string)=>v==='전체'||(v==='완료 기록'?r.status==='완료':v==='진행 중'?r.status==='진행':r.status!=='완료'&&r.status!=='진행');const [start,setStart]=useState('');
 const [end,setEnd]=useState('');
 const inView=(r:Row,view:string)=>{
  if(!matches(r,view))return false;
  if(view!=='완료 기록'||(!start&&!end))return true;
  const date=normalizePlan(r.planning).actualEndAt.slice(0,10);
  return !!date&&(!start||date>=start)&&(!end||date<=end);
 };
 const matching=records.filter(r=>inView(r,filter));
 const [method,setMethod]=useState<IntakeMethod|''|null>(null);
 const visible=method===null?matching:matching.filter(r=>workRecordMethod(r)===method);
 return <section className="facility-operations-zone"><p className="facility-review-label">시설팀 · 승인 후 작업 실행·완료 등록</p><h2>보전 작업 실행·완료</h2><p>계획과 승인은 ‘계획 [보전 작업]’에서, 실제 보전 시작·종료 시각과 수리 결과는 이곳에서 등록하세요.</p><div className="filter-tabs">{['완료 기록','완료 대기','진행 중','전체'].map(v=><button type="button" key={v} className={filter===v?'selected':''} aria-pressed={filter===v} onClick={()=>{setFilter(v);setMethod(null);}}>{v}<span>{records.filter(r=>inView(r,v)).length}</span></button>)}</div><p className="footnote">{filter==='완료 대기'?'아직 시작하지 않았거나 보류한 작업입니다. ':''}검색 중이면 검색 결과 기준 건수입니다.</p>{filter==='완료 기록'&&<div className="button-row">
 <label>완료일 시작<input type="date" value={start} max={end||undefined} onChange={e=>setStart(e.target.value)}/></label>
 <label>완료일 종료<input type="date" value={end} min={start||undefined} onChange={e=>setEnd(e.target.value)}/></label>
 {(start||end)&&<button type="button" className="secondary" onClick={()=>{setStart('');setEnd('');}}>기간 초기화</button>}
 </div>}<h3>보전방식별 소합계</h3><div className="filter-tabs" aria-label="보전방식별 작업 건수">
 <button type="button" aria-pressed={method===null} className={method===null?'selected':''} onClick={()=>setMethod(null)}>전체 방식<span>{matching.length}</span></button>
 {methodLabels.map(([code,label])=><button key={code} type="button" aria-pressed={method===code} className={method===code?'selected':''} onClick={()=>setMethod(code)}>{label}<span>{matching.filter(r=>workRecordMethod(r)===code).length}</span></button>)}
 </div>{visible.length?visible.map(r=>{const p=normalizePlan(r.planning),approved=p.approval==='승인';return <DashboardDisclosure label={r.title} key={r.id}><section className="card completion-card" key={r.id}><h3>{r.title}</h3>{r.planning?.productionImpact===true&&<span className="saved-production-impact has-impact">생산 영향 · 있음</span>}<WorkflowTrail events={workflow} ids={linkedFlowIds(r,requests,allRecords)} receiverEditor={isOwner?{recordId:r.id,onSaved:onWorkflowSaved}:undefined}/><p>{r.equipmentName} · 담당 {r.assignee||'미지정'} · {r.status} · 승인 {p.approval}</p><p>계획일 {p.plannedDate||'미지정'} · 실제 시작 {p.actualStartAt?.replace('T',' ')||'미입력'} → 종료 {p.actualEndAt?.replace('T',' ')||'미입력'}</p><p>정비 경과시간 {workIntervalMinutes(p.actualStartAt,p.actualEndAt)??'미입력'}분</p><div className="form-approval-buttons"><button type="button" className="secondary" onClick={()=>onView(r)}>작업 상세</button>{approved?<>{r.status!=='완료'&&<button type="button" className="secondary" disabled={!canEdit(r.id)} onClick={()=>onEdit(r.id,'진행')}>작업 시작 등록</button>}<button type="button" className="primary" disabled={r.status==='완료'&&!canEdit(r.id)} onClick={()=>canEdit(r.id)?onEdit(r.id,'완료'):onAssignedCompletion(r)}>{r.status==='완료'?'완료 기록 수정':'보전작업 완료 등록'}</button></>:<button type="button" className="secondary" onClick={onPlan}>계획·승인 확인하기</button>}{isOwner&&<><button type="button" className="secondary role-approval-button" onClick={()=>onOwnerEdit(r.id)}>공장장 전체 수정</button><button type="button" className="secondary role-approval-button" onClick={()=>onDelete(r.id)}>{r.status==='완료'?'완료 기록 삭제':'작업 기록 삭제'}</button></>}</div></section></DashboardDisclosure>;}):<p>해당 작업이 없습니다.</p>}</section>;
}
export function ExecutionFields({value,onChange,policy,status}:{value:WorkPlan;onChange:(p:WorkPlan)=>void;policy:MaintenancePolicy;status:string}){
 const p=normalizePlan(value);const update=(key:'actualStartAt'|'actualEndAt',value:string)=>{const next={...p,[key]:value};const minutes=workIntervalMinutes(next.actualStartAt,next.actualEndAt);if(minutes!==null&&minutes>0)next.actualMinutes=minutes;onChange(next);};
 return <section className="work-planning-fields facility-review"><h3>실제 보전 시작·완료 등록</h3><PlanSummary plan={p} policy={policy} mode="planning"/><p>계획·승인은 읽기 전용입니다. 변경이 필요하면 작업계획 탭에서 수정하세요.</p><div className="form-grid"><label>실제 보전 시작 일시 (필수)<input data-save-field="actualStartAt" required type="datetime-local" step="60" value={p.actualStartAt} onChange={e=>update('actualStartAt',e.target.value)}/></label><label>실제 보전 종료 일시 {status==='완료'?'(필수)':'(완료 시 필수)'}<input data-save-field="actualEndAt" required={status==='완료'} type="datetime-local" step="60" value={p.actualEndAt} onChange={e=>update('actualEndAt',e.target.value)}/></label><label>실제 정비 경과시간 (분)<input readOnly value={workIntervalMinutes(p.actualStartAt,p.actualEndAt)??''}/></label><label>실제 {workCostLabel(p.category,p.installOldModel)} (원)<input data-save-field="actualCost" required={status==='완료'} type="number" min="0" step="1" value={p.actualCost??''} onChange={e=>onChange({...p,actualCost:e.target.value===''?null:Number(e.target.value)})}/></label></div><p>한국 시간 기준입니다. 자정을 넘기면 종료 날짜를 다음 날짜로 선택하세요. 비용이 없으면 0원을 입력하세요.</p>{p.category==='개선보전'&&<ImprovementFields value={p} onChange={onChange} execution/>}{['고장수리','긴급사후보전'].includes(p.category)&&<FailureResultFields value={p} onChange={onChange}/>} {isInstallation(p)&&<InstallationFields value={p} onChange={onChange} execution/>}<div className="planning-checks">{([['safetyChecked','작업 전 현장 안전 확인'],['functionChecked','복구 후 기능 시험 확인'],['qualityChecked','제품 품질 확인'],['productionHandedOver','생산 담당자 인계 확인']] as const).map(([key,label])=><label key={key}><input data-save-field={key} type="checkbox" checked={p[key]} onChange={e=>onChange({...p,[key]:e.target.checked})}/>{label}</label>)}</div></section>;
}
