import CementFftEvidence from './CementFftEvidence';
import {useEffect,useState} from 'react';
import type {ReactNode} from 'react';
import DashboardDisclosure from './DashboardDisclosure';
import {supabase} from './backend';
import type {DataGuide} from './PreventiveData';

const photoPoints=[
 {id:'cement-overview',title:'설비 전경',description:'사일로 오른쪽에서 색으로 표시한 부분이 시멘트 엘리베이터의 상부와 노출된 몸체입니다.'},
 {id:'cement-point-closeup',title:'하부 베어링 하우징 확대',description:'사진의 부착점은 평탄도·강성·밀착 상태를 현장에서 확인한 뒤 확정합니다.'},
];

const photoTextFields=[
 {key:'condition',title:'상태점검 내용',max:500,fallback:'고무벨트·버킷 계통에서 주기적인 ‘딱딱’ 소음이 관찰됐습니다. 고장 시 자재 조달과 수리가 길어질 수 있어 우선 추적합니다. 충격 원인과 정량 경보 기준은 현장 확인 대기입니다.'},
 {key:'label',title:'사진 위 표시 문구',max:32,fallback:'시멘트 엘리베이터'},
 {key:'overview',title:'설비 전경 설명',max:180,fallback:photoPoints[0].description},
 {key:'closeup',title:'하부 측정점 설명',max:180,fallback:photoPoints[1].description},
] as const;

type PhotoTextKey=(typeof photoTextFields)[number]['key'];
export type CementFftPhotoText=Record<PhotoTextKey,string>;
export const isCementFftNote=(note:string)=>note.split('\n').includes('[PDM:cement-elevator-fft]');
const photoTextPrefix=(title:string)=>title+' · ';
const matchesPhotoText=(line:string)=>photoTextFields.some(field=>line.startsWith(photoTextPrefix(field.title)));

export function readCementFftPhotoText(note:string):CementFftPhotoText{
 const lines=note.split('\n');
 return Object.fromEntries(photoTextFields.map(field=>{
  const prefix=photoTextPrefix(field.title);
  const line=lines.find(entry=>entry.startsWith(prefix));
  return [field.key,line===undefined?field.fallback:line.slice(prefix.length)];
 })) as CementFftPhotoText;
}

export function stripCementFftPhotoText(note:string){
 return note.split('\n').filter(line=>!matchesPhotoText(line)).join('\n');
}

export function writeCementFftPhotoText(note:string,text:CementFftPhotoText){
 const memo=stripCementFftPhotoText(note);
 const marker=isCementFftNote(memo)?'':'[PDM:cement-elevator-fft]\n';
 return marker+photoTextFields.map(field=>photoTextPrefix(field.title)+text[field.key]).join('\n')+'\n'+memo;
}

export function CementFftPhotoTextFields({note,onChange,children}:{note:string;onChange:(note:string)=>void;children?:ReactNode}){
 const text=readCementFftPhotoText(note);
 return <fieldset className="facility-review" aria-label="FFT 상태점검 내용 및 사진 문구">
  <legend>FFT 상태점검 내용 및 사진 문구 수정</legend>
  <p className="footnote">작업을 서버에 저장하면 상태점검 내용과 사진 문구가 FFT 화면에 표시됩니다.</p>
  {photoTextFields.map(field=><label key={field.key}>{field.title}
   {field.key==='condition'
    ? <textarea rows={3} maxLength={field.max} value={text.condition} onChange={e=>onChange(writeCementFftPhotoText(note,{...text,condition:e.target.value.replace(/\r?\n/g,' ')}))}/>
    : <input type="text" maxLength={field.max} value={text[field.key]} onChange={e=>onChange(writeCementFftPhotoText(note,{...text,[field.key]:e.target.value}))}/>}
  </label>)}
  {children}
 </fieldset>;
}

const focusGuide:DataGuide={
 id:'cement-elevator-fft',
 equipmentId:'USR-CEMENT-ELEVATOR',
 title:'시멘트 엘리베이터 · 반복 충격음',
 target:'시멘트 엘리베이터 하부축 고정 베어링 하우징',
 benefit:'반복 충격음 변화와 부품 납기를 함께 확인해 생산 중단 전에 조치 일정을 검토합니다.',
 items:['측정점·센서 방향·고정 상태','회전속도·투입 상태·실측 시간','충격 발생 시각·간격(초)·분당 횟수','같은 조건의 녹음·진동 파일 및 직전 기록 대조','정밀점검 판단·예비품 실사·납기·생산 우회 계획'],
 proof:'동일 속도·부하에서 반복 충격음 추세를 비교합니다. 충격 횟수만으로 고장 원인이나 운전 가능 여부를 확정하지 않습니다.',
};

type ReferencePhoto={id:string;jpeg_base64:string;show_outline:boolean;version:number};

