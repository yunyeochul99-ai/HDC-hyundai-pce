import {useRef,useState} from 'react';
import {readableError,supabase} from './backend';
import {checklistRows} from './checklist-items';

type Item={name:string;standard:string;result:string;value?:string;note?:string};
type RecordData={id:string;version:number;items:Item[];type?:string;equipmentId?:string;note?:string;updatedAt?:string};
type Change={index:number;result:string;value:string};

export default function FacilityChecklist({record,onSaved}:{record:RecordData;onSaved:(record:RecordData)=>void}){
  const [draft,setDraft]=useState<Record<number,Change>>({});
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const saving=useRef(false);
  const changes=Object.values(draft).filter(c=>c.result!==record.items[c.index].result||c.value.trim()!==(record.items[c.index].value||''));
  async function save(){
    if(!changes.length||saving.current)return;
    saving.current=true;setBusy(true);setMessage('');
    try{
      const {data,error}=await supabase.rpc('hdc_v2_safety_checklist_save',{
        p_record:record.id,p_version:record.version,p_changes:changes,
      });
      if(error)throw error;
      onSaved(data as RecordData);setDraft({});setMessage('점검 항목을 서버에 저장했습니다.');
    }catch(error){setMessage(readableError(error));}
    finally{saving.current=false;setBusy(false);}
  }
  if(!record.items.length)return null;
  return <section aria-label="기전팀 점검 항목" className="workflow-trail">
    <h3>기전팀 점검 항목</h3>
    <p>확인한 항목의 판정과 측정값·메모를 저장합니다. 아직 확인하지 않은 항목은 미점검으로 남겨 두세요.</p>
    {checklistRows(record).map(({item,index},position)=>{
      const current=draft[index]||{index,result:item.result,value:item.value||''};
      const patch=(v:Partial<Change>)=>setDraft(d=>({...d,[index]:{...current,...v}}));
      return <div key={index} className="workflow-step facility" style={{marginBottom:8}}>
        <b>{position+1}. {item.name}</b>
        {item.standard&&<small>{item.standard}</small>}
        <div className="check-controls">
          <div className="segmented" role="group" aria-label={item.name+' 판정'}>
            {['양호','불량','해당없음'].map(result=><button type="button" key={result}
              aria-pressed={current.result===result} disabled={busy}
              className={current.result===result?'chosen '+result:''}
              onClick={()=>patch({result})}>{result}</button>)}
            {current.result==='미점검'&&<small>미점검</small>}
          </div>
          <input aria-label={item.name+' 측정값 또는 메모'} placeholder="측정값 또는 메모" maxLength={100}
            disabled={busy} value={current.value} onChange={e=>patch({value:e.currentTarget.value})}/>
        </div>
      </div>;
    })}
    <button type="button" className="primary" disabled={busy||!changes.length} onClick={()=>void save()}>
      {busy?'저장 중…':'기전팀 점검 항목 저장'}
    </button>
    {message&&<p role="status">{message}</p>}
  </section>;
}
