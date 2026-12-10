import CementMeasurementSessions from './CementMeasurementSessions';
import {useEffect,useState,type FormEvent} from 'react';
import {supabase} from './backend';

const metrics=[
 {key:'impacts_per_min',label:'큰 충격음',unit:'회/분',source:'video',min:'0',max:100000},
 {key:'interval_sec',label:'반복 간격',unit:'초',source:'video',min:'0.001',max:3600},
 {key:'frequency_hz',label:'반복 주파수',unit:'Hz',source:'both',min:'0.001',max:100000},

 {key:'velocity_rms',label:'진동 속도 RMS',unit:'mm/s',source:'fft',min:'0',max:100000},
] as const;

type Metric=typeof metrics[number]['key'];
type Source='video'|'fft';
type Reading=Record<Metric,number|null>&{
 id:string; measured_at:string; source:Source; reference:string; conditions:string; impact_count:number|null; observed_seconds:number|null;
};
const label={video:'영상 음성',fft:'FFT 진동'};
const numberFormat=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:3});
const normalize=(value:string)=>value.trim().replace(/\s+/g,' ').toLowerCase();
const applicable=(source:Source)=>metrics.filter(metric=>metric.source==='both'||metric.source===source);

async function loadComparisonRows():Promise<Reading[]>{
 const {data,error}=await supabase.from('hdc_v2_fft_comparisons')
  .select('id,measured_at,source,reference,conditions,interval_sec,frequency_hz,impacts_per_min,velocity_rms,impact_count,observed_seconds')
  .order('measured_at',{ascending:false}).order('created_at',{ascending:false}).order('id').limit(100);
 if(error)throw error;
 return data??[];
}

type TrendProps={isOwner:boolean;onMeasurements:()=>void;onDraft?:(evidence:string)=>void};
const trendMetrics=[metrics[1],metrics[0],metrics[3],metrics[2]];
const conditionKey=(row:Reading)=>row.source+':'+normalize(row.conditions);

