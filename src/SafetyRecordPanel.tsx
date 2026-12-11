import {useEffect,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import {readableError,supabase} from './backend';

const kinds={accept:'접수 확인',check:'점검 결과',disassembly:'분해 판단',stop:'운전 중지 판단',restart:'재가동 판단'} as const;
type Kind=keyof typeof kinds;
type Entry={id:string;actor_name:string;kind:Kind;note:string;occurred_at:string};
function groupEntries(entries:Entry[]){
  const groups:Entry[][]=[];
  for(const entry of entries){
    const lastGroup=groups[groups.length-1];
    const first=lastGroup?.[0];
    if(entry.kind==='check'&&entry.note.startsWith('점검 항목 ')&&
      first?.kind==='check'&&first.note.startsWith('점검 항목 ')&&
      first.actor_name===entry.actor_name&&first.occurred_at===entry.occurred_at){
      lastGroup.push(entry);
    }else{
      groups.push([entry]);
    }
  }
  return groups;
}

type State={canWrite:boolean;accepted:boolean;entries:Entry[]};

async function getState(recordId:string):Promise<State>{
  const {data,error}=await supabase.rpc('hdc_v2_safety_record_view',{p_record:recordId});
  if(error)throw error;
  return data as State;
}

export default function SafetyRecordPanel({recordId,version,onSaved,renderChecklist}:{recordId:string;version:number;onSaved:()=>Promise<void>;renderChecklist:(canWrite:boolean)=>ReactNode}){
  const [state,setState]=useState<State|null>(null);
  const [kind,setKind]=useState<Kind>('check'),[note,setNote]=useState('');
  const [busy,setBusy]=useState(false),[feedback,setFeedback]=useState('');
  const pending=useRef<{id:string;kind:Kind;note:string}|null>(null);
  const saving=useRef(false);
  useEffect(()=>{
    let active=true;
    getState(recordId).then(next=>{if(active)setState(next);}).catch(()=>{if(active)setFeedback('기전·안전 기록을 조회하지 못했습니다.');});
    return ()=>{active=false;};
  },[recordId,version]);
  const checklist=renderChecklist(!!state?.canWrite);


  async function save(){
    const trimmed=note.trim();
    if(saving.current||!trimmed||trimmed.length>2000)return;
    saving.current=true;setBusy(true);setFeedback('');
    const entry=pending.current?.kind===kind&&pending.current.note===trimmed
      ?pending.current:{id:crypto.randomUUID(),kind,note:trimmed};
    pending.current=entry;
    try{
      const {error}=await supabase.rpc('hdc_v2_safety_record_add',{
        p_record:recordId,p_version:version,p_entry:entry.id,p_kind:kind,p_note:trimmed,
      });
      if(error)throw error;
      pending.current=null;setNote('');setKind('check');setFeedback('서버에 기록했습니다.');
      try{setState(await getState(recordId));await onSaved();}
      catch{setFeedback('저장됐지만 화면을 갱신하지 못했습니다. 상세를 다시 열어 주세요.');}
    }catch(error){setFeedback(readableError(error));}
    finally{saving.current=false;setBusy(false);}
  }
  return <div className="work-detail-facility">
  {!state&&feedback&&<p role="status">{feedback}</p>}
  {state&&(state.canWrite||state.entries.length>0)&&<section className="workflow-trail" aria-label="기전·안전 기록">
    <h3>기전·안전 기록</h3>
    <p>판단과 근거를 기록하는 기능입니다. 설비를 제어하거나 공장장 승인·완료 상태를 변경하지 않습니다.</p>
    {state.entries.length>0&&<ol>{groupEntries(state.entries).map(group=>{
      const [entry]=group;
      return <li key={entry.id}>
        <b>{kinds[entry.kind]} · {entry.actor_name}</b>
        <small> · {new Date(entry.occurred_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}</small>
        {group.length===1
          ?<div className="pre-line">{entry.note}</div>
          :<details>
            <summary>변경된 점검 항목 {group.length}개</summary>
            <ul>{group.map(item=><li className="pre-line" key={item.id}>{item.note}</li>)}</ul>
          </details>}
      </li>;
    })}</ol>}
    {state.canWrite&&<>
      <label>기록 종류<select value={kind} disabled={busy} onChange={e=>setKind(e.target.value as Kind)}>
        {(Object.keys(kinds) as Kind[]).filter(k=>k!=='accept'||!state.accepted).map(k=><option key={k} value={k}>{kinds[k]}</option>)}
      </select></label>
      <label>결과 또는 판단 근거<textarea maxLength={2000} rows={3} value={note} disabled={busy} onChange={e=>setNote(e.target.value)}/></label>
      <button className="secondary" type="button" disabled={busy||!note.trim()} onClick={()=>void save()}>{busy?'저장 중…':'기전·안전 기록 서버에 저장'}</button>
    </>}
    {feedback&&<p role="status">{feedback}</p>}
  </section>}
  <div>{checklist}</div>
  </div>;
}
