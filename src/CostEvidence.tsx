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
 return <article className="ob-metric realized"><small>실제 비용 전후 비교</small>
  <strong>{!isOwner?'공장장 보고용':loading?'조회 중':error&&!shown.length?'조회·입력 확인 필요':shown.length?shown.filter(r=>net(r)>0).length+'건 절감 확인':'검증 자료 미등록'}</strong>
  <p>동일 물량·범위의 실제 비용과 실행비, 공장장 확인 근거가 있는 건만 표시합니다. 건별 금액은 중복 여부가 확인되기 전 합산하지 않습니다.</p>
  {shown[0]&&<p><strong>{fmt(net(shown[0]))}</strong><br/>최근 확인 1건 · {eligible.find(e=>e.id===shown[0].record_id)?.title}</p>}
  {!!shown.length&&<details><summary>건별 전후 비용과 근거</summary>{shown.map(r=><div key={r.id}><button className="text-btn" type="button" onClick={()=>onRecord(r.record_id)}>{eligible.find(e=>e.id===r.record_id)?.title} ↗</button><p><b>{fmt(net(r))}</b> · {won(r.before_won)} → {won(r.after_won)} · 실행비 {won(r.implementation_won)}</p><p>{r.verified_on} · {r.basis} · {r.evidence}</p></div>)}</details>}
  {isOwner&&<button className="secondary" type="button" onClick={()=>setOpen(!open)}>{open?'입력 닫기':'검증 비용 근거 등록'}</button>}
  {isOwner&&open&&<form onSubmit={save}><fieldset disabled={busy}><legend>실제 비용 비교 · 공장장 확인</legend>
   <label>완료 작업<select required value={id} onChange={e=>choose(e.target.value)}><option value="">선택</option>{eligible.map(r=><option key={r.id} value={r.id}>{r.title}</option>)}</select></label>
   <label>확인일<input type="date" required max={today} value={draft.date} onChange={e=>patch('date',e.target.value)}/></label>
   {([['before','개선 전 실제 비용 (원)'],['after','개선 후 실제 비용 (원, 실행비 제외)'],['implementation','일회 실행비 (원, 없으면 0)']] as const).map(([k,t])=><label key={k}>{t}<input type="number" required min={0} max={1000000000000} step={1} value={draft[k]} onChange={e=>patch(k,e.target.value)}/></label>)}
   <label>비교 범위·동일 물량·기간<input required minLength={10} maxLength={300} value={draft.basis} onChange={e=>patch('basis',e.target.value)}/></label>
   <label>확인 근거 (전후 전표·원장 번호 등)<textarea required minLength={10} maxLength={500} value={draft.proof} onChange={e=>patch('proof',e.target.value)}/></label>
   <button type="submit" className="primary">{busy?'저장 중…':'비용 근거 서버에 저장'}</button>
  </fieldset></form>}
  {error&&<p role="status">{error}</p>}
 </article>;
}