function OverviewOutline(){
 return <svg className="cement-fft-outline" viewBox="0 0 100 93" preserveAspectRatio="none" aria-hidden="true">
  <path d="M54.4 6 L63.3 2.8 L64.1 6.2 L65 9.9 L61.7 10.6 L62.4 72.1 L57.2 72.1 L57.2 13.2 L56.4 12.1 L54.3 8.1 Z"/>
 </svg>;
}

async function prepareOverviewPhoto(file:File){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||!file.size)throw Error('JPG·PNG·WebP 사진을 선택하세요.');
 const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
 const canvas=document.createElement('canvas');
 try{
  const scale=Math.min(1,1050/Math.max(bitmap.width,bitmap.height));
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const context=canvas.getContext('2d');
  if(!context)throw Error('사진 미리보기를 만들 수 없습니다.');
  context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
  context.drawImage(bitmap,0,0,canvas.width,canvas.height);
  for(const quality of [0.78,0.65,0.5]){
   const data=canvas.toDataURL('image/jpeg',quality).split(',')[1];
   if(data?.startsWith('/9j/')&&data.length<=400000)return data;
  }
  throw Error('사진이 너무 큽니다. 더 작은 사진을 선택하세요.');
 }finally{bitmap.close();}
}

export default function CementElevatorFft({records,onRecord,onStart,isOwner}:{isOwner:boolean;records:{id:string;title:string;status:string;date:string;note:string;updatedAt?:string}[];onRecord:(id:string)=>void;onStart:(guide:DataGuide,evidence?:string)=>void}){
 const [photos,setPhotos]=useState<Record<string,ReferencePhoto>>({});
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState(false);
 const [attempt,setAttempt]=useState(0);
 const [draft,setDraft]=useState('');
 const [keepOutline,setKeepOutline]=useState(false);
 const [busy,setBusy]=useState(false);
 const [photoMessage,setPhotoMessage]=useState('');
 const overviewPhoto=photos['cement-overview'];
 async function choosePhoto(file:File){
  setBusy(true);setDraft('');setKeepOutline(false);setPhotoMessage('');
  try{setDraft(await prepareOverviewPhoto(file));}
  catch(e){setPhotoMessage(e instanceof Error?e.message:'사진을 읽지 못했습니다.');}
  finally{setBusy(false);}
 }
 async function savePhoto(){
  if(busy||!draft||!overviewPhoto)return;
  setBusy(true);setPhotoMessage('');
  try{
   const {data,error}=await supabase.rpc('hdc_v2_replace_cement_fft_overview',{p_jpeg:draft,p_show_outline:keepOutline,p_version:overviewPhoto.version});
   if(error)throw error;
   setPhotos(current=>({...current,'cement-overview':{...overviewPhoto,jpeg_base64:draft,show_outline:keepOutline,version:Number(data)}}));
   setDraft('');setPhotoMessage('전경 사진을 저장했습니다.');
  }catch(e){setPhotoMessage(typeof e==='object'&&e&&'message'in e?String(e.message):'전경 사진을 저장하지 못했습니다.');}
  finally{setBusy(false);}
 }

 const latestPhotoRecord=records.filter(record=>isCementFftNote(record.note))
  .sort((a,b)=>(b.updatedAt||b.date).localeCompare(a.updatedAt||a.date)||b.id.localeCompare(a.id))[0];
 const photoText=readCementFftPhotoText(latestPhotoRecord?.note||'');

 useEffect(()=>{
  let active=true;
  setLoading(true);setError(false);
  void (async()=>{
   try{
    const {data,error}=await supabase.from('hdc_v2_fft_reference_photos').select('id,jpeg_base64,show_outline,version').in('id',photoPoints.map(point=>point.id));
    if(error)throw error;
    if(active)setPhotos(Object.fromEntries((data||[]).map(row=>[row.id,row])));
   }catch{
    if(active)setError(true);
   }finally{
    if(active)setLoading(false);
   }
  })();
  return()=>{active=false;};
 },[attempt]);

 return <section className="card cm-panel" aria-labelledby="cement-fft-focus">
  <div className="section-title">
   <div><span className="priority-inspection-label">예방점검 1순위 · 현장 확인 대기</span><h2 id="cement-fft-focus">시멘트 엘리베이터 · 반복 충격음 집중점검</h2></div>
   <button type="button" className="primary" onClick={()=>onStart(focusGuide,photoTextFields.map(field=>photoTextPrefix(field.title)+photoText[field.key]).join('\n'))}>측정·후속 점검 초안 작성</button>
  </div>
  <p><strong>상태점검 내용</strong> · {photoText.condition.trim()||'미기입'}</p>
  {error&&<p role="alert">측정 사진을 불러오지 못했습니다. <button type="button" className="secondary" onClick={()=>setAttempt(n=>n+1)}>다시 조회</button></p>}
  <div className="cement-fft-photos">
   {photoPoints.map(point=>{
    const overview=point.id==='cement-overview';
    const caption=overview?photoText.overview:photoText.closeup;
    return <figure key={point.id}>
    {photos[point.id]?<div className={overview&&overviewPhoto?.show_outline?'cement-fft-overview-frame':overview?'cement-fft-unmarked-frame':'cement-fft-sensor-frame'}>
     <img src={'data:image/jpeg;base64,'+photos[point.id].jpeg_base64} alt={[point.title,overview?photoText.label:'FFT 측정기 위치',caption].filter(Boolean).join(' · ')} loading="lazy"/>
     {overview&&overviewPhoto?.show_outline&&<OverviewOutline/>}
     {overview&&photoText.label&&<span className="cement-fft-overview-label" aria-hidden="true">{photoText.label}</span>}
     {!overview&&<><span className="cement-fft-sensor-box" aria-hidden="true"/><span className="cement-fft-sensor-label" aria-hidden="true">FFT 측정기</span></>}
    </div>:<p role="status">{loading?'사진 조회 중…':'사진 조회 불가'}</p>}
    <figcaption><strong>{point.title}</strong><br/><small>사용자 제공 현장 사진</small>{caption&&<p>{caption}</p>}</figcaption>
   </figure>;})}
  </div>
  {isOwner&&<DashboardDisclosure label="설비 전경 사진 교체">
   <div className="ob-cost-form">
    <label>새 전경 사진<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy||!overviewPhoto} onChange={e=>{const file=e.target.files?.[0];e.currentTarget.value='';if(file)void choosePhoto(file);}}/></label>
    {draft&&<>
     <label><input type="checkbox" checked={keepOutline} disabled={busy} onChange={e=>setKeepOutline(e.target.checked)}/> 같은 각도의 사진에 기존 영역 표시 유지</label>
     <div className={keepOutline?'cement-fft-overview-frame':'cement-fft-unmarked-frame'}>
      <img className="cement-fft-preview" src={'data:image/jpeg;base64,'+draft} alt="교체할 전경 사진 미리보기"/>
      {keepOutline&&<OverviewOutline/>}
     </div>
     <div className="button-row"><button type="button" className="primary" disabled={busy} onClick={()=>void savePhoto()}>전경 사진 저장</button><button type="button" className="secondary" disabled={busy} onClick={()=>setDraft('')}>취소</button></div>
    </>}
    {photoMessage&&<p role="status">{photoMessage}</p>}
    {photoMessage&&draft&&<button type="button" className="secondary" disabled={busy} onClick={()=>setAttempt(n=>n+1)}>최신 사진 조회</button>}
   </div>
  </DashboardDisclosure>}
  <CementFftEvidence isOwner={isOwner}/>
  <h3>측정·판정 기준안</h3>
  <ol className="cm-metrics cbm-case-steps">
   <li><strong>측정점과 안전</strong><p>하부축에 가까운 고정 하우징의 단단하고 평평한 면을 사용합니다. 센서 설치·회수와 내부 확인은 정지·에너지 차단 및 잠금 후 실시하고, 측정 중 방호장치를 유지합니다.</p></li>
   <li><strong>비교 기준</strong><p>같은 위치·방향·부착 방식·속도·투입 상태에서 비교합니다. 녹음에서 충격 시각·간격(초)·분당 횟수를 기록하고 진동 기록과 대조합니다.</p></li>
   <li><strong>조치 판단</strong><p>동일 조건에서 횟수 또는 충격 크기 증가가 반복되면 정밀점검을 검토합니다. 횟수만으로 고장 또는 정지를 판정하지 않습니다. 운전 판단은 현장 안전절차를 따릅니다.</p></li>
  </ol>
  <p><strong>정량 기준 확정 대기</strong> · 실측값과 반복 조건을 쌓고 제작사·현장 검토 후 경보 기준을 확정합니다.</p>
  <DashboardDisclosure label="FFT 및 생산 차질 대응 근거">
   <p>녹음의 시간파형에서 충격 간격을 확인합니다. FFT는 반복 성분을 비교하는 보조 자료입니다. 가속도 로거의 파일은 연속 원시파형과 구간별 피크·평균을 구분해 사용합니다.</p>
   <p>벨트 한 바퀴·버킷 통과·하부 풀리 회전 주기와 대조합니다. 고장 원인은 정지 상태의 현장 점검으로 확인하고, 예비품 재고·입고 예상일·우회 가능 여부를 함께 기록합니다.</p>
  </DashboardDisclosure>
  <DashboardDisclosure label={'연결된 시멘트 엘리베이터 작업 '+records.length+'건'}>
   {records.length?records.map(record=><button key={record.id} className="planning-task" type="button" onClick={()=>onRecord(record.id)}>{record.title} · {record.date} · {record.status} ↗</button>):<p>연결된 작업이 없습니다.</p>}
  </DashboardDisclosure>
 </section>;
}
