import {validWorkTimestamp} from './work-timestamp.ts';
import type {InspectionRequest} from './inspection-hub';
import type {FlowEvent} from './workflow';

export type IntakeWork={id:string;title:string;equipmentName:string;assignee:string;status:string;createdAt?:string;planning?:{actualEndAt?:string}};
export type IntakeEntry={id:string;at:string;end?:string;endLabel?:string;label:string;title:string;equipment?:string;assignee:string;status:string;detailId?:string};
const dayFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'});
export const timeFormat=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export const intakeDay=(value:string)=>dayFormat.format(new Date(value));
export const intakeDateOf=(at?:string)=>at&&Number.isFinite(Date.parse(at))?intakeDay(at):'';
export const receivedOn=(r:IntakeEntry,date:string)=>intakeDateOf(r.at)===date;
export const completedOn=(r:IntakeEntry,date:string)=>intakeDateOf(r.end)===date;
export const isDone=(r:IntakeEntry)=>r.status.endsWith('완료');
export const needsCompletionTime=(r:IntakeEntry)=>isDone(r)&&!intakeDateOf(r.end);

export function buildIntake(requests:InspectionRequest[],work:IntakeWork[],workflow:FlowEvent[],
 equipmentName:(id:string)=>string,memberName:(id:string)=>string):IntakeEntry[]{
 const reception=new Map<string,string>();
 for(const event of workflow){
  if(event.stage==='plan'&&!reception.has(event.entity_id))reception.set(event.entity_id,event.occurred_at);
 }
 const completion=new Map<string,string>();
 for(const event of workflow){
  if(event.stage==='complete'&&intakeDateOf(event.occurred_at)&&(!completion.has(event.entity_id)||Date.parse(event.occurred_at)>Date.parse(completion.get(event.entity_id)!)))completion.set(event.entity_id,event.occurred_at);
 }
 const actualEnd=(r:IntakeWork)=>r.planning?.actualEndAt||'';
 return [
  ...requests.filter(r=>!r.archived).map<IntakeEntry>(r=>({
   id:r.id,at:r.created_at,end:r.completed_at??undefined,endLabel:'점검 완료',label:'점검 요청',title:`${equipmentName(r.equipment_id)} · ${r.symptom}`,
   assignee:memberName(r.assignee_id),status:r.completed_at?'점검 완료':'점검 대기',
   detailId:r.completed_at?r.inspection_id??undefined:undefined,
  })),
  ...work.map<IntakeEntry>(r=>({
   id:r.id,at:r.createdAt||reception.get(r.id)||'',end:r.status==='완료'?(validWorkTimestamp(actualEnd(r))?actualEnd(r)+'+09:00':completion.get(r.id)):undefined,
   endLabel:validWorkTimestamp(actualEnd(r))?'작업 종료':'완료 등록',label:'보전 작업',title:r.title,equipment:r.equipmentName,
   assignee:r.assignee,status:r.status==='완료'?'수리 완료':r.status,detailId:r.id,
  })),
 ];
}

export const intakeActivityTime=(r:IntakeEntry,date:string)=>Math.max(receivedOn(r,date)?Date.parse(r.at):0,completedOn(r,date)?Date.parse(r.end!):0);
