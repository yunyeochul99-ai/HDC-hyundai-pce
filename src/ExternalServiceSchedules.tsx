import {useEffect,useState,type FormEvent} from 'react';
import {supabase} from './backend';

const equipment=[
 ['25BAC','지게차 25BAC'],['D70S-7','지게차 D70S-7'],['80D-9','지게차 80D-9'],
 ['D70S-5','지게차 D70S-5'],['HL17','휠로더 HL17'],['HL940','휠로더 HL940'],
] as const;
const checks=[
 '엔진오일 및 오일필터 · 교환 이력과 교환 시기 확인',
 '에어필터·연료필터 · 오염 상태와 교환 시기 확인',
 '유압유·유압필터·변속기·차동기어(데후) 오일 · 해당 장비의 레벨·누유·교환주기 확인',
 '브레이크·주차브레이크, 조향, 타이어 · 상태와 작동 확인',
 '냉각수·냉각계통, 배터리, 경적·후진경보등 · 상태와 작동 확인',
 '지게차 포크·마스트·체인 / 휠로더 버킷·핀·링크 · 장비별 마모와 유격 확인',
];
type Service={equipment_key:string;last_service_date:string|null;interval_months:number;vendor:string;history_date:string|null;history_summary:string;history_sources:string[]};
const table='hdc_v2_external_service_schedules';
const todayKst=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
function nextDate(date:string,months:number){
 const [year,month,day]=date.split('-').map(Number);
 const end=new Date(Date.UTC(year,month-1+months+1,0)).getUTCDate();
 return new Date(Date.UTC(year,month-1+months,Math.min(day,end))).toISOString().slice(0,10);
}

export function useExternalServiceSchedules(today:string){
 const [rows,setRows]=useState<Service[]|null>(null);
 const [loadError,setLoadError]=useState(false);
 useEffect(()=>{
  let active=true;
  async function load(){
   try{
    const {data,error}=await supabase.from(table).select('equipment_key,last_service_date,interval_months,vendor,history_date,history_summary,history_sources');
    if(error)throw error;
    if(active)setRows(data??[]);
   }catch{if(active)setLoadError(true);}
  }
  void load();
  return ()=>{active=false;};
 },[]);
 const items=equipment.map(([key,label])=>{
  const service=rows?.find(row=>row.equipment_key===key);
  const date=service?.last_service_date?nextDate(service.last_service_date,service.interval_months):'';
  const left=date?(Date.parse(date)-Date.parse(today))/86400000:null;
  return {key,label,service,date,left};
 }).sort((a,b)=>(a.left??Infinity)-(b.left??Infinity));
 return {rows,setRows,loadError,items};
}

export default function ExternalServiceSchedules({isOwner,onOpen}:{isOwner:boolean;onOpen?:()=>void}){
 const [editing,setEditing]=useState('');
 const [saving,setSaving]=useState(false);
 const [notice,setNotice]=useState('');
 const today=todayKst();
 const {rows,setRows,loadError,items}=useExternalServiceSchedules(today);
 const overdue=items.filter(item=>item.left!==null&&item.left<0).length;
 const upcoming=items.filter(item=>item.left!==null&&item.left>=0&&item.left<=30).length;

 async function save(event:FormEvent<HTMLFormElement>,key:string){
  event.preventDefault();
  if(!isOwner||saving)return;
  const form=new FormData(event.currentTarget);
  const date=String(form.get('last'));
  const months=Number(form.get('cycle'));
  if(!date||date>today||!Number.isInteger(months)||months<1||months>120){
   setNotice('정기점검 기준일과 1~120개월 주기를 확인해 주세요.');return;
  }
  setSaving(true);setNotice('');
  try{
   const value={equipment_key:key,last_service_date:date,interval_months:months,vendor:String(form.get('vendor')??'').trim()};
   const {data,error}=await supabase.from(table).upsert(value).select().single();
   if(error)throw error;
   setRows(current=>[...(current??[]).filter(row=>row.equipment_key!==key),data]);
   setEditing('');setNotice('외부 정비점검 일정을 저장했습니다.');
  }catch{setNotice('일정을 저장하지 못했습니다. 다시 시도해 주세요.');}
  finally{setSaving(false);}
 }

 return <section className="card" aria-label="외부 정비점검 일정">
  <h2>지게차·휠로더 외부 정비점검</h2>
  {loadError?<p role="alert">서버에서 외부 정비점검 일정을 불러오지 못했습니다.</p>:rows===null?<p role="status">점검 일정 조회 중…</p>:<>
   <p role="status" className={overdue||upcoming?'error-msg priority-pulse':undefined}>
    기한 경과 {overdue}건 · 30일 이내 {upcoming}건 · 기준 등록 필요 {items.filter(item=>!item.date).length}대
   </p>
   {onOpen?<button type="button" className="secondary" onClick={onOpen}>외부 정비점검 일정 보기 ↗</button>:<>
    <p>기본 6개월은 사내 관리 기준입니다. 확인된 정기점검 기준일에 관리 주기를 더해 다음 점검일을 계산합니다. 개별 고장 수리·부품 구매는 정기점검과 구분합니다.</p>
    <details className="dashboard-disclosure" open><summary>외부업체 기본 점검 항목</summary>
     <ul>{checks.map(item=><li key={item}>{item}</li>)}</ul>
     <p className="footnote">실제 교환 항목과 주기는 장비별 매뉴얼과 업체 점검 결과를 확인해 적용합니다.</p>
    </details>
    {notice&&<p role="status">{notice}</p>}
    {items.map(({key,label,service,date,left})=><article key={key} className="ob-evidence">
     <h3>{label}</h3>
     {service?.history_date&&<p><strong>최근 확인된 정비 {service.history_date}</strong> · {service.history_summary}</p>}
     {!!service?.history_sources.length&&<details className="dashboard-disclosure"><summary>정비 이력 출처</summary><ul>{service.history_sources.map(source=><li key={source}>{source}</li>)}</ul></details>}
     <p>사내 관리 주기 {service?.interval_months??6}개월</p>
     {date?<><p>정기점검 기준일 {service?.last_service_date}{service?.vendor?' · 업체 '+service.vendor:''}</p>
      <p className={left!==null&&left<=30?'error-msg':undefined}><strong>다음 점검일 {date}</strong> · {left===0?'오늘 점검 필요':left!==null&&left<0?'기한 '+Math.abs(left)+'일 경과':left+'일 남음'}</p></>:<p>정기점검 기준일 확인 필요</p>}
     {isOwner&&(editing===key?<form onSubmit={event=>void save(event,key)}>
      <div className="form-grid">
       <label>최근 외부 점검 완료일<input name="last" type="date" max={today} required defaultValue={service?.last_service_date??''}/></label>
       <label>사내 관리 주기(개월)<input name="cycle" type="number" min="1" max="120" step="1" required placeholder="예: 6" defaultValue={service?.interval_months??6}/></label>
       <label>외부 정비업체<input name="vendor" maxLength={120} defaultValue={service?.vendor}/></label>
      </div>
      <button type="submit" className="primary" disabled={saving}>점검 일정 저장</button>
      <button type="button" className="secondary" disabled={saving} onClick={()=>setEditing('')}>취소</button>
     </form>:<button type="button" className="secondary" disabled={saving} onClick={()=>{setEditing(key);setNotice('');}}>{date?'일정 수정':'점검 기준 등록'}</button>)}
    </article>)}
   </>}
  </>}
 </section>;
}
