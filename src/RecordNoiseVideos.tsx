import {useEffect,useRef,useState,type FormEvent} from 'react';
import {readableError,supabase} from './backend';

const bucket='hdc-v2-noise-videos';
const maxSize=20*1024*1024;
const formats:Record<string,{extension:string;mime:string}>={
 mp4:{extension:'mp4',mime:'video/mp4'},
 mov:{extension:'mov',mime:'video/quicktime'},
 webm:{extension:'webm',mime:'video/webm'},
};
async function videoAttachmentId(file:File,stage:string){
 const bytes=new Uint8Array(await file.arrayBuffer());
 const payload=new Uint8Array(bytes.length+1);
 payload.set(bytes);
 payload[bytes.length]=stage==='after'?1:0;
 const digest=await crypto.subtle.digest('SHA-256',payload);
 const hex=Array.from(new Uint8Array(digest).slice(0,16),byte=>byte.toString(16).padStart(2,'0')).join('');
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}

type Video={object_path:string;location:string;operating_state:string;stage:'before'|'after';recorded_at:string};

function Playback({video,index,recent,disabled,onDelete}:{video:Video;index:number;recent:boolean;disabled:boolean;onDelete?:()=>Promise<void>}){
 const [url,setUrl]=useState('');
 const [confirmDelete,setConfirmDelete]=useState(false);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const savedAt=new Date(video.recorded_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
 async function deleteVideo(){
  if(!onDelete||busy||disabled)return;
  setBusy(true);setError('');
  try{await onDelete();}
  catch(e){setError(e instanceof Error?e.message:'영상 삭제에 실패했습니다.');}
  finally{setBusy(false);}
 }
 async function play(){
  setBusy(true);setError('');
  try{
   const result=await supabase.storage.from(bucket).createSignedUrl(video.object_path,600);
   if(result.error||!result.data?.signedUrl)throw Error(readableError(result.error));
   setUrl(result.data.signedUrl);
  }catch(e){setError(e instanceof Error?e.message:'영상을 열 수 없습니다.');}
  finally{setBusy(false);}
 }
 return <article className="record-photo-fields" style={{padding:12,marginBlock:8,border:'1px solid #d6e1e4',borderRadius:8}}>
  <h5>영상 {index+1}{recent?' · 방금 저장':''}</h5>
  <p><strong>발생 위치</strong> · {video.location||'미입력'}<br/>
   <strong>운전 상태</strong> · {video.operating_state||'미입력'}<br/>
   <strong>저장 시각</strong> · {savedAt}</p>
  {url?<video src={url} controls playsInline preload="metadata" style={{width:'100%',maxHeight:360}} onError={()=>{setUrl('');setError('영상을 재생할 수 없습니다. 다시 열거나 브라우저에서 지원하는 형식을 확인하세요.');}}/>:
   <button type="button" className="secondary" disabled={busy} onClick={()=>void play()}>{busy?'영상을 여는 중…':'소음 영상 재생'}</button>}
  {onDelete&&(confirmDelete?<div role="group" aria-label={`영상 ${index+1} 삭제 확인`}>
   <p>{savedAt}에 저장한 영상 {index+1}을 영구 삭제합니다.</p>
   <button type="button" className="secondary" disabled={busy||disabled} onClick={()=>setConfirmDelete(false)}>취소</button>
   <button type="button" className="danger-button" disabled={busy||disabled} onClick={()=>void deleteVideo()}>영상 삭제 확인</button>
  </div>:<button type="button" className="secondary" disabled={busy||disabled} onClick={()=>setConfirmDelete(true)}>영상 {index+1} 삭제</button>)}
  {error&&<p role="alert">{error}</p>}
 </article>;
}

export default function RecordNoiseVideos({recordId,canAdd=false,disabled=false}:{recordId?:string;canAdd?:boolean;disabled?:boolean}){
 const [videos,setVideos]=useState<Video[]>([]);
 const [file,setFile]=useState<File|null>(null);
 const [location,setLocation]=useState('');
 const [operatingState,setOperatingState]=useState('');
 const [stage,setStage]=useState('before');
 const [error,setError]=useState('');
 const [status,setStatus]=useState('');
 const [recentPath,setRecentPath]=useState('');
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(!!recordId);
 const input=useRef<HTMLInputElement>(null);
 const lock=useRef(false);
 async function read(){
  const result=await supabase.rpc('hdc_v2_noise_videos',{p_record_id:recordId});
  if(result.error)throw Error(readableError(result.error));
  return (result.data||[]) as Video[];
 }
 useEffect(()=>{
  if(!recordId)return;
  let active=true;
  void read().then(data=>{if(active)setVideos(data);}).catch(e=>{if(active)setError(e.message);})
   .finally(()=>{if(active)setLoading(false);});
  return ()=>{active=false;};
 },[recordId]);
 async function removeVideo(video:Video){
  if(lock.current)throw Error('다른 영상 작업이 진행 중입니다.');
  lock.current=true;setBusy(true);
  try{
   const result=await supabase.storage.from(bucket).remove([video.object_path]);
   if(result.error)throw Error(readableError(result.error));
   const remaining=await read();
   setVideos(remaining);
   if(remaining.some(item=>item.object_path===video.object_path))throw Error('영상을 삭제할 권한이 없습니다.');
   setStatus('선택한 영상을 삭제했습니다.');
  }finally{lock.current=false;setBusy(false);}
 }
 async function upload(event:FormEvent){
  event.preventDefault();event.stopPropagation();
  if(!recordId||lock.current||!file||!location.trim()||!operatingState.trim())return;
  const format=formats[file.name.split('.').pop()?.toLowerCase()||''];
  if(!format||!file.size||file.size>maxSize){setError('MP4·MOV·WebM 영상 파일을 20MB 이하로 선택하세요.');return;}
  lock.current=true;setBusy(true);setError('');setStatus('');
  try{
   const attachmentId=await videoAttachmentId(file,stage);
   const path=recordId+'/'+attachmentId+'.'+format.extension;
   const alreadySaved=(items:Video[])=>items.some(item=>item.object_path.slice(0,item.object_path.lastIndexOf('.'))===recordId+'/'+attachmentId);
   const existing=await read();
   if(alreadySaved(existing)){
    setVideos(existing);
    throw Error('같은 파일이 이 보수 단계에 이미 저장되어 있습니다. 위 영상 목록을 확인하세요.');
   }
   const result=await supabase.storage.from(bucket).upload(path,file,{
    contentType:format.mime,cacheControl:'0',
    metadata:{location:location.trim(),operatingState:operatingState.trim(),stage},
   });
   if(result.error){
    const latest=await read();
    if(alreadySaved(latest)){
     setVideos(latest);
     throw Error('같은 파일이 이 보수 단계에 이미 저장되어 있습니다. 위 영상 목록을 확인하세요.');
    }
    throw Error(readableError(result.error));
   }
   setRecentPath(result.data.path);
   setFile(null);setLocation('');setOperatingState('');
   if(input.current)input.current.value='';
   try{
    setVideos(await read());
    setStatus('영상과 입력 내용을 저장했습니다. 위의 저장된 영상에서 확인할 수 있습니다.');
   }catch{
    setStatus('영상은 저장됐습니다. 목록을 새로고침해 발생 위치와 운전 상태를 확인하세요.');
   }
  }catch(e){setError(e instanceof Error?e.message:'영상 저장 결과를 확인할 수 없습니다.');}
  finally{lock.current=false;setBusy(false);}
 }
 return <section className="card record-photos" aria-label="이상 소음 영상">
  <h3>이상 소음 영상</h3>
  {!recordId&&<p>작업 기록을 먼저 서버에 저장한 뒤 영상을 추가할 수 있습니다.</p>}
  {loading&&<p>영상을 불러오는 중…</p>}
  {recordId&&!loading&&!videos.length&&!error&&<p>등록된 영상이 없습니다.</p>}
  {(['before','after'] as const).map(phase=>{
   const clips=videos.filter(video=>video.stage===phase);
   return clips.length>0&&<section key={phase}>
    <h4>{phase==='before'?'보수 전':'보수 후'} · {clips.length}건</h4>
    {clips.map((video,index)=><Playback key={video.object_path} video={video} index={index} recent={video.object_path===recentPath} disabled={busy||disabled} onDelete={canAdd?()=>removeVideo(video):undefined}/>)}
   </section>;
  })}
  {status&&<p role="status">{status}</p>}
  {recordId&&canAdd&&<fieldset disabled={disabled||busy||loading}>
   <legend>새 이상 소음 영상 추가</legend>
   <p className="footnote">발생 위치와 운전 상태는 영상 파일과 함께 ‘영상 저장’을 누르면 등록됩니다.</p>
   <label>보수 단계<select value={stage} onChange={e=>setStage(e.target.value)}><option value="before">보수 전</option><option value="after">보수 후</option></select></label>
   <label>발생 위치<input value={location} maxLength={120} placeholder="예: 시멘트 엘리베이터 상부 구동부" onChange={e=>setLocation(e.target.value)}/></label>
   <label>운전 상태<input value={operatingState} maxLength={240} placeholder="예: 무부하 기동 직후" onChange={e=>setOperatingState(e.target.value)}/></label>
   <label>영상 파일<input ref={input} type="file" accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm" onChange={e=>setFile(e.currentTarget.files?.[0]||null)}/></label>
   <p className="footnote">MP4 · MOV · WebM / 최대 20MB. 재생 호환성을 위해 MP4를 권장합니다.</p>
   <button type="button" className="secondary" disabled={!file||!location.trim()||!operatingState.trim()} onClick={e=>void upload(e)}>{busy?'영상 저장 중…':'영상 저장'}</button>
  </fieldset>}
  {error&&<p className="error-msg" role="alert">{error}</p>}
 </section>;
}
