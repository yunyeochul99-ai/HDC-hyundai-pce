import {useRef,useState,type FormEvent} from 'react';
import {supabase,readableError} from './backend';
import {ExecutionFields} from './MaintenanceCompletion';
import FacilityAfterPhotos,{type PhotoRecord} from './FacilityAfterPhotos';
import {normalizePlan,type MaintenancePolicy,type WorkPlan} from './maintenance';

const fields=['actualStartAt','actualEndAt','actualCost','safetyChecked','functionChecked','qualityChecked','productionHandedOver','installInspection','installInspectionDate','installNote','installTrainingChecked','cmAfterMinutes','cmEvidence','cmWaitAfterMinutes','cmWorkersAfter','failurePart','failureCause','failureRemedy','failureEvidence','failureCauseStatus','downtimeStartAt','downtimeEndAt'] as const;
type ExecutionRecord=PhotoRecord&{planning?:WorkPlan;status:string};
export default function FacilityExecution({record,policy,onSaved,showAfterPhotos}:{record:ExecutionRecord;policy:MaintenancePolicy;onSaved:(r:ExecutionRecord)=>void;showAfterPhotos:boolean}){
 const [open,setOpen]=useState(false),[status,setStatus]=useState<'진행'|'완료'>('진행');
 const [value,setValue]=useState(()=>normalizePlan(record.planning));
 const [note,setNote]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const saving=useRef(false);
 const [photoPending,setPhotoPending]=useState(0);
 const unsavedPhoto=showAfterPhotos&&photoPending>0;
 async function save(e:FormEvent){
  e.preventDefault();if(saving.current||unsavedPhoto||!note.trim())return;
  saving.current=true;setBusy(true);setMessage('');
  try {
   const original=normalizePlan(record.planning);
   const update=Object.fromEntries(fields.filter(k=>value[k]!==original[k]).map(k=>[k,value[k]??null]));
   const {data,error}=await supabase.rpc('hdc_v2_facility_execution_save',{
    p_record:record.id,p_version:record.version,p_status:status,p_actual:update,p_note:note.trim(),
   });
   if(error)throw error;
   setOpen(false);setNote('');setMessage('시설팀 작업 결과를 저장했습니다.');onSaved(data as ExecutionRecord);
  }catch(error){setMessage(readableError(error));}
  finally{saving.current=false;setBusy(false);}
 }
 if(record.status==='완료')return null;
 return <section className="workflow-step facility">
  <h3>시설팀 작업 실행·완료</h3>
  {record.planning?.approval!=='승인'?<p>공장장 승인 후 실제 실행·완료를 등록할 수 있습니다.</p>:<>
   <button className="secondary" type="button" onClick={()=>{setValue(normalizePlan(record.planning));setOpen(!open);}} disabled={busy}>{open?'입력 닫기':'실제 실행·완료 입력'}</button>
   {open&&<label>등록 단계<select value={status} disabled={busy} onChange={e=>setStatus(e.target.value==='완료'?'완료':'진행')}><option>진행</option><option>완료</option></select></label>}
   {showAfterPhotos&&<FacilityAfterPhotos record={record} onPendingChange={setPhotoPending} onSaved={saved=>onSaved({...record,...saved})}/>}
   {open&&<form onSubmit={save}>
    <fieldset disabled={busy}><legend>작업 실적과 복구 확인</legend><ExecutionFields value={value} onChange={setValue} policy={policy} status={status}/>
    <label>실제 조치 내용·확인 근거<textarea value={note} onChange={e=>setNote(e.target.value)} required maxLength={1900}/></label>
    {unsavedPhoto&&<p role="status">선택한 사진을 먼저 저장하거나 선택을 취소해 주세요.</p>}
    <button className="primary" type="submit" disabled={!note.trim()||busy||unsavedPhoto}>{busy?'저장 중…':'시설팀 실행·완료 저장'}</button>
    </fieldset></form>}
  </>}
  {message&&<p role="status">{message}</p>}
 </section>;
}
