import DashboardDisclosure from './DashboardDisclosure';
import {useEffect,useRef,useState} from 'react';
import {supabase,readableError} from './backend';
import './major-issues.css';
type Pt=[number,number];type Stroke=Pt[];
export type Issue={id:string;title:string;content:string;sketch:Stroke[];photos:string[];audio_data?:string;author_id:string;author_name:string;version:number;created_at:string;updated_at:string};
export type RepairIntake={equipmentId:string;urgent:boolean};
type Speech={lang:string;continuous:boolean;interimResults:boolean;onresult:((e:{resultIndex:number;results:ArrayLike<{isFinal:boolean;0:{transcript:string}}>})=>void)|null;onerror:(()=>void)|null;onend:(()=>void)|null;start:()=>void;stop:()=>void};
const uid=()=>crypto.randomUUID(),when=(s:string)=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'}).format(new Date(s)),sig=(r:Issue)=>JSON.stringify([r.title,r.content,r.sketch,r.photos]);
export default function MajorIssues({initialIssueId,userId,userName,isOwner,equipment,repairStatus,onRepair,onCancelRepair}:{initialIssueId?:string;userId:string;userName:string;isOwner:boolean;equipment:{id:string;name:string}[];repairStatus:(id:string)=>string;onRepair:(issue:Issue,intake:RepairIntake)=>Promise<void>;onCancelRepair:(id:string)=>void}){
 const [rows,S]=useState<Issue[]>([]),[record,R]=useState<Issue|null>(null),[saved,V]=useState<Issue|null>(null),[edit,E]=useState(false),[loading,L]=useState(true),[saving,B]=useState(false),[voice,Q]=useState(false),[recording,Rec]=useState(false),[error,H]=useState(''),[search,F]=useState('');
 const [intake,setIntake]=useState<RepairIntake>({equipmentId:'',urgent:false});
 const [bottleneck,setBottleneck]=useState('');
 const [productionImpact,setProductionImpact]=useState('');
 const [bottleneckDetail,setBottleneckDetail]=useState('');
 const urgentWording=bottleneckDetail.split(/[.!?。\n]/).some(line=>
  /긴급하다|긴급합니다|긴급(?:한)?\s*(?:수리|정비|조치)(?:가)?\s*필요/.test(line)&&
  !/긴급[^\n]*(?:않|아니|없|불필요)/.test(line));
 const urgent=intake.urgent||productionImpact==='긴급하다'||urgentWording;
 const saveLock=useRef(false);
 const photoLock=useRef(false);
 const [preparingPhotos,setPreparingPhotos]=useState(false);
 const [photoError,setPhotoError]=useState('');
 const rec=useRef<Speech|null>(null),media=useRef<MediaRecorder|null>(null),audioChunks=useRef<Blob[]>([]),audioTimer=useRef<number|undefined>(undefined),drawing=useRef(false),svg=useRef<SVGSVGElement>(null),dirty=!!record&&(!saved||sig(record)!==sig(saved)),canEdit=!!record&&(isOwner||record.author_id===userId);
 async function refresh(){L(true);H('');try{const {data,error}=await supabase.from('hdc_v2_major_issues').select('id,title,content,sketch,author_id,author_name,version,created_at,updated_at').order('updated_at',{ascending:false});if(error)throw Error(readableError(error));const list=(data||[]) as Issue[];S(list);const initial=list.find(row=>row.id===initialIssueId);if(initial)void open(initial);}catch(e){H(e instanceof Error?e.message:'이슈 기록을 불러오지 못했습니다.');}finally{L(false);}}
 useEffect(()=>{void refresh();return()=>{rec.current?.stop();media.current?.stop();if(audioTimer.current)window.clearTimeout(audioTimer.current);};},[]);
 function resetIntake(){
  setIntake({equipmentId:'',urgent:false});
  setBottleneck('');setProductionImpact('');setBottleneckDetail('');
 }
 function newIssue(){if(saveLock.current||photoLock.current)return;setPhotoError('');if(dirty&&!confirm('저장하지 않은 내용을 버리고 새 이슈를 작성할까요?'))return;resetIntake();const now=new Date().toISOString();const r:Issue={id:uid(),title:'',content:'',sketch:[],photos:[],audio_data:'',author_id:userId,author_name:userName,version:0,created_at:now,updated_at:now};R(r);V(null);E(true);H('');}
 async function open(r:Issue){if(saveLock.current||photoLock.current)return;setPhotoError('');if(dirty&&!confirm('저장하지 않은 내용을 버리고 다른 이슈를 열까요?'))return;resetIntake();R({...r,audio_data:'',photos:[]});V({...r,audio_data:'',photos:[]});E(false);H('');if(r.audio_data!==undefined&&r.photos!==undefined)return;const {data,error}=await supabase.from('hdc_v2_major_issues').select('audio_data,photos').eq('id',r.id).maybeSingle();if(error){H(readableError(error));return;}if(data){R(x=>x?.id===r.id?{...x,audio_data:data.audio_data||'',photos:data.photos||[]}:x);V(x=>x?.id===r.id?{...x,audio_data:data.audio_data||'',photos:data.photos||[]}:x);}}
 function patch(p:Partial<Issue>){R(r=>r?{...r,...p}:r);}
 async function save(repairOnly=false){
  if(!record||saveLock.current||photoLock.current)return;
  if(!record.title.trim()){H('제목을 입력하세요.');return;}
  if(urgent&&!intake.equipmentId&&!repairStatus(record.id)){H('긴급 수리 대상 설비를 선택하세요.');return;}
  saveLock.current=true;B(true);H('');
  let issueSaved=repairOnly;
  try{
   let r=record;
   if(!repairOnly){
    const answers=[
     bottleneck&&'병목 여부: '+bottleneck,
     productionImpact&&'생산량 영향: '+productionImpact,
     bottleneckDetail.trim()&&'병목 상황: '+bottleneckDetail.trim(),
    ].filter(Boolean).join('\n');
    const content=[record.content.trim(),answers].filter(Boolean).join('\n');
    if(content.length>12000)throw Error('이슈 내용과 병목 답변을 합해 12,000자까지 저장할 수 있습니다.');
    const {data,error}=await supabase.rpc('hdc_v2_major_issue_save',{p_record:{...record,content},p_expected_version:record.version});
    if(error)throw Error(readableError(error));
    r=data as Issue;
    S(xs=>[{...r,audio_data:undefined,photos:undefined as unknown as string[]},...xs.filter(x=>x.id!==r.id)].sort((a,b)=>b.updated_at.localeCompare(a.updated_at)));
    R(r);V(r);E(false);issueSaved=true;
   }
   if(intake.equipmentId&&!repairStatus(r.id))await onRepair(r,{...intake,urgent});
   resetIntake();
  }catch(e){
   H((issueSaved?'이슈는 저장됐습니다. 수리 접수 재시도: ':'')+(e instanceof Error?e.message:'저장 결과를 확인한 뒤 다시 시도하세요.'));
  }finally{saveLock.current=false;B(false);}
 }
 function appendVoice(text:string){R(r=>r?{...r,content:(r.content?r.content+'\n':'')+text}:r);}
 function dictation(){if(voice){rec.current?.stop();Q(false);return;}const w=window as unknown as {SpeechRecognition?:new()=>Speech;webkitSpeechRecognition?:new()=>Speech};const C=w.SpeechRecognition||w.webkitSpeechRecognition;if(!C){H('이 브라우저는 음성 입력을 지원하지 않습니다. Chrome 또는 Edge를 사용하세요.');return;}const r=new C();r.lang='ko-KR';r.continuous=true;r.interimResults=false;r.onresult=e=>{for(let i=e.resultIndex;i<e.results.length;i++)if(e.results[i].isFinal)appendVoice(e.results[i][0].transcript);};r.onerror=()=>{Q(false);H('마이크 권한을 확인하세요.');};r.onend=()=>Q(false);rec.current=r;H('');Q(true);r.start();}
 function stopAudio(){if(media.current&&media.current.state!=='inactive')media.current.stop();if(audioTimer.current)window.clearTimeout(audioTimer.current);}
 async function recordAudio(){if(recording){stopAudio();return;}if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){H('이 브라우저에서는 음성 녹음을 지원하지 않습니다.');return;}try{H('');const stream=await navigator.mediaDevices.getUserMedia({audio:true});const mime=MediaRecorder.isTypeSupported('audio/webm;codecs=opus')?'audio/webm;codecs=opus':MediaRecorder.isTypeSupported('audio/mp4')?'audio/mp4':'';const m=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);audioChunks.current=[];m.ondataavailable=e=>{if(e.data.size)audioChunks.current.push(e.data);};m.onstop=()=>{stream.getTracks().forEach(t=>t.stop());Rec(false);const rawType=m.mimeType||'audio/webm';const safeType=rawType.includes('ogg')?'audio/ogg':rawType.includes('mp4')?'audio/mp4':rawType.includes('wav')?'audio/wav':'audio/webm';const blob=new Blob(audioChunks.current,{type:safeType});if(blob.size>125000){H('녹음이 저장 용량을 초과했습니다. 20초 이내로 다시 녹음하세요.');return;}if(!blob.size){H('녹음된 음성이 없습니다. 다시 시도하세요.');return;}const reader=new FileReader();reader.onload=()=>patch({audio_data:String(reader.result||'')});reader.onerror=()=>H('음성 녹음 파일을 읽지 못했습니다.');reader.readAsDataURL(blob);};media.current=m;m.start();Rec(true);audioTimer.current=window.setTimeout(()=>{if(m.state==='recording')m.stop();},20000);}catch{Rec(false);H('마이크 권한을 허용한 뒤 다시 시도하세요.');}}
 async function compressPhoto(file:File):Promise<string>{
  const url=URL.createObjectURL(file);
  try{
   const image=new Image();
   image.src=url;
   await image.decode().catch(()=>{throw Error('이 사진을 열 수 없습니다. JPG, PNG 또는 WebP 파일을 선택하세요.');});
   const canvas=document.createElement('canvas');
   const ctx=canvas.getContext('2d',{alpha:false});
   if(!ctx)throw Error('사진 처리를 시작하지 못했습니다.');
   const initialScale=Math.min(1,1100/image.naturalWidth,850/image.naturalHeight);
   // The server permits 80,000 characters including the JPEG data URL prefix.
   const maxBytes=Math.floor((80000-'data:image/jpeg;base64,'.length)/4)*3;
   for(const ratio of [1,.82,.66,.5,.36,.25]){
    const scale=initialScale*ratio;
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    ctx.fillStyle='#fff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    for(const quality of [.75,.6,.48]){
     const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
     if(!blob||blob.size>maxBytes)continue;
     return await new Promise<string>((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(String(reader.result));
      reader.onerror=()=>reject(Error('사진 파일을 읽지 못했습니다.'));
      reader.readAsDataURL(blob);
     });
    }
   }
   throw Error('사진을 저장 가능한 크기로 줄이지 못했습니다.');
  }finally{URL.revokeObjectURL(url);}
 }
 async function addPhotos(files:File[]){
  if(!record||!files.length||photoLock.current||saveLock.current)return;
  if(record.photos.length+files.length>3){setPhotoError('이슈 한 건에 사진은 최대 3장까지 첨부할 수 있습니다.');return;}
  photoLock.current=true;setPreparingPhotos(true);setPhotoError('');
  try{
   const added:string[]=[];
   for(const file of files)added.push(await compressPhoto(file));
   R(current=>current?.id===record.id?{...current,photos:[...current.photos,...added]}:current);
  }catch(e){setPhotoError(e instanceof Error?e.message:'사진을 추가하지 못했습니다.');}
  finally{photoLock.current=false;setPreparingPhotos(false);}
 }
 function pos(e:React.PointerEvent<SVGSVGElement>):Pt{const b=svg.current!.getBoundingClientRect();return [Math.max(0,Math.min(1000,(e.clientX-b.left)/b.width*1000)),Math.max(0,Math.min(500,(e.clientY-b.top)/b.height*500))];}
 function start(e:React.PointerEvent<SVGSVGElement>){if(!edit)return;drawing.current=true;e.currentTarget.setPointerCapture(e.pointerId);patch({sketch:[...(record?.sketch||[]),[pos(e)]]});}
 function move(e:React.PointerEvent<SVGSVGElement>){if(!drawing.current||!record)return;const a=record.sketch.map(x=>x.slice()) as Stroke[];a[a.length-1].push(pos(e));patch({sketch:a});}
 const shown=rows.filter(x=>!search||[x.title,x.author_name,x.content].join(' ').toLowerCase().includes(search.toLowerCase()));
 return <section className="major-issues-root"><div className="major-screen">
  <div className="major-intro card"><div><span className="safety-eyebrow">MAJOR ISSUE NOTEBOOK</span><h2>주요 이슈사항</h2><p>현장 병목·반복 불량·대기·개선 아이디어를 작성자별로 기록합니다.</p></div><button className="secondary" disabled={loading} onClick={()=>void refresh()}>기록 새로고침</button></div>
  <div className="major-layout"><DashboardDisclosure label={'작성자별 이슈 · '+shown.length+'건'} open><aside className="major-list card"><div className="major-list-head"><div><h3>작성자별 이슈 · {shown.length}건</h3><small>최신 수정순</small></div><button className="primary" onClick={newIssue}>이슈 작성 +</button></div><input className="major-search" placeholder="제목·작성자·내용 검색" value={search} onChange={e=>F(e.target.value)}/>{loading?<p className="major-empty">불러오는 중…</p>:shown.map(r=><button className={'major-row '+(record?.id===r.id?'selected':'')} key={r.id} onClick={()=>open(r)}><b>{r.title}</b><span>{r.author_name||'작성자 미기재'} · {when(r.updated_at)}</span><small>{r.content||'내용 없음'}{r.sketch.length?' · 스케치':''}</small></button>)}{!loading&&!shown.length&&<p className="major-empty">저장된 이슈가 없습니다.</p>}</aside></DashboardDisclosure>
  <article className="major-editor card">{!record?<div className="major-empty"><h3>이슈를 선택하거나 작성하세요</h3><p>음성 입력은 글로 저장되고, 그림판에는 현장 스케치를 남길 수 있습니다.</p><button className="primary" onClick={newIssue}>주요 이슈 작성</button></div>:<><div className="major-editor-head"><div><span className="safety-eyebrow">{record.author_name||userName} · {record.version?'저장 기록':'새 기록'}</span>{edit?<input className="major-title" maxLength={180} placeholder="제목 (예: 상차 대기 병목)" value={record.title} onChange={e=>patch({title:e.target.value})}/>:<h2>{record.title}</h2>}<small>{record.version?'작성 '+when(record.created_at)+' · 수정 '+when(record.updated_at):'작성 중 · 서버 저장 후 공유됩니다.'}</small></div></div>
   <label className="major-body">관찰 내용·원인 추정·병목 상황·대기시간·개선 아이디어<textarea rows={8} maxLength={12000} disabled={!edit} placeholder="설비명·위치·발생 시각·병목 상황(예: 대체 설비 없음으로 철근 절단 중단)·임시조치를 기록하세요." value={record.content} onChange={e=>patch({content:e.target.value})}/></label>
   {edit&&<div className="major-voice"><button type="button" className="secondary" onClick={dictation}>{voice?'음성 입력 중지':'🎙 음성 받아쓰기'}</button><button type="button" className={recording?'danger-button':'secondary'} onClick={()=>void recordAudio()}>{recording?'● 녹음 중지':'● 녹음 파일 추가'}</button><small>음성 받아쓰기는 글로 변환되고, 녹음은 20초 음성 메모로 저장됩니다.</small></div>}
   <div className="major-photos"><div className="major-sketch-head"><b>현장 사진</b>{edit&&<label className="major-upload">{preparingPhotos?'사진 처리 중…':'사진 추가'}<input type="file" accept="image/*" multiple disabled={saving||preparingPhotos||record.photos.length>=3} onChange={e=>{const files=Array.from(e.currentTarget.files||[]);e.currentTarget.value='';void addPhotos(files);}}/></label>}</div>{photoError&&<p role="alert" className="error-msg">{photoError}</p>}{record.photos.length>0?<div className="major-photo-grid">{record.photos.map((src,i)=><figure key={i}><img src={src} alt={'현장 사진 '+(i+1)}/>{edit&&<button className="text-btn" onClick={()=>patch({photos:record.photos.filter((_,n)=>n!==i)})}>사진 삭제</button>}</figure>)}</div>:<small>사진 없이 스케치만 작성해도 됩니다. 사진은 자동 축소 후 저장됩니다.</small>}</div>
   {record.audio_data&&<div className="major-audio"><b>녹음 메모</b><audio controls preload="none" src={record.audio_data}/>{edit&&<button className="text-btn" onClick={()=>patch({audio_data:''})}>녹음 삭제</button>}</div>}
   <div className="major-sketch-head"><b>현장 스케치</b>{edit&&<button className="text-btn" onClick={()=>patch({sketch:[]})}>스케치 지우기</button>}</div><svg ref={svg} className={'major-sketch '+(edit?'drawing':'')} viewBox="0 0 1000 500" aria-label="현장 스케치" onPointerDown={start} onPointerMove={move} onPointerUp={()=>drawing.current=false} onPointerCancel={()=>drawing.current=false}>{record.sketch.map((stroke,i)=><polyline key={i} points={stroke.map(p=>p.join(',')).join(' ')} fill="none" stroke="#d5142b" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>)}</svg>
   {canEdit&&!repairStatus(record.id)&&<fieldset disabled={saving}>
    <legend>병목 상황 및 수리 접수</legend>
    {edit&&<>
     <label>병목이 있나요?<select value={bottleneck} onChange={e=>setBottleneck(e.target.value)}>
      <option value="">선택하세요</option><option>있음</option><option>없음</option><option>확인 필요</option>
     </select></label>
     <label>생산량에 긴급한 영향이 있나요?<select value={productionImpact} onChange={e=>setProductionImpact(e.target.value)}>
      <option value="">선택하세요</option><option>긴급하다</option><option>영향은 있으나 긴급하지 않음</option><option>영향 없음</option><option>확인 필요</option>
     </select></label>
     <label>병목 상황<input maxLength={500} value={bottleneckDetail} placeholder="예: 대체 설비 없음으로 생산 중단, 긴급 수리 필요" onChange={e=>setBottleneckDetail(e.target.value)}/></label>
    </>}
    <label>수리 대상 설비<select value={intake.equipmentId} onChange={e=>setIntake({...intake,equipmentId:e.target.value})}>
     <option value="">이슈만 기록</option>
     {equipment.map(e=><option key={e.id} value={e.id}>{e.name} ({e.id})</option>)}
    </select></label>
    <label><input type="checkbox" checked={urgent} disabled={!intake.equipmentId||productionImpact==='긴급하다'||urgentWording} onChange={e=>setIntake({...intake,urgent:e.target.checked})}/> 긴급정비</label>
    {urgent&&<p role="status">저장 시 긴급정비로 접수됩니다.</p>}
    <p className="major-flow">설비를 선택하면 이슈 저장과 함께 수리 접수됩니다. 현장 사진과 스케치는 이슈 기록에서 확인할 수 있습니다.</p>
   </fieldset>}
   {repairStatus(record.id)&&<p role="status">연결된 수리 작업 · {repairStatus(record.id)}</p>}
   {error&&<div className="error-msg" role="alert">{error}</div>}
   <div className="major-actions">{edit?<><button className="primary" disabled={saving||recording||preparingPhotos} onClick={()=>void save()}>{saving?'저장 중…':intake.equipmentId?(urgent?'이슈 저장 및 긴급정비 접수':'이슈 저장 및 수리 접수'):'서버에 저장'}</button>{saved&&<button className="secondary" disabled={saving||preparingPhotos} onClick={()=>{R(saved);E(false);resetIntake();}}>변경 취소</button>}</>:<>
    {canEdit&&<button className="secondary" disabled={saving} onClick={()=>E(true)}>내용 수정</button>}
    {canEdit&&intake.equipmentId&&!repairStatus(record.id)&&<button className="primary" disabled={saving} onClick={()=>void save(true)}>수리 접수</button>}
    {isOwner&&repairStatus(record.id)==='접수'&&<button className="secondary" onClick={()=>onCancelRepair(record.id)}>수리 접수 취소</button>}
   </>}</div>{dirty&&<small className="major-dirty">저장되지 않은 변경사항이 있습니다.</small>}</>}</article></div></div></section>;
}
