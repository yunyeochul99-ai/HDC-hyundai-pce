import {useState} from 'react';
import {readableError,supabase} from './backend';

const labels={issue:'주요 이슈',preventive:'예방정비 접수',repair:'수리 접수'} as const;
type Route=keyof typeof labels;
type WorkRoute=Exclude<Route,'issue'>;
export type InterviewWorkDraft={id:string;route:WorkRoute;title:string;note:string;day:string};
export type InterviewFollowUpActions={
 openIssue:(id:string)=>void;
 openWork:(draft:InterviewWorkDraft)=>void;
};

function recommend(note:string):Route|''{
 if(/(?:수리|체결|교체|복구|작동\s*점검)\s*완료/.test(note))return '';
 if(/(?:고장|정지|작동\s*불가|수리)\s*(?:가|은|는|이)?\s*(?:아님|없|않|불필요)/.test(note))return 'issue';
 if(/작동\s*불가|동작\s*불가|가동\s*중단|소손|파손|수리\s*필요/.test(note))return 'repair';
 if(/예방\s*(?:점검|정비|교체)|계획\s*(?:정비|교체)|마모\s*(?:진행|추세)|주기\s*점검/.test(note))return 'preventive';
 return /우천|뭉침|낙하|쌓임|관찰|이상음|이상\s*소음|누유/.test(note)?'issue':'';
}

async function sourceId(day:string,role:string,item:string){
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(`interview-follow-up:${day}:${role}:${item}`))).slice(0,16);
 bytes[6]=(bytes[6]&15)|128;
 bytes[8]=(bytes[8]&63)|128;
 const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}

export default function InterviewFollowUp({actions,day,role,item,section,label,note}:{
 actions:InterviewFollowUpActions;day:string;role:string;item:string;section:string;label:string;note:string;
}){
 const [choice,setChoice]=useState<Route|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const suggested=recommend(note);
 const route=choice??suggested;

 async function proceed(){
  if(!route||busy)return;
  setBusy(true);setError('');
  try{
   const id=await sourceId(day,role,item);
   const title=`[${section}] ${note.split(/\r?\n/)[0].trim().slice(0,120)}`;
   const content=`출처: ${day} 기전팀 일일 인터뷰 점검 · ${section} · ${label}\n\n${note}`;
   if(route!=='issue'){
    actions.openWork({id,route,title,note:content,day});return;
   }
   async function findIssue(){
    const result=await supabase.from('hdc_v2_major_issues').select('id').eq('id',id).maybeSingle();
    if(result.error)throw Error(readableError(result.error));
    return result.data;
   }
   if(!await findIssue()){
    const result=await supabase.rpc('hdc_v2_major_issue_save',{p_record:{id,title,content},p_expected_version:0});
    if(result.error&&!await findIssue())throw Error(readableError(result.error));
   }
   actions.openIssue(id);
  }catch(e){setError(e instanceof Error?e.message:'후속 처리 결과를 확인하세요.');}
  finally{setBusy(false);}
 }

 return <div className="button-row">
  <label>후속 분류
   <select value={route} disabled={busy} onChange={e=>setChoice(e.target.value as Route)}>
    <option value="">분류 확인 필요</option>
    {Object.entries(labels).map(([key,value])=><option key={key} value={key}>{value}</option>)}
   </select>
  </label>
  <small>{suggested?`자동 분류 제안 · ${labels[suggested]}`:'기존 수리 이력과 현장 조치 필요 여부를 먼저 확인하세요.'}</small>
  <button type="button" className="secondary" disabled={!route||busy} onClick={()=>void proceed()}>
   {route==='issue'?'주요 이슈로 등록·열기':route?'접수 초안 열기':'분류 선택'}
  </button>
  {error&&<p role="alert">{error}</p>}
 </div>;
}
