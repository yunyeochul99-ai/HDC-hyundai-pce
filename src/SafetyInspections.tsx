import {Photo} from './AuthGate';
import {appFetch} from './backend';
import {preparePhoto} from './photo-compression';
import SafetyDictation from './SafetyDictation';
import DashboardDisclosure from './DashboardDisclosure';
import {useEffect,useMemo,useRef,useState} from 'react';
import {loadSafetyInspections,newSafetyInspection,saveSafetyInspection,hasRecordedSafetyAction,isSafetyActionComplete,type SafetyAction,type SafetyCadence,type SafetyInspection,type SafetyItem,type SafetyResult} from './safety-inspections';
import './safety-inspection.css';

const periods:SafetyCadence[]=['일별','주별','월별'];
const completionFilters=[
 {value:'전체',label:'전체'},
 {value:'완료',label:'완료'},
 {value:'작성중',label:'미완료'},
] as const;
type CompletionFilter=typeof completionFilters[number]['value'];
const dateText=(value:string)=>value?value.replaceAll('-','.'): '날짜 미기재';
const timeText=(value:string)=>{const d=new Date(value);return Number.isNaN(d.valueOf())?'':new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'}).format(d);};
const signature=(r:SafetyInspection)=>JSON.stringify({cadence:r.cadence,inspection_date:r.inspection_date,area:r.area,inspector:r.inspector,shift:r.shift,follow_up:r.follow_up,items:r.items,status:r.status});
const resultLabels:SafetyResult[]=['양호','불량','해당없음','미점검'];
const defaultStandard='현장 기준과 확인 결과를 적습니다.';

const fireSafetyLawUrl = 'https://law.go.kr/LSW/lsInfoP.do?lsiSeq=290451';
const fireSafetyItem = {
 name: '소방시설 외관 및 이상 여부',
 standard: '소방시설법 시행령 제19조(내용연수 설정대상 소방용품) ① 법 제17조제1항 후단에 따라 내용연수를 설정해야 하는 소방용품은 분말형태의 소화약제를 사용하는 소화기로 한다. ② 제1항에 따른 소방용품의 내용연수는 10년으로 한다. 설치 장치의 적용 여부는 형식승인 분류를 확인한다. ' + fireSafetyLawUrl
};

const actionPhotoStages = [['beforePhotoId','조치 전 사진 1'],['secondBeforePhotoId','조치 전 사진 2'],['afterPhotoId','조치 후 사진'],['referencePhotoId','참고 사진']] as const;
const inspectionPhotoStages = [['inspectionPhotoId','점검 증빙 사진 1'],['secondInspectionPhotoId','점검 증빙 사진 2']] as const;
const photoStages = [...actionPhotoStages,...inspectionPhotoStages] as const;
type ActionPhotoStage = typeof photoStages[number][0];
type PendingActionPhotos = Record<string, Partial<Record<ActionPhotoStage,File>>>;

function PendingActionPhoto({file,label}:{file:File;label:string}){
 const [url,setUrl]=useState('');
 useEffect(()=>{
  const preview=URL.createObjectURL(file);
  setUrl(preview);
  return ()=>URL.revokeObjectURL(preview);
 },[file]);
 return url?<img src={url} alt={label+' 미리보기'} style={{maxWidth:'100%',maxHeight:180,objectFit:'contain'}}/>:null;
}

type SafetyDraft = {record: SafetyInspection; saved: SafetyInspection | null};

function readSafetyDraft(key: string): SafetyDraft | null {
 try {
  const raw = sessionStorage.getItem(key);
  if (!raw) return null;
  const draft = JSON.parse(raw) as SafetyDraft;
  return draft.record?.id && periods.includes(draft.record.cadence) && Array.isArray(draft.record.items) ? draft : null;
 } catch {
  return null;
 }
}

export default function SafetyInspections({userId,userName,isOwner,initialRecordId}:{userId:string;userName:string;isOwner:boolean;initialRecordId?:string}){
 const [pendingPhotos,setPendingPhotos]=useState<PendingActionPhotos>({});
 const [rows,setRows]=useState<SafetyInspection[]>([]);
 const draftKey = 'hdc:safety-draft:' + userId;
 const [draft] = useState(() => readSafetyDraft(draftKey));
 const [record,setRecord]=useState<SafetyInspection|null>(draft?.record ?? null);
 const [saved,setSaved]=useState<SafetyInspection|null>(draft?.saved ?? null);
 const [period,setPeriod]=useState<SafetyCadence>(draft?.record.cadence ?? '일별');
 const [completion,setCompletion]=useState<CompletionFilter>('전체');
 const [safetyView,setSafetyView]=useState<'records'|'actions'>('records');
 const [actionComplete,setActionComplete]=useState(false);
 const [mineOnly,setMineOnly]=useState(false);
 const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false);
 const [mode,setMode]=useState<'view'|'edit'>(draft ? 'edit' : 'view');
 const [error,setError]=useState('');
 const [listError,setListError]=useState('');
 const [notice,setNotice]=useState(draft ? '이 탭에서 작성하던 내용을 복원했습니다. 내용을 확인한 뒤 저장하세요.' : '');
 const dirty=!!record&&(!saved||signature(record)!==signature(saved)||Object.keys(pendingPhotos).length>0);
 const canEdit=!!record&&(isOwner||record.created_by===userId);
 const selectedItems=useMemo(()=>record?.items.filter(item=>item.excludedResult===undefined)??[],[record]);
 const defects=selectedItems.filter(i=>i.result==='불량');
 const completionProblems=useMemo(()=>{if(!record)return [];const out:string[]=[];if(!record.area.trim())out.push('점검 구역');if(!record.inspector.trim())out.push('점검자');if(!selectedItems.length)out.push('점검 항목');if(selectedItems.some(i=>i.result==='미점검'))out.push('미점검 항목');if(selectedItems.some(i=>i.result==='불량'&&!i.note.trim()))out.push('불량 내용·임시조치');if(selectedItems.some(i=>i.result==='불량')&&!record.follow_up.trim())out.push('후속 조치');return out;},[record,selectedItems]);
 useEffect(() => {
  try {
   if (dirty && record) sessionStorage.setItem(draftKey, JSON.stringify({record, saved}));
   else sessionStorage.removeItem(draftKey);
  } catch {
   // Keep the in-memory form available when browser storage is disabled.
  }
 }, [draftKey, dirty, record, saved]);

 async function refresh(openInitial=false) {
  setLoading(true);
  setListError('');
  try {
   const nextRows=await loadSafetyInspections();
   setRows(nextRows);
   if(openInitial&&initialRecordId){
    const target=nextRows.find(row=>row.id===initialRecordId);
    if(target&&!draft)openSaved(target);
    else if(target)setPeriod(target.cadence);
    else setListError('선택한 안전점검 기록을 찾을 수 없습니다.');
   }
  } catch (e) {
   setListError(e instanceof Error ? e.message : '안전점검 기록을 불러오지 못했습니다.');
  } finally {
   setLoading(false);
  }
 }
 useEffect(()=>{void refresh(true);},[]);
 const recordsByPeriod=periods.map(cadence=>{
  const records=rows.filter(row=>row.cadence===cadence);
  return {
   cadence,
   전체:records,
   완료:records.filter(row=>row.status==='완료'),
   작성중:records.filter(row=>row.status==='작성중'),
  };
 });
 const visible=recordsByPeriod.find(group=>group.cadence===period)?.[completion]??[];
 const actionRows=rows.flatMap(row=>row.items.filter(item=>item.result==='불량'&&item.excludedResult===undefined)
  .map(item=>({row,item,complete:isSafetyActionComplete(item.action)})))
  .filter(({row})=>!mineOnly||row.created_by===userId);
 const allPendingActions=rows.reduce((count,row)=>count+row.items.filter(item=>item.result==='불량'&&item.excludedResult===undefined&&!isSafetyActionComplete(item.action)).length,0);
 const pendingActions=actionRows.filter(entry=>!entry.complete).length;
 const shownActions=actionRows.filter(entry=>entry.complete===actionComplete);
 const completionLabel=completionFilters.find(filter=>filter.value===completion)?.label;
 function filterRecords(cadence:SafetyCadence,filter:CompletionFilter){
  setPeriod(cadence);
  setCompletion(filter);
  if(!saving&&!dirty&&record&&(record.cadence!==cadence||(filter!=='전체'&&record.status!==filter))){
   setRecord(null);
   setSaved(null);
   setMode('view');
   setError('');
   setNotice('');
  }
 }
 function startNew(){if(saving)return;if(dirty&&!window.confirm('저장하지 않은 내용을 버리고 새 점검표를 작성할까요?'))return;setPendingPhotos({});const next=newSafetyInspection(period,userName);setRecord(next);setSaved(null);setMode('edit');setError('');setNotice('');}
 const detailRef=useRef<HTMLDivElement>(null);
 function revealMobileDetail(){
  if(!window.matchMedia('(max-width: 900px)').matches)return;
  requestAnimationFrame(()=>{
   const detail=detailRef.current;
   detail?.focus({preventScroll:true});
   detail?.scrollIntoView({block:'start'});
  });
 }
 function openFromList(row:SafetyInspection){
  if(record?.id===row.id){revealMobileDetail();return;}
  if(openSaved(row))revealMobileDetail();
 }
 function openAction(row:SafetyInspection,item:SafetyItem){
  if(record?.id!==row.id&&!openSaved(row))return;
  setSafetyView('records');
  setPeriod(row.cadence);
  setCompletion('전체');
  if(!isSafetyActionComplete(item.action)&&row.created_by===userId)setMode('edit');
  requestAnimationFrame(()=>document.getElementById('safety-item-'+item.id)?.scrollIntoView({block:'center'}));
 }
 function openSaved(row:SafetyInspection){if(saving)return;if(dirty&&!window.confirm('저장하지 않은 내용을 버리고 다른 기록을 열까요?'))return;setPendingPhotos({});setRecord(row);setSaved(row);setPeriod(row.cadence);setMode(row.status==='작성중'&&(isOwner||row.created_by===userId)?'edit':'view');setError('');setNotice('');return true;}
 function patch(p:Partial<SafetyInspection>){setRecord(current=>current?{...current,...p}:current);}
 function patchItem(itemId:string,p:Partial<SafetyItem>){setRecord(current=>current?{...current,items:current.items.map(item=>item.id===itemId?{...item,...p}:item)}:current);}
 function setActionPhoto(itemId:string,stage:ActionPhotoStage,file?:File){
  setPendingPhotos(current=>{
   const files={...current[itemId]};
   const next={...current};
   if(file)files[stage]=file;
   else delete files[stage];
   if(Object.keys(files).length)next[itemId]=files;
   else delete next[itemId];
   return next;
  });
 }
 async function save(status:'작성중'|'완료'){
  if(!record||saving||loading)return;
  if(status==='완료'&&completionProblems.length){setError('점검 완료 전에 확인하세요: '+completionProblems.join(' · '));return;}
  setSaving(true);setError('');setNotice('');
  try {
   const items=[...record.items];
   for(const [index,item] of items.entries()){
    for(const [stage,label] of photoStages){
     const selected=pendingPhotos[item.id]?.[stage];
     if(!selected)continue;
     const photo=await preparePhoto(selected);
     const body=new FormData();
     body.append('file',photo);
     const response=await appFetch('/api/photos',{method:'POST',body});
     const data=await response.json();
     if(!response.ok||typeof data.photo?.id!=='string')throw new Error(label+' 저장 실패. '+(data.error||'다시 시도하세요.'));
     const action={...{at:'',person:'',description:''},...items[index].action,[stage]:data.photo.id};
     items[index]={...items[index],action};
     patchItem(item.id,{action});
     setActionPhoto(item.id,stage);
    }
   }
   const submitted = {...record, status, items};
   const result = await saveSafetyInspection(submitted, record.version);
   if (!result || result.id !== record.id || result.cadence !== record.cadence ||
       result.status !== status || !(result.version > record.version) || !Array.isArray(result.items)) {
    throw new Error('서버 저장 결과를 확인할 수 없습니다. 입력 내용을 유지했습니다. 기록 새로고침으로 저장 여부를 확인하세요.');
   }
   setRows(current => [result, ...current.filter(row => row.id !== result.id)]
    .sort((a, b) => b.inspection_date.localeCompare(a.inspection_date) || b.updated_at.localeCompare(a.updated_at)));
   setRecord(result);
   setSaved(result);
   setPeriod(result.cadence);
   setCompletion(current=>current==='전체'?current:result.status);
   setMode(status === '완료' ? 'view' : 'edit');
   setNotice(status === '완료' ? '점검 완료 기록을 저장했습니다.' : '작성 중으로 저장했습니다. '+result.cadence+' 점검기록에서 이어서 작성할 수 있습니다.');
  }
  catch(e){setError(e instanceof Error?e.message:'저장하지 못했습니다. 연결을 확인하고 다시 시도하세요.');}
  finally{setSaving(false);}
 }
 function selectItem(item: SafetyItem, selected: boolean) {
  if (selected) patchItem(item.id,{result:item.excludedResult??item.result,excludedResult:undefined});
  else patchItem(item.id,{result:'해당없음',excludedResult:item.result});
 }

 function addItem(definition = {name:'추가 점검 항목', standard:defaultStandard}) {
  setRecord(current => current ? {
   ...current,
   items: [...current.items, {id:crypto.randomUUID(), ...definition, result:'미점검', note:'', custom:true}]
  } : current);
 }
 function removeItem(itemId:string){if(!record||saving)return;for(const [stage] of photoStages)setActionPhoto(itemId,stage);setRecord({...record,items:record.items.filter(item=>item.id!==itemId)});}
 type NumberedItem = {item:SafetyItem;index:number;displayResult:SafetyResult};
 const savedResults=new Map(saved?.items.map(item=>[item.id,item.result]));
 const numberedItems: NumberedItem[]=(record?.items??[]).flatMap((item,index)=>
  item.excludedResult===undefined?[{item,index,displayResult:savedResults.get(item.id)??(mode==='edit'?'미점검':item.result)}]:[]);
 const relevantItems=numberedItems.filter(row=>row.displayResult!=='해당없음');
 const notApplicableItems=numberedItems.filter(row=>row.displayResult==='해당없음');
 function renderSafetyAction(item:SafetyItem){
  const action=item.action??{at:'',person:'',description:''};
  const closed=isSafetyActionComplete(saved?.items.find(previous=>previous.id===item.id)?.action);
  const patchAction=(update:Partial<SafetyAction>)=>patchItem(item.id,{action:{...action,completedAt:undefined,completedBy:undefined,...update}});
  return <div className="safety-item-note" style={{display:'grid',alignItems:'start',minWidth:0}}>
   <b>안전조치 기록</b>
   {mode==='edit'&&!closed?<>
    <div className="safety-fields">
     <label>조치 일시 (한국시간)<input type="datetime-local" value={action.at} disabled={saving} onChange={e=>patchAction({at:e.target.value})}/></label>
     <label>조치 담당자<input value={action.person} maxLength={100} disabled={saving} onChange={e=>patchAction({person:e.target.value})}/></label>
    </div>
    <label>안전조치 내용<textarea value={action.description} maxLength={1000} rows={3} disabled={saving} onChange={e=>patchAction({description:e.target.value})}/></label>
    <SafetyDictation label="안전조치 내용" disabled={saving} onText={text=>patchAction({description:[action.description,text].filter(Boolean).join(' ').slice(0,1000)})}/>
    {saved?.created_by===userId&&<label><input type="checkbox" checked={Boolean(action.completedAt)} disabled={saving||!hasRecordedSafetyAction(action)}
     onChange={e=>patchAction(e.target.checked?{completedAt:'요청',completedBy:userId}:{})}/> 조치 완료로 저장</label>}
   </>:<>
    <p>{closed?'안전조치 완료 · '+timeText(action.completedAt??''):'안전조치 미완료'}</p>
    {action.at&&<p>조치 일시 · {action.at.replace('T',' ')} (한국시간)</p>}
    {action.person&&<p>조치 담당자 · {action.person}</p>}
    {action.description&&<p>안전조치 내용 · {action.description}</p>}
   </>}
   {renderPhotoFields(item,actionPhotoStages)}
  </div>;
 }
 function renderPhotoFields(item:SafetyItem,stages:ReadonlyArray<readonly [ActionPhotoStage,string]>){
  return <div className="safety-fields" style={{marginBottom:0}}>
    {stages.map(([stage,label])=>{
     const pending=pendingPhotos[item.id]?.[stage];
     const photoId=item.action?.[stage];
     return <div key={stage} style={{display:'grid',alignContent:'start',justifyItems:'start',gap:6,minWidth:0}}>
      {mode==='edit'?<label>{label}
       <input type="file" accept="image/jpeg,image/png,image/webp" disabled={saving} onChange={e=>{
        const file=e.currentTarget.files?.[0];
        if(file)setActionPhoto(item.id,stage,file);
        e.currentTarget.value='';
       }}/>
      </label>:<b>{label}</b>}
      {pending?<><PendingActionPhoto file={pending} label={label}/><small>{pending.name}</small></>
       :photoId?<Photo id={photoId} alt={label} style={{maxWidth:'100%',maxHeight:180,objectFit:'contain'}}/>
       :mode==='view'&&<p>첨부 없음</p>}
      {mode==='edit'&&(pending||photoId)&&<button type="button" className="text-btn" disabled={saving} onClick={()=>{
       if(pending)setActionPhoto(item.id,stage);
       else if(item.action)patchItem(item.id,{action:{...item.action,[stage]:undefined}});
      }}>{label} {pending?'선택 취소':'첨부 해제'}</button>}
     </div>;
    })}
   </div>;
 }
 function renderInspectionPhotos(item:SafetyItem){
  const hasPhotos=inspectionPhotoStages.some(([stage])=>item.action?.[stage]||pendingPhotos[item.id]?.[stage]);
  if(!hasPhotos&&(mode==='view'||item.result!=='양호'))return null;
  return <div className="safety-item-note">
   <b>점검 증빙 사진{mode==='edit'?' (선택)':''}</b>
   {renderPhotoFields(item,inspectionPhotoStages)}
  </div>;
 }
 const renderItem=({item,index}:NumberedItem)=><article id={'safety-item-'+item.id} className={'safety-check-row '+(item.result==='불량'?'is-issue':'')} key={item.id}><div className="safety-check-heading"><span>{String(index+1).padStart(2,'0')}</span><div className="safety-item-definition">{mode==='edit'?<><label>점검 항목<input maxLength={160} value={item.name} onChange={e=>patchItem(item.id,{name:e.target.value})}/></label><label>확인 기준{item.standard.includes(fireSafetyLawUrl)?<textarea rows={4} maxLength={300} value={item.standard} onChange={e=>patchItem(item.id,{standard:e.target.value})}/>:<input maxLength={300} value={item.standard} onChange={e=>patchItem(item.id,{standard:e.target.value})}/>}</label></>:<><b>{item.name}</b><small>{item.standard}</small></>}</div></div><div className="safety-result-buttons" role="group" aria-label={item.name+' 결과'}>{resultLabels.map(result=><button type="button" key={result} disabled={mode==='view'||savedResults.get(item.id)==='불량'} aria-pressed={item.result===result} className={(item.result===result?'chosen ':'')+(result==='불량'?'bad':'')} onClick={()=>patchItem(item.id,{result})}>{result}</button>)}</div>{mode==='edit'&&<div className="safety-item-note"><label>{item.result==='불량'?'불량 내용·임시조치 (필수)':'점검 메모'}<input maxLength={500} placeholder={item.result==='불량'?'확인한 위험과 임시조치를 기록하세요':'필요한 경우 메모'} value={item.note} onChange={e=>patchItem(item.id,{note:e.target.value})}/></label><SafetyDictation label={item.name+' 점검 메모'} disabled={saving} onText={text=>patchItem(item.id,{note:[item.note,text].filter(Boolean).join(' ').slice(0,500)})}/>{item.custom&&savedResults.get(item.id)!=='불량'&&<button type="button" className="text-btn danger-text" onClick={()=>removeItem(item.id)}>추가 항목 삭제</button>}</div>}{mode==='view'&&item.note&&<p className="safety-saved-note">점검 메모: {item.note}</p>}{renderInspectionPhotos(item)}{item.result==='불량'&&renderSafetyAction(item)}</article>;
 const canPrint=!!saved&&!dirty;
 return <DashboardDisclosure label="안전점검 실적·기록" open><section className="safety-inspection-root">
  <div className="safety-screen">
   <div className="safety-intro card"><div><h2>안전점검 실적</h2><p>점검 건수를 누르면 해당 기록이 표시됩니다. 후속 조치는 ‘안전조치 필요’에서 확인하세요.</p></div><button className="secondary" onClick={()=>void refresh()} disabled={loading||saving}>기록 새로고침</button></div>
   <div className="safety-cadence-tabs" role="group" aria-label="안전점검 보기">
    <button type="button" className={safetyView==='records'?'active':''} aria-pressed={safetyView==='records'} onClick={()=>setSafetyView('records')}>점검 기록</button>
    <button type="button" className={safetyView==='actions'?'active':''} aria-pressed={safetyView==='actions'} onClick={()=>{setSafetyView('actions');setActionComplete(false);}}>
     안전조치 필요 <span className="safety-completion-count">{loading||listError?'—':allPendingActions+'건'}</span>
    </button>
   </div>
   {safetyView==='records'&&<div className="safety-cadence-tabs" aria-label="점검 주기별 기록 필터">
    {recordsByPeriod.map(group=><div className="safety-cadence-group" key={group.cadence} role="group" aria-label={group.cadence+' 점검'}>
     <b>{group.cadence} 점검</b>
     {completionFilters.map(filter=>{
      const active=period===group.cadence&&completion===filter.value;
      const count=loading||listError?'—':group[filter.value].length+'건';
      return <button type="button" key={filter.value} className={active?'active':''} aria-pressed={active}
       aria-label={group.cadence+' 점검 '+filter.label+' '+count}
       onClick={()=>filterRecords(group.cadence,filter.value)}>
       {filter.label} <span className={filter.value==='전체'?'':'safety-completion-count'}>{count}</span>
      </button>;
     })}
    </div>)}
   </div>
   }
   {safetyView==='actions'&&<section className="safety-action-register card" aria-labelledby="safety-action-heading">
    <h2 id="safety-action-heading">안전조치 추적</h2>
    <div className="safety-cadence-tabs">
     <button type="button" className={!actionComplete?'active':''} aria-pressed={!actionComplete} onClick={()=>setActionComplete(false)}>미완료 {loading||listError?'—':pendingActions+'건'}</button>
     <button type="button" className={actionComplete?'active':''} aria-pressed={actionComplete} onClick={()=>setActionComplete(true)}>완료 이력 {loading||listError?'—':actionRows.length-pendingActions+'건'}</button>
     <label><input type="checkbox" checked={mineOnly} onChange={event=>setMineOnly(event.target.checked)}/> 내가 등록한 점검만</label>
    </div>
    {!loading&&!listError&&(shownActions.length?<ul>{shownActions.map(({row,item,complete})=><li key={row.id+':'+item.id}>
     <span>{dateText(row.inspection_date)} · {row.area||'구역 미기재'} · {item.name} · {row.created_by===userId?'내 등록':row.inspector||'점검자 미기재'}</span>
     <button type="button" className="secondary" disabled={saving} onClick={()=>openAction(row,item)}>{!complete&&row.created_by===userId?'조치 기록 열기':'점검 기록 열기'}</button>
    </li>)}</ul>:<p>해당하는 안전조치 기록이 없습니다.</p>)}
   </section>}
   {safetyView==='records'&&<div className="safety-workspace">
    <aside className="safety-record-list card"><div className="card-heading"><div><h3>{period} 점검기록</h3><p role="status">{completionLabel} · 최근 기록부터 표시</p></div><button type="button" className="primary" onClick={startNew}>새 점검표 +</button></div>
     {loading?<p className="safety-empty">서버 기록을 확인하고 있습니다…</p>:listError?<p role="alert" className="error-msg">기록 조회 실패. {listError}</p>:visible.length?visible.map(row=><button type="button" className={'safety-record-row '+(record?.id===row.id?'selected':'')} key={row.id} onClick={()=>openFromList(row)}><span className="safety-record-top"><b>{dateText(row.inspection_date)} · {row.area||'구역 미기재'}</b><em className={row.items.some(i=>i.result==='불량')?'issue':''}>{row.status==='작성중'?'작성 중':'완료'}{row.items.some(i=>i.result==='불량')?' · 불량 항목 있음':''}</em></span><span>{row.inspector||'점검자 미기재'}{row.shift?' · '+row.shift:''} · {row.items.filter(i=>i.excludedResult===undefined&&i.result!=='미점검').length}/{row.items.filter(i=>i.excludedResult===undefined).length}항목</span><small>{row.items.filter(i=>i.result==='불량').length?'불량 '+row.items.filter(i=>i.result==='불량').length+'건 · ':''}수정 {timeText(row.updated_at)}</small></button>):<p className="safety-empty">{completion==='전체'?'이 주기의 기록이 없습니다. 새 점검표를 작성하세요.':completionLabel+' 점검기록이 없습니다.'}</p>}
    </aside>
    <div className="safety-form card" ref={detailRef} tabIndex={-1}>
     {!record?<div className="safety-empty large"><span>✓</span><h3>점검기록을 선택하거나 새로 작성하세요</h3><p>일별·주별·월별 점검표와 저장된 기록을 이곳에서 관리할 수 있습니다.</p><button type="button" className="primary" onClick={startNew}>새 {period} 점검표 작성</button></div>:<>
      <div className="card-heading safety-form-heading"><div><span className="safety-eyebrow">{record.cadence.toUpperCase()} SAFETY CHECK</span><h2>{record.cadence} 안전점검표</h2><p>{record.status==='완료'?'점검 완료 기록':'작성 중 · 저장 후 다른 기기에서도 조회'}{record.version?' · 버전 '+record.version:''}</p></div><span className={'safety-status '+(defects.length?'issue':'')}>{defects.length?'불량 '+defects.length+'건':record.status}</span></div>
      <div className="safety-fields"><label>점검일<input type="date" value={record.inspection_date} disabled={mode==='view'} onChange={e=>patch({inspection_date:e.target.value})}/></label><label>점검 구역·공정<input maxLength={120} placeholder="예: 홀1 · 절단 작업구역" value={record.area} disabled={mode==='view'} onChange={e=>patch({area:e.target.value})}/></label><label>점검자<input maxLength={100} placeholder="점검자 이름" value={record.inspector} disabled={mode==='view'} onChange={e=>patch({inspector:e.target.value})}/></label><label>근무조·시간대<input maxLength={80} placeholder="선택 입력" value={record.shift} disabled={mode==='view'} onChange={e=>patch({shift:e.target.value})}/></label></div>
      {defects.length>0&&<div className="safety-alert" role="status"><b>부적합 {defects.length}건 · {defects.map(item=>item.name).join(", ")}</b><span>점검 완료 여부와 위험 해소 여부는 다릅니다. 현장 안전조치를 하고 아래 후속 조치사항을 기록하세요. 보전 작업은 자동 접수되지 않습니다.</span></div>}
      {mode==='edit'&&<details className="dashboard-disclosure">
       <summary>점검 항목 선택 · {selectedItems.length}/{record.items.length}개</summary>
       <p>이번 점검에 사용할 항목을 선택하세요. 선택을 해제한 항목은 이번 점검 결과에서 제외됩니다.</p>
       {record.items.map((item,index)=><div key={item.id}>
        <label><input type="checkbox" checked={item.excludedResult===undefined} disabled={saving||savedResults.get(item.id)==='불량'} onChange={e=>selectItem(item,e.target.checked)}/> {index+1}. {item.name}</label>
       </div>)}
      </details>}
      <div className="safety-check-list">
       {relevantItems.filter(row=>row.displayResult==='불량').map(renderItem)}
       {relevantItems.filter(row=>row.displayResult!=='불량').map(renderItem)}
      </div>
      {notApplicableItems.length>0&&<details key={record.id} className="dashboard-disclosure">
       <summary>해당없음 항목 · {notApplicableItems.length}개</summary>
       <div className="safety-check-list">{notApplicableItems.map(renderItem)}</div>
      </details>}
      {mode==='edit'&&<>
       <button type="button" className="secondary safety-add-item" onClick={()=>addItem()}>+ 현장 추가 항목</button>
       {record.cadence==='일별'&&<button type="button" className="secondary safety-add-item" disabled={saving||record.items.some(item=>item.name===fireSafetyItem.name)} onClick={()=>addItem(fireSafetyItem)}>+ 소방시설 점검 항목</button>}
      </>}
      <label className="safety-follow-up">후속 조치·담당·기한{defects.length>0&&<b> 불량 발견 시 필수</b>}<textarea maxLength={2000} disabled={mode==='view'} placeholder="예: 작업구역 임시 통제, 담당자·후속 요청·목표일을 기록하세요. 정비 요청은 별도 접수 절차를 사용합니다." value={record.follow_up} onChange={e=>patch({follow_up:e.target.value})}/></label>
      {mode==='edit'&&<SafetyDictation label="후속 조치" disabled={saving} onText={text=>patch({follow_up:[record.follow_up,text].filter(Boolean).join(' ').slice(0,2000)})}/>}
      <div className="safety-form-note"><b>사용 범위</b><span>현장 안전 확인용 기록표입니다. 법정 검사, 위험성평가, 자격자 점검 및 회사 승인 절차를 대체하지 않습니다. 각 항목은 현장 기준에 맞게 추가·수정해 사용하세요.</span></div>
      {error&&<div role="alert" className="error-msg safety-error">{error}</div>}
      {notice&&<p role="status">{notice}</p>}
      <div className="safety-actions">{mode==='view'?<>{canEdit&&<button type="button" className="secondary" onClick={()=>setMode('edit')}>기록 수정</button>}<button type="button" className="secondary" disabled={!canPrint} title={dirty?'저장하지 않은 변경사항이 있습니다. 먼저 저장하세요.':''} onClick={()=>window.print()}>저장 기록 인쇄</button></>:<><button type="button" className="secondary" disabled={saving||loading} onClick={()=>void save('작성중')}>{saving?'저장 중…':'일부 작성 저장'}</button><button type="button" className="secondary" disabled={saving||!canPrint} onClick={()=>window.print()}>저장 기록 인쇄</button><button type="button" className="primary" disabled={saving||loading} onClick={()=>void save('완료')}>{saving?'저장 중…':saved?.status==='완료'?'완료 기록 수정 저장':'점검 완료 저장'}</button>{saved&&<button type="button" className="text-btn" disabled={saving} onClick={()=>{setPendingPhotos({});setRecord(saved);setMode('view');setError('');setNotice('');}}>변경 취소</button>}</>}</div>
      {dirty&&<p className="safety-unsaved">변경사항이 저장되지 않았습니다. 다른 화면으로 이동하기 전에 서버에 저장하세요.</p>}
     </>}
    </div>
   </div>}
   {error&&!record&&<div role="alert" className="error-msg">{error}</div>}
  </div>
  {canPrint&&saved&&<article className="safety-print-area" aria-label="인쇄용 안전점검표"><div className="safety-print-brand">HDC 현대PCE · 설비보전 통합관리</div><h1>{saved.cadence} 안전점검 기록표</h1><div className="safety-print-meta"><span><b>점검일</b>{dateText(saved.inspection_date)}</span><span><b>점검 구역·공정</b>{saved.area||'미기재'}</span><span><b>점검자</b>{saved.inspector||'미기재'}</span><span><b>근무조·시간대</b>{saved.shift||'미기재'}</span><span><b>기록 상태</b>{saved.status}</span><span><b>저장 시각</b>{timeText(saved.updated_at)}</span></div><table><thead><tr><th>No.</th><th>점검 항목</th><th>확인 기준</th><th>결과</th><th>메모·불량 조치</th></tr></thead><tbody>{saved.items.map((item,index)=>item.excludedResult===undefined&&<tr key={item.id}><td>{index+1}</td><td>{item.name}</td><td>{item.standard}</td><td className={item.result==='불량'?'print-issue':''}>{item.result}</td><td>{item.note||'—'}{item.action&&<div>안전조치 · {[item.action.at?.replace('T',' '),item.action.person,item.action.description].filter(Boolean).join(' · ')}</div>}</td></tr>)}</tbody></table><section className="safety-print-followup"><b>후속 조치·담당·기한</b><p>{saved.follow_up||'없음'}</p></section><p className="safety-print-caveat">현장 안전 확인용 기록이며 법정검사·위험성평가·자격자 점검을 대체하지 않습니다. 점검 완료는 불량 위험의 해소를 뜻하지 않습니다.</p><div className="safety-signatures"><span>점검자 확인: {saved.inspector||'________________'} (서명)</span><span>확인 일시: {timeText(saved.updated_at)}</span></div></article>}
 </section></DashboardDisclosure>;
}
