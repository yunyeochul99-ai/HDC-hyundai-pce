const prefix='[PDM-FOLLOWUP]';
const decisions=['관찰 지속','정밀점검','계획정비 검토'] as const;
type FollowUp={location:string;observedAt:string;load:string;evidence:string;decision:string;nextAction:string;recheck:string};
const empty:FollowUp={location:'',observedAt:'',load:'',evidence:'',decision:'',nextAction:'',recheck:''};
export const isPriorityFollowUp=(note:string)=>note.split('\n').includes('[PDM:cement-transfer-priority]');
export const followUpMemo=(note:string)=>note.split('\n').filter(line=>!line.startsWith(prefix)).join('\n');
export function readFollowUp(note:string):FollowUp{
 const line=note.split('\n').find(part=>part.startsWith(prefix));
 try{
  const parsed=JSON.parse(line?.slice(prefix.length)||'{}');
  const result={...empty};
  for(const key of Object.keys(empty) as (keyof FollowUp)[])if(typeof parsed?.[key]==='string')result[key]=parsed[key];
  if(!decisions.some(decision=>decision===result.decision))result.decision='';
  return result;
 }catch{return {...empty};}
}
export function saveFollowUp(memo:string,value:FollowUp){
 return followUpMemo(memo)+'\n'+prefix+JSON.stringify(value);
}
export default function PriorityFollowUp({note,onChange}:{note:string;onChange:(note:string)=>void}){
 const value=readFollowUp(note);
 const update=(key:keyof FollowUp,text:string)=>onChange(saveFollowUp(note,{...value,[key]:text}));
 return <fieldset className="fft-limit"><legend>시멘트 엘리베이터 현장 확인 및 조치</legend>
  <div className="form-grid">
   <label>이상음 위치<input value={value.location} maxLength={100} onChange={event=>update('location',event.target.value)}/></label>
   <label>발생 시각 (한국시간)<input type="datetime-local" value={value.observedAt} onChange={event=>update('observedAt',event.target.value)}/></label>
   <label>운전 상태·부하<input value={value.load} maxLength={100} onChange={event=>update('load',event.target.value)}/></label>
   <label>확인 근거·녹음 출처<input value={value.evidence} maxLength={160} onChange={event=>update('evidence',event.target.value)}/></label>
   <label>조치 결정<select value={value.decision} onChange={event=>update('decision',event.target.value)}><option value="">결정 대기</option>{decisions.map(decision=><option key={decision}>{decision}</option>)}</select></label>
   <label>다음 조치<input value={value.nextAction} maxLength={160} onChange={event=>update('nextAction',event.target.value)}/></label>
   <label>조치 후 재확인<input value={value.recheck} maxLength={160} onChange={event=>update('recheck',event.target.value)} placeholder="재확인 날짜·조건·재발 여부"/></label>
  </div>
  <p>담당자와 기한은 작업 양식에서 지정하세요. 사진은 아래에 첨부하고, 녹음은 저장 위치를 적으세요.</p>
 </fieldset>;
}
