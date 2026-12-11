import {useEffect,useRef,useState,type ChangeEvent} from 'react';
import {supabase} from './backend';

const peakAssetId='peak-6.85g.jpg';
const bucket='hdc-v2-fft-session-files';
type Asset={id:string;name:string;label:string;mime:string;accept:string};
type Session={id:string;title:string;notes:string[];assets:Asset[]};

function SessionFile({prefix,asset,available,isOwner,onUploaded}:{prefix:string;asset:Asset;available:boolean;isOwner:boolean;onUploaded:()=>void}){
 const [url,setUrl]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const path=prefix+'/'+asset.id;
 const media=asset.mime==='video/mp4'||asset.mime==='image/jpeg';
 useEffect(()=>{
  if(asset.id!==peakAssetId||!available)return;
  let active=true;
  void supabase.storage.from(bucket).createSignedUrl(path,1800).then(({data,error})=>{
   if(!active)return;
   if(error||!data?.signedUrl){setError('확대 그래프를 불러오지 못했습니다.');return;}
   setUrl(data.signedUrl);
  },()=>{if(active)setError('확대 그래프를 불러오지 못했습니다.');});
  return ()=>{active=false;};
 },[asset.id,available,path]);

 async function open(){
  setBusy(true);setError('');
  try{
   const storage=supabase.storage.from(bucket);
   if(media){
    const {data,error}=await storage.createSignedUrl(path,1800);
    if(error||!data?.signedUrl)throw error??Error('파일 주소 조회 실패');
    setUrl(data.signedUrl);
    return;
   }
   const {data,error}=await storage.download(path);
   if(error||!data?.size)throw error??Error('파일이 비어 있습니다.');
   const objectUrl=URL.createObjectURL(data);
   const link=document.createElement('a');
   link.href=objectUrl;
   link.download=asset.name;
   document.body.append(link);
   try{link.click();}
   finally{link.remove();window.setTimeout(()=>URL.revokeObjectURL(objectUrl),60000);}
  }catch{setError('파일을 열지 못했습니다. 다시 시도해 주세요.');}
  finally{setBusy(false);}
 }
 async function upload(e:ChangeEvent<HTMLInputElement>){
  const file=e.target.files?.[0];e.target.value='';
  if(!isOwner||available||busy||!file)return;
  if(!file.size||file.size>20*1024*1024||!asset.accept.split(',').some(ext=>file.name.toLowerCase().endsWith(ext.toLowerCase()))){
   setError('해당 형식의 20MB 이하 파일을 선택해 주세요.');return;
  }
  setBusy(true);setError('');
  try{
   const {error}=await supabase.storage.from(bucket).upload(path,file,{contentType:asset.mime,upsert:false});
   if(error)throw error;
   onUploaded();
  }catch(error){setError(error instanceof Error?error.message:'파일을 저장하지 못했습니다.');}
  finally{setBusy(false);}
 }
 return <div className="fft-video-card">
  <b>{asset.label}</b><small style={{display:'block',overflowWrap:'anywhere'}}>{asset.name}</small>
  {available&&!url&&<button type="button" className="secondary" disabled={busy} onClick={()=>void open()}>{asset.label} {media?'열기':'내려받기'}</button>}
  {!available&&(isOwner?<label>{asset.label} 등록<input aria-label={asset.label+' 등록'} type="file" accept={asset.accept} disabled={busy} onChange={event=>void upload(event)}/></label>:<small>파일 준비 중</small>)}
  {url&&asset.mime==='video/mp4'&&<video controls playsInline preload="metadata" src={url} aria-label={asset.label}/>}
  {url&&asset.mime==='image/jpeg'&&<img src={url} alt={asset.label} style={{maxWidth:'100%'}}/>}
  {busy&&<small role="status">처리 중…</small>}
  {error&&<p role="alert">{error}</p>}
 </div>;
}

function MeasurementSession({session,isOwner}:{session:Session;isOwner:boolean}){
 const prefix=session.id;
 const [available,setAvailable]=useState<string[]|null>(null);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
  let active=true;
  void supabase.storage.from(bucket).list(prefix,{limit:20}).then(({data,error})=>{
   if(!active)return;
   if(error){setFailed(true);return;}
   setAvailable((data??[]).map(file=>file.name));
  });
  return ()=>{active=false;};
 },[prefix]);
 const peak=session.assets.find(asset=>asset.id===peakAssetId);
 const peakSection=useRef<HTMLElement>(null);
 useEffect(()=>{
  if(!peak||!peakSection.current||new URLSearchParams(window.location.search).get('fft')!=='peak')return;
  peakSection.current.focus({preventScroll:true});
  peakSection.current.scrollIntoView({block:'start'});
  const url=new URL(window.location.href);
  url.searchParams.delete('fft');
  window.history.replaceState(window.history.state,'',url);
 },[peak,available]);
 const renderFile=(asset:Asset)=><SessionFile key={asset.id} prefix={prefix} asset={asset} available={available?.includes(asset.id)===true} isOwner={isOwner}
  onUploaded={()=>setAvailable(previous=>[...(previous??[]),asset.id])}/>;
 return <section className="card" aria-label={session.title}>
  <h3>{session.title}</h3>
  {session.notes.map(note=><p key={note}>{note}</p>)}
  {failed?<p role="alert">서버 첨부 목록을 조회하지 못했습니다.</p>:available===null?<p role="status">서버 첨부 확인 중…</p>:<>
   {peak&&<section ref={peakSection} className="fft-limit" tabIndex={-1} aria-label="최대 가속도 구간" style={{scrollMarginTop:96}}>
    <h4>최대 가속도 구간</h4>
    <p>로거가 표시한 최대값은 한국시간 14:48:03.750의 벡터합 6.85 g입니다. 저장된 원본에는 바로 앞 14:48:02.750에도 같은 값이 있습니다.</p>
    {renderFile(peak)}
   </section>}
   <div className="fft-video-grid">{session.assets.filter(asset=>asset!==peak).map(renderFile)}</div>
  </>}
 </section>;
}

export default function CementMeasurementSessions({isOwner}:{isOwner:boolean}){
 const [sessions,setSessions]=useState<Session[]>([]);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
  let active=true;
  void supabase.from('hdc_v2_fft_sessions').select('id,title,notes,assets').like('id','cement-elevator/%').order('id',{ascending:false})
   .then(({data,error})=>{
    if(!active)return;
    if(error){setFailed(true);return;}
    setSessions(data??[]);
   });
  return ()=>{active=false;};
 },[]);
 return failed?<p role="alert">추가 측정 기록을 조회하지 못했습니다.</p>:<>{sessions.map(session=><MeasurementSession key={session.id} session={session} isOwner={isOwner}/>)}</>;
}
