import {useRef,useState,type FormEvent} from 'react';
import {appFetch,readableError,supabase} from './backend';
import {preparePhoto} from './photo-compression';
import {photoFileKey,type PhotoDetails} from './photo-details';
import './record-photos.css';

export type PhotoRecord={id:string;version:number;photoIds:string[];photoDetails?:PhotoDetails;updatedAt:string};
type Pending={file:File;part:string;caption:string};

export default function FacilityAfterPhotos({record,onSaved,onPendingChange,disabled=false}:{record:PhotoRecord;onSaved:(r:PhotoRecord)=>void;onPendingChange?:(count:number)=>void;disabled?:boolean}){
 const [pending,setPending]=useState<Pending[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const lock=useRef(false),uploads=useRef(new Map<string,string>());
 const remaining=Math.max(0,5-record.photoIds.length);

 function choose(files:File[]){
  if(disabled||lock.current||!files.length)return;
  const next=[...pending];
  for(const file of files)if(!next.some(p=>photoFileKey(p.file)===photoFileKey(file)))next.push({file,part:'',caption:''});
  setNotice('');
  if(next.length>remaining){setError(`보수 후 사진은 지금 ${remaining}장까지 추가할 수 있습니다.`);return;}
  setError('');setPending(next);onPendingChange?.(next.length);
 }
 async function save(e:FormEvent){
  e.preventDefault();
  if(disabled||lock.current||!pending.length||pending.length>remaining)return;
  lock.current=true;setBusy(true);setNotice('');setError('');
  try{
   // Validate all selected files before starting any upload. Retain server IDs on a failed save.
   const prepared=await Promise.all(pending.map(async p=>{
    const key=photoFileKey(p.file);
    return {p,key,file:uploads.current.has(key)?undefined:await preparePhoto(p.file)};
   }));
   const photos=[];
   for(const {p,key,file} of prepared){
    let id=uploads.current.get(key);
    if(!id&&file){
     const body=new FormData();body.append('file',file);
     const res=await appFetch('/api/photos',{method:'POST',body});
     const json=await res.json();
     if(!res.ok||typeof json.photo?.id!=='string')throw new Error(json.error||'사진을 업로드하지 못했습니다.');
     id=json.photo.id;uploads.current.set(key,id!);
    }
    photos.push({id,part:p.part.trim(),caption:p.caption.trim()});
   }
   const {data,error}=await supabase.rpc('hdc_v2_facility_append_after_photos',{
    p_record:record.id,p_version:record.version,p_photos:photos,
   });
   if(error)throw error;
   uploads.current.clear();setPending([]);onPendingChange?.(0);setNotice(`보수 후 사진 ${photos.length}장을 저장했습니다.`);onSaved(data as PhotoRecord);
  }catch(error){setError(error instanceof Error?error.message:readableError(error));}
  finally{lock.current=false;setBusy(false);}
 }
 return <section className={onPendingChange?'record-photo-stage photo-stage-after':'workflow-step facility'} aria-label="보수 후 사진 등록">
  <h3>보수 후 사진 등록</h3>
  <p>작업 완료 버튼을 누르기 전에 사진을 저장하세요. 사진만 추가되며 작업 상태와 기존 사진은 그대로입니다.</p>
  {remaining===0?<p>사진이 총 5장입니다. 기존 사진을 정리하려면 기록 관리자에게 문의하세요.</p>:<form onSubmit={save}><fieldset className="photo-append-inputs" disabled={disabled}>
   <label className="record-photo-picker">보수 후 사진 추가
    <small>JPG · PNG · WebP / {remaining}장 추가 가능</small>
    <input aria-label="보수 후 사진 추가" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy||pending.length>=remaining} onChange={e=>{choose(Array.from(e.currentTarget.files||[]));e.currentTarget.value='';}}/>
   </label>
   {pending.map(({file,part,caption},i)=><div className="record-photo-stage photo-stage-after" key={photoFileKey(file)}>
    <b>{file.name}</b>
    <label>보수 부위<input value={part} maxLength={100} disabled={busy} onChange={e=>{const value=e.target.value;setPending(rows=>rows.map((row,j)=>i===j?{...row,part:value}:row));}}/></label>
    <label>사진 설명<input value={caption} maxLength={500} disabled={busy} onChange={e=>{const value=e.target.value;setPending(rows=>rows.map((row,j)=>i===j?{...row,caption:value}:row));}}/></label>
    <button type="button" className="secondary" disabled={busy} onClick={()=>{setPending(rows=>rows.filter((_,j)=>i!==j));onPendingChange?.(pending.length-1);setError('');}}>선택 취소</button>
   </div>)}
   <button className="primary" type="submit" disabled={busy||!pending.length||pending.length>remaining}>{busy?'사진 저장 중…':'보수 후 사진 저장'}</button>
  </fieldset></form>}
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 </section>;
}