export function CementFftEarlyWarning({isOwner,onMeasurements,onDraft}:TrendProps){
 const [rows,setRows]=useState<Reading[]|null>(null);
 const [loadError,setLoadError]=useState(false);
 const [metricKey,setMetricKey]=useState<Metric>('interval_sec');
 const [condition,setCondition]=useState('');
 const [criteria,setCriteria]=useState<Record<string,number|null>>({});
 const [criteriaState,setCriteriaState]=useState<'loading'|'ready'|'error'>('loading');
 const [savingCriterion,setSavingCriterion]=useState(false);
 const [criterionNotice,setCriterionNotice]=useState<{key:string;text:string}>();
 const metric=trendMetrics.find(value=>value.key===metricKey)??trendMetrics[0];

 useEffect(()=>{
  let active=true;
  loadComparisonRows().then(data=>{if(active)setRows(data);},()=>{if(active)setLoadError(true);});
  return ()=>{active=false;};
 },[]);

 const matches=(rows??[]).filter(row=>applicable(row.source).includes(metric)&&
  row[metric.key]!==null&&normalize(row.conditions)&&normalize(row.conditions)!=='조건 확인 대기');
 const conditions=new Map<string,Reading>();
 for(const row of matches)if(!conditions.has(conditionKey(row)))conditions.set(conditionKey(row),row);
 const selectedCondition=conditions.has(condition)?condition:conditions.keys().next().value??'';
 const trendRows:Reading[]=[];
 const seenDates=new Set<string>();
 for(const row of matches){
  if(conditionKey(row)!==selectedCondition||seenDates.has(row.measured_at))continue;
  seenDates.add(row.measured_at);
  trendRows.push(row);
 }
 const criterionKey=metric.key+':'+selectedCondition;
 useEffect(()=>{
  let active=true;
  async function loadCriteria(){
   const {data,error}=await supabase.from('hdc_v2_fft_warning_thresholds').select('metric,condition_key,threshold_percent');
   if(!active)return;
   if(error){setCriteriaState('error');return;}
   setCriteria(Object.fromEntries((data??[]).map(row=>[row.metric+':'+row.condition_key,row.threshold_percent])));
   setCriteriaState('ready');
  }
  void loadCriteria();
  return ()=>{active=false;};
 },[]);

 async function saveCriterion(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!isOwner||savingCriterion||!selectedCondition||criteriaState!=='ready')return;
  const input=String(new FormData(event.currentTarget).get('threshold')??'').trim();
  const value=input===''?null:Number(input);
  if(value!==null&&(!Number.isFinite(value)||value<=0)){
   setCriterionNotice({key:criterionKey,text:'0보다 큰 기준을 입력해 주세요.'});
   return;
  }
  setSavingCriterion(true);
  setCriterionNotice(undefined);
  try{
   const {error}=await supabase.from('hdc_v2_fft_warning_thresholds').upsert({
    metric:metric.key,condition_key:selectedCondition,threshold_percent:value,
   },{onConflict:'metric,condition_key'});
   if(error)throw error;
   setCriteria(previous=>({...previous,[criterionKey]:value}));
   setCriterionNotice({key:criterionKey,text:value===null?'공유 기준을 해제했습니다.':'공유 기준을 저장했습니다.'});
  }catch{
   setCriterionNotice({key:criterionKey,text:'공유 기준을 저장하지 못했습니다. 다시 시도해 주세요.'});
  }finally{
   setSavingCriterion(false);
  }
 }

 const latest=trendRows[0],previous=trendRows[1];
 const currentValue=latest?.[metric.key],previousValue=previous?.[metric.key];
 const delta=currentValue!=null&&previousValue!=null&&previousValue>0?(currentValue-previousValue)/previousValue*100:null;
 const thresholdNumber=criteriaState==='ready'?criteria[criterionKey]??null:null;
 const needsReview=delta!==null&&thresholdNumber!==null&&Math.abs(delta)>=thresholdNumber;
 const max=Math.max(1,...trendRows.slice(0,6).map(row=>row[metric.key]??0));
 const displayDelta=delta===null?'':(delta>=0?'+':'')+numberFormat.format(delta)+'%';
 const readLine=(row:Reading)=>row.measured_at+' · '+row.reference+' · '+numberFormat.format(row[metric.key]??0)+' '+metric.unit;

 return <section className="ob-evidence" aria-label="시멘트 엘리베이터 상태보전 추이">
  <h4>시멘트 엘리베이터 · 상태보전 추이</h4>
  <button type="button" className="text-btn" onClick={onMeasurements}>FFT 측정 기록·비교값 열기 ↗</button>
  {loadError?<p role="alert">측정 기록을 불러오지 못했습니다.</p>:rows===null?<p role="status">측정 기록 조회 중…</p>:<>
   <label>추이 지표 <select value={metric.key} onChange={e=>{setMetricKey(e.target.value as Metric);setCondition('');}}>
    {trendMetrics.map(value=><option key={value.key} value={value.key}>{value.key==='interval_sec'?'소음 반복 간격':value.label} ({value.unit})</option>)}
   </select></label>
   {conditions.size>0&&<label> 비교 조건 <select value={selectedCondition} onChange={e=>setCondition(e.target.value)}>
    {[...conditions].map(([key,row])=><option key={key} value={key}>{label[row.source]} · {row.conditions}</option>)}
   </select></label>}
   {trendRows.length?<ol aria-label="같은 조건의 최근 측정 추이" style={{listStyle:'none',padding:0}}>
    {trendRows.slice(0,6).reverse().map(row=><li key={row.id}>
     <div>{readLine(row)}</div>
     <meter min={0} max={max} value={row[metric.key]??0} aria-label={readLine(row)} style={{width:'100%',maxWidth:360}}/>
    </li>)}
   </ol>:<p>측정 조건이 확인된 비교값을 추가해 주세요.</p>}
   {criteriaState==='error'&&<p role="alert">서버의 공유 기준을 불러오지 못했습니다. 화면을 새로고침해 주세요.</p>}
   {criteriaState==='loading'&&<p role="status">공유 기준 조회 중…</p>}
   {selectedCondition&&criteriaState==='ready'&&<>
    <p>서버 공유 기준 {thresholdNumber===null?'미설정':'±'+numberFormat.format(thresholdNumber)+'%'}</p>
    {isOwner&&<form key={criterionKey+'='+thresholdNumber} onSubmit={saveCriterion}>
     <label>변화율 검토 기준 (%) <input type="number" min="0" step="any" name="threshold"
      defaultValue={thresholdNumber??''} placeholder="비워서 저장하면 기준 해제" disabled={savingCriterion}/></label>
     <button type="submit" className="secondary" disabled={savingCriterion}>공유 기준 저장</button>
    </form>}
    {criterionNotice?.key===criterionKey&&<p role="status">{criterionNotice.text}</p>}
   </>}
   <p role="status" className={needsReview?'error-msg priority-pulse':undefined}>
    {delta===null?'같은 조건에서 서로 다른 날짜의 측정값 2개와 0보다 큰 이전 값이 필요합니다.':
     '직전 측정 대비 '+displayDelta+(needsReview?' · 기준 도달, 긴급보수 검토 필요':thresholdNumber!==null?' · 공유 기준 미도달':criteriaState==='ready'?' · 공유 기준 미설정':' · 경보 판정 대기')}
   </p>
   {needsReview&&isOwner&&onDraft&&latest&&previous&&<button type="button" className="primary" onClick={()=>onDraft(
    '검토 지표: '+metric.label+'\n이전: '+readLine(previous)+'\n최근: '+readLine(latest)+'\n측정 조건: '+latest.conditions+
    '\n변화율: '+displayDelta+' / 서버 공유 기준: ±'+thresholdNumber+'%\n동일 조건 재측정과 현장 점검으로 보수 범위를 확인할 것.'
   )}>긴급보수 검토 초안 작성</button>}
  </>}
 </section>;
}

