import {useEffect,useRef,useState,type FormEvent} from 'react';
import {readableError,supabase} from './backend';
import type {OpsRecord} from './operations-board';
type Cost={id:number;record_id:string;before_won:number;after_won:number;implementation_won:number;verified_on:string;basis:string;evidence:string};
const won=(n:number)=>Math.abs(n).toLocaleString('ko-KR')+'원';
const net=(r:Cost)=>r.before_won-r.after_won-r.implementation_won;
const fmt=(n:number)=>n>0?won(n)+' 절감':n<0?won(n)+' 증가':'차이 없음';

export function CostEvidence({records,start,end,today,isOwner,onRecord}:{records:OpsRecord[];start:string;end:string;today:string;isOwner:boolean;onRecord:(id:string)=>void}){
 const [rows,setRows]=useState<Cost[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [open,setOpen]=useState(false),[id,setId]=useState(''),[busy,setBusy]=useState(false);
 const [draft,setDraft]=useState({date:today,before:'',after:'',implementation:'',basis:'',proof:''});
 const locked=useRef(false);
 const patch=(key:keyof typeof draft,value:string)=>setDraft(d=>({...d,[key]:value}));
 async function read(){
  const {data,error}=await supabase.rpc('hdc_v2_cost_evidence_list');
  if(error)throw error;return (data||[]) as Cost[];
 }
 useEffect(()=>{if(!isOwner){setRows([]);setLoading(false);return;}let active=true;read().then(x=>{if(active)setRows(x);}).catch(()=>{if(active)setError('검증 비용 자료를 조회하지 못했습니다.');}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[isOwner]);
 const eligible=records.filter(r=>r.type==='workorder'&&r.status==='완료'&&r.planning?.actualEndAt&&r.planning.actualEndAt.slice(0,10)<=today);
 const shown=rows.filter(r=>r.verified_on>=start&&r.verified_on<=end&&eligible.some(e=>e.id===r.record_id));
 function choose(value:string){
  setId(value);const existing=rows.find(r=>r.record_id===value);
  setDraft(existing?{date:existing.verified_on,before:String(existing.before_won),after:String(existing.after_won),implementation:String(existing.implementation_won),basis:existing.basis,proof:existing.evidence}:{date:today,before:'',after:'',implementation:'',basis:'',proof:''});
 }
 async function save(e:FormEvent){
  e.preventDefault();if(locked.current||!id)return;
  setBusy(true);locked.current=true;setError('');
  try {
   const {error}=await supabase.rpc('hdc_v2_cost_evidence_add',{
    p_record:id,p_previous:rows.find(r=>r.record_id===id)?.id??null,p_before:Number(draft.before),p_after:Number(draft.after),
    p_implementation:Number(draft.implementation),p_date:draft.date,p_basis:draft.basis.trim(),p_evidence:draft.proof.trim(),
   });
   if(error)throw error;setRows(await read());setOpen(false);
  }catch(e){setError(readableError(e));}finally{locked.current=false;setBusy(false);}
 }
 if(!isOwner)return null;
 return <>
  <article className="ob-metric realized"><small>검증된 비용 개선</small>
   <strong>{loading?'조회 중':error?'조회 불가':shown.length?fmt(net(shown[0])):'검증 자료 대기'}</strong>
   <p>{shown.length?`최근 확인 1건 · 기간 내 절감 ${shown.filter(r=>net(r)>0).length}건`:'같은 작업의 개선 전후 비용과 실행비 필요'}</p>
  </article>
  <details className="ob-disclosure ob-cost-tools"><summary>비용 근거·등록</summary>
  {loading?<p role="status">비용 근거 조회 중</p>:!error&&!shown.length&&<p>이 기간에 확인한 비용 비교가 없습니다.</p>}
  <p className="footnote">같은 범위와 물량의 개선 전후 비용에서 일회 실행비를 차감합니다.</p>
  {shown.map(r=><div key={r.id}><button className="text-btn" type="button" onClick={()=>onRecord(r.record_id)}>{eligible.find(e=>e.id===r.record_id)?.title} ↗</button><p><b>{fmt(net(r))}</b> · {won(r.before_won)} → {won(r.after_won)} · 실행비 {won(r.implementation_won)}</p><p>{r.verified_on} · {r.basis} · {r.evidence}</p></div>)}
  <button className="secondary" type="button" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'입력 닫기':'검증 비용 근거 등록'}</button>
  {open&&<form className="ob-cost-form" onSubmit={save}><fieldset disabled={busy}><legend>실제 비용 비교 · 공장장 확인</legend>
   <div className="ob-cost-work">
    <label>완료 작업<select required value={id} onChange={e=>choose(e.target.value)}><option value="">완료 작업 선택</option>{eligible.map(r=><option key={r.id} value={r.id}>{r.title}</option>)}</select></label>
    <label>확인일<input type="date" required max={today} value={draft.date} onChange={e=>patch('date',e.target.value)}/></label>
   </div>
   <div className="ob-cost-amounts">
    {([['before','개선 전 실제 비용 (원)'],['after','개선 후 실제 비용 (원)','일회 실행비 제외'],['implementation','일회 실행비 (원)','발생 비용이 없으면 0']] as const).map(([key,label,hint])=><label key={key}>{label}
     <input type="number" required min={0} max={1000000000000} step={1} value={draft[key]} onChange={e=>patch(key,e.target.value)}/>
     {hint&&<small>{hint}</small>}
    </label>)}
   </div>
   <label>비교 범위·물량·기간<input required minLength={10} maxLength={300} value={draft.basis} onChange={e=>patch('basis',e.target.value)}/></label>
   <label>확인 근거<textarea placeholder="개선 전후 전표·원장 번호 등" required minLength={10} maxLength={500} value={draft.proof} onChange={e=>patch('proof',e.target.value)}/></label>
   <div className="ob-cost-submit"><button type="submit" className="primary">{busy?'저장 중…':'비용 근거 저장'}</button></div>
  </fieldset></form>}
  {error&&<p role="status">{error}</p>}
  </details>
 </>;
}
