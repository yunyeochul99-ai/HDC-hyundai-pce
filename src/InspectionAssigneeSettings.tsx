import {useEffect,useState,type FormEvent} from 'react';
import {readableError,supabase,type Profile} from './backend';

export type AssigneePreferences={defaultId:string|null;overrides:Record<string,string>};
export async function getAssigneePreferences(admin=false){
 const {data,error}=await supabase.rpc('hdc_v2_inspection_assignee_preferences',{p_admin:admin});
 if(error)throw Error(readableError(error));
 return data as AssigneePreferences|null;
}

export default function InspectionAssigneeSettings({profiles}:{profiles:Profile[]}){
 const [settings,setSettings]=useState<AssigneePreferences|null>(null);
 const [requester,setRequester]=useState('');
 const [assignee,setAssignee]=useState('');
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const approved=profiles.filter(profile=>profile.approved);
 const name=(id:string|null)=>approved.find(profile=>profile.id===id)?.display_name||'미지정';
 useEffect(()=>{
  let mounted=true;
  void getAssigneePreferences(true).then(value=>{if(mounted)setSettings(value);}).catch(()=>{if(mounted)setMessage('담당자 설정을 불러오지 못했습니다.');});
  return ()=>{mounted=false;};
 },[]);
 async function save(event:FormEvent){
  event.preventDefault();
  if(!requester||busy)return;
  setBusy(true);setMessage('');
  try{
   const {error}=await supabase.rpc('hdc_v2_inspection_assignee_set',{p_requester:requester,p_assignee:assignee||null});
   if(error)throw Error(readableError(error));
   setSettings(await getAssigneePreferences(true));
   setMessage('사용자별 점검 담당자 설정을 저장했습니다.');
  }catch(error){setMessage(error instanceof Error?error.message:'설정 저장에 실패했습니다.');}
  finally{setBusy(false);}
 }
 return <section><h3>사용자별 기본 점검 담당자</h3><p>공통 기본값 {settings?name(settings.defaultId):'조회 중'}. 설정은 신규 이상 접수 양식에 적용됩니다.</p>
  {settings&&<form onSubmit={save}>
   <label>접수 사용자<select required value={requester} disabled={busy} onChange={event=>{const id=event.target.value;setRequester(id);setAssignee(settings.overrides[id]||'');setMessage('');}}><option value="">사용자 선택</option>{approved.map(profile=><option key={profile.id} value={profile.id}>{profile.display_name||'이름 미등록'} ({profile.id.slice(0,8)})</option>)}</select></label>
   <label>기본 점검 담당자<select value={assignee} disabled={!requester||busy} onChange={event=>setAssignee(event.target.value)}><option value="">공통 기본값 사용</option>{approved.map(profile=><option key={profile.id} value={profile.id}>{profile.display_name||'이름 미등록'} ({profile.id.slice(0,8)})</option>)}</select></label>
   <button className="auth-primary" type="submit" disabled={!requester||busy}>{busy?'저장 중…':'담당자 설정 저장'}</button>
  </form>}
  {message&&<p role="status">{message}</p>}
 </section>;
}