export default function CementFftComparison({isOwner}:{isOwner:boolean}){
 const [rows,setRows]=useState<Reading[]>([]);
 const [source,setSource]=useState<Source>('video');
 const [refresh,setRefresh]=useState(0);
 const [saving,setSaving]=useState(false);
 const [message,setMessage]=useState('');
 const [loadState,setLoadState]=useState<'loading'|'ready'|'error'>('loading');
 useEffect(()=>{
  let active=true;
  void (async()=>{
   if(!supabase)return;
   try{
    const data=await loadComparisonRows();
    if(active){setRows(data);setLoadState('ready');}
   }catch{
    if(active)setLoadState('error');
   }
  })();
  return()=>{active=false;};
 },[refresh]);

 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!supabase||saving)return;
  const form=event.currentTarget;
  const fields=new FormData(form);
  const reference=String(fields.get('reference')??'').trim();
  const conditions=String(fields.get('conditions')??'').trim();
  const values=Object.fromEntries(applicable(source).flatMap(({key})=>{
   const value=fields.get(key);
   return typeof value==='string'&&value!==''?[[key,Number(value)]]:[];
  }));
  if(source==='video'){
   const count=String(fields.get('impactCount')??'');
   const seconds=String(fields.get('observedSeconds')??'');
   if(count!==''||seconds!==''){
    if(count===''||seconds===''||Number(seconds)<=0){
     setMessage('큰 충격음 횟수와 관찰 시간을 함께 입력하세요.');
     return;
    }
    values.impact_count=Number(count);
    values.observed_seconds=Number(seconds);
    values.impacts_per_min=Math.round(Number(count)*60000/Number(seconds))/1000;
   }
  }
  if(!reference||!conditions||!Object.keys(values).length){
   setMessage('자료 출처, 측정 조건, 수치 한 가지 이상을 입력하세요.');
   return;
  }
  setSaving(true);
  setMessage('');
  try{
   const {error}=await supabase.from('hdc_v2_fft_comparisons').insert({
    measured_at:fields.get('date'),source,reference,conditions,...values,
   });
   if(error)throw error;
   form.reset();
   setSource('video');
   setMessage('비교 기록을 저장했습니다.');
   setRefresh(value=>value+1);
  }catch{
   setMessage('저장하지 못했습니다. 입력 내용을 확인한 뒤 다시 시도하세요.');
  }finally{
   setSaving(false);
  }
 }

 const latestVideo=rows.find(row=>row.source==='video');
 const latestCount=latestVideo?.impacts_per_min;
 const priorCount=latestVideo&&rows.slice(rows.indexOf(latestVideo)+1).find(row=>
  row.source==='video'&&row.impacts_per_min!==null&&latestVideo.conditions!=='조건 확인 대기'&&
  normalize(row.conditions)===normalize(latestVideo.conditions),
 );
 const delta=latestCount==null||priorCount?.impacts_per_min==null?null:
  Math.round((latestCount-priorCount.impacts_per_min)*1000)/1000;
 return <section aria-labelledby="cement-fft-comparison">
  <CementMeasurementSessions isOwner={isOwner}/>
  <div className="fft-impact-summary">
   <h4>큰 ‘딱딱’ 소리 · 분당 횟수</h4>
   {loadState==='ready'&&<p><strong className="fft-measurement-value">
    {latestCount==null?'실측 확인 대기':numberFormat.format(latestCount)+' 회/분'}
   </strong>{latestVideo&&<> · {latestVideo.measured_at} 영상</>}</p>}
   {loadState==='ready'&&latestCount==null&&<p>현재 영상은 반복 성분을 확인했으며, 큰 충격음만 구분해 센 횟수는 아직 확인되지 않았습니다.</p>}
   <p>{delta===null?'같은 조건에서 횟수가 확인된 두 회차가 있으면 변화량을 표시합니다.':
    priorCount?.measured_at+' 대비 '+(delta>0?'+':'')+numberFormat.format(delta)+' 회/분'}</p>
  </div>
  <h4 id="cement-fft-comparison">회차별 측정 비교</h4>
  <p>같은 자료 유형과 측정 조건에서 앞선 회차의 값이 있을 때 증감을 표시합니다. 최근 100개 기록을 날짜순으로 조회합니다.</p>
  {loadState==='loading'&&<p role="status">비교 기록 조회 중…</p>}
  {loadState==='error'&&<p role="alert">비교 기록 조회 실패 <button type="button" className="secondary" onClick={()=>{setLoadState('loading');setRefresh(value=>value+1);}}>다시 조회</button></p>}
  {loadState==='ready'&&!rows.length&&<p>등록된 비교 기록이 없습니다.</p>}
  {rows.length>0&&<div className="fft-comparison-scroll" tabIndex={0} role="region" aria-label="회차별 측정값 표">
   <table className="fft-comparison-table">
    <thead><tr><th scope="col">측정일·자료</th><th scope="col">측정 조건</th>{metrics.map(metric=><th scope="col" key={metric.key}>{metric.label}</th>)}</tr></thead>
    <tbody>{rows.map((row,index)=>{
     const earlier=rows.slice(index+1).filter(other=>row.source===other.source&&row.conditions!=='조건 확인 대기'&&normalize(row.conditions)===normalize(other.conditions));
     return <tr key={row.id}><th scope="row">{row.measured_at}<br/>{label[row.source]} · {row.reference}</th><td>{row.conditions}</td>
      {metrics.map(metric=>{
       const value=row[metric.key];
       const prior=earlier.find(other=>other[metric.key]!==null);
       const previous=prior?.[metric.key];
       const delta=value===null||previous==null?null:Math.round((value-previous)*1000)/1000;
       return <td key={metric.key}>{value===null?<span>{applicable(row.source).includes(metric)?'미확인':'해당 없음'}</span>:<>
        <strong className="fft-measurement-value">{numberFormat.format(value)} {metric.unit}</strong>
        {metric.key=== 'impacts_per_min'&&row.impact_count!==null&&<small className="fft-comparison-delta">{row.observed_seconds}초 동안 {row.impact_count}회 관찰</small>}
        {delta!==null&&<small className="fft-comparison-delta">이전 {prior?.measured_at} 대비 {delta>0?'+':''}{numberFormat.format(delta)} {metric.unit}</small>}
       </>}</td>;
      })}
     </tr>;
    })}</tbody>
   </table>
  </div>}
  {isOwner&&<details className="fft-comparison-entry">
   <summary>비교 측정값 추가</summary>
   <form className="ob-cost-form" onSubmit={event=>void save(event)}>
    <fieldset disabled={saving}>
     <div className="form-grid">
      <label>측정일<input type="date" name="date" required/></label>
      <label>자료 유형<select value={source} onChange={event=>setSource(event.target.value as Source)}><option value="video">영상 음성</option><option value="fft">FFT 진동</option></select></label>
      <label>자료 출처<input name="reference" maxLength={160} required placeholder="영상 파일명과 구간 또는 FFT 파일명"/></label>
      <label>측정 조건<input name="conditions" maxLength={160} required placeholder="측정점 · 방향 · 속도 · 투입 상태"/></label>
     </div>
     <div className="form-grid" key={source}>{applicable(source).filter(metric=>metric.key!=='impacts_per_min').map(metric=><label key={metric.key}>{metric.label} ({metric.unit})
      <input type="number" name={metric.key} min={metric.min} max={metric.max} step="0.001" inputMode="decimal"/>
     </label>)}</div>
     {source==='video'&&<div className="form-grid">
      <label>큰 충격음 횟수<input type="number" name="impactCount" min="0" max="100000" step="1" inputMode="numeric"/></label>
      <label>관찰 시간 (초)<input type="number" name="observedSeconds" min="1" max="86400" step="1" inputMode="numeric" placeholder="예: 60"/></label>
     </div>}
     <button type="submit" className="primary">{saving?'저장 중…':'비교 기록 저장'}</button>
    </fieldset>
   </form>
   {message&&<p role="status">{message}</p>}
  </details>}
 </section>;
}
