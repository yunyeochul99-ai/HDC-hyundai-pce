import {useEffect,useState,type FormEvent} from 'react';
import {readableError,supabase} from './backend';

type Downtime={allowed:true;none?:boolean;cost?:number|null;start:string;end:string;version:string}|{allowed:false};

export default function CompletedDowntime({recordId,onSaved}:{recordId:string;onSaved:()=>void}){
 const [data,setData]=useState<Downtime|null>(null);
 const [start,setStart]=useState('');
 const [end,setEnd]=useState('');
 const [busy,setBusy]=useState(false);
 const [cost,setCost]=useState('');
 const [noDowntime,setNoDowntime]=useState(false);
 const [notice,setNotice]=useState('');
 const [error,setError]=useState('');

 useEffect(()=>{
  let active=true;
  async function read(){
   try{
    const result=await supabase.rpc('hdc_v2_supplement_completed_cost',{p_record:recordId});
    if(result.error)throw result.error;
    const current=result.data as Downtime;
    if(!active)return;
    setData(current);
    if(current.allowed){setStart(current.start);setEnd(current.end);}
   }catch{if(active)setError('설비 정지 기록의 입력 권한을 확인하지 못했습니다.');}
  }
  void read();
  return ()=>{active=false;};
 },[recordId]);

 async function save(event:FormEvent){
  event.preventDefault();
  if(busy||!data?.allowed||(!noDowntime&&(!start||!end)))return;
  if(!noDowntime&&end<=start){setError('생산 재가동 일시는 설비 정지 시작 이후여야 합니다.');return;}
  setBusy(true);setError('');setNotice('');
  try{
   const result=noDowntime?await supabase.rpc('hdc_v2_confirm_no_downtime',{p_record:recordId,p_version:data.version}):await supabase.rpc('hdc_v2_save_completed_downtime',{
    p_record:recordId,p_version:data.version,p_start:start,p_end:end,
   });
   if(result.error)throw result.error;
   const saved=result.data as Downtime;
   if(!saved?.allowed)throw Error('저장 결과를 확인하지 못했습니다.');
   setData({...saved,cost:data.cost});setStart(saved.start);setEnd(saved.end);
   setNotice(saved.none?'설비 정지 없음을 저장했습니다.':'설비 정지·재가동 시각을 저장했습니다.');
   onSaved();
  }catch(e){setError(readableError(e));}
  finally{setBusy(false);}
 }

 async function saveCost(event:FormEvent){
  event.preventDefault();
  if(busy||!data?.allowed||cost==='')return;
  setBusy(true);setError('');setNotice('');
  try{
   const {data:response,error}=await supabase.rpc('hdc_v2_supplement_completed_cost',{
    p_record:recordId,p_version:data.version,p_cost:Number(cost),
   });
   if(error)throw error;
   const saved=response as Downtime;
   if(!saved?.allowed||saved.cost==null)throw Error('저장 결과를 확인하지 못했습니다.');
   setData(saved);
   setNotice('실제 비용을 저장했습니다.');
   onSaved();
  }catch(e){setError(readableError(e));}
  finally{setBusy(false);}
 }

 if(!data?.allowed)return error?<p role="alert">{error}</p>:null;
 const missing=!data.start||!data.end;
 return <section className="work-planning-fields facility-review" aria-label="완료 작업 근거 보완">
  <h3>완료 작업 근거 보완</h3>
  {data.cost==null?<form onSubmit={saveCost}>
   <label>실제 비용 (원)<input type="number" min="0" max="1000000000000000" step="1" required value={cost} disabled={busy} onChange={event=>setCost(event.target.value)}/></label>
   <button type="submit" className="primary" disabled={busy||cost===''}>실제 비용 저장</button>
  </form>:<p>실제 비용 {data.cost.toLocaleString('ko-KR')}원</p>}
  <h4>설비 정지·재가동 기록</h4>
  {data.none?<p>설비 정지 없음 · 0분</p>:missing?<form onSubmit={save}>
   <p>생산 담당자가 확인한 시각을 한국시간으로 입력하세요.</p>
   {!data.start&&!data.end&&<label className="no-downtime-option"><input type="checkbox" checked={noDowntime} disabled={busy} onChange={event=>setNoDowntime(event.target.checked)}/> 설비 정지 없음</label>}
   {!noDowntime&&<div className="form-grid">
    <label>실제 설비 정지 시작<input type="datetime-local" required readOnly={!!data.start} disabled={busy} value={start} onChange={e=>setStart(e.target.value)}/></label>
    <label>생산 재가동 확인 시각<input type="datetime-local" required readOnly={!!data.end} disabled={busy} value={end} onChange={e=>setEnd(e.target.value)}/></label>
   </div>}
   <button type="submit" className="primary" disabled={busy||(!noDowntime&&(!start||!end))}>{busy?'저장 중…':noDowntime?'설비 정지 없음 저장':'정지·재가동 시각 저장'}</button>
  </form>:<p>{data.start.replace('T',' ')} → {data.end.replace('T',' ')} · 한국시간</p>}
  {error&&<p role="alert">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
