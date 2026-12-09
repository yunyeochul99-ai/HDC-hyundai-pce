import DashboardDisclosure from './DashboardDisclosure';
import {readFollowUp} from './PriorityFollowUp';
import './cm-improvement.css';
import{useEffect,useState}from'react';
import {supabase} from './backend';import{workIntervalMinutes,type WorkPlan}from'./maintenance';import{useSeedSection}from'./use-seed-section';
export type DataGuide={id:string;title:string;target:string;benefit:string;items:string[];proof:string;equipmentId?:string};
export const dataGuides:DataGuide[]=[
{id:'vibration',title:'1. 진동·FFT + 베어링 온도',target:'송풍기·모터·펌프·감속기',benefit:'상태 변화의 조기 발견 → 정밀점검·계획정비 판단 지원',items:['장비·부품·측정점·축 방향','측정일·회전수·부하·운전 상태','샘플링·대역·단위·부착 방식','진동 RMS·피크·원시 로그 위치','베어링 온도·주변 온도'],proof:'같은 조건의 추세와 정비 전후 재측정. 서로 다른 대역의 가속도와 속도값을 직접 비교하지 않음.'},
{id:'thermal',title:'2. 열화상·접속부·모터 온도',target:'모터·분전반·접속부·베어링',benefit:'과열·방열 불량의 점검 근거 확보 → 돌발 정지 위험 검토',items:['측정점·열화상 사진·촬영 조건','표면 온도·주변 온도','같은 부하의 전류·운전 상태','전회 대비 변화와 확인 조치'],proof:'승인된 측정 절차와 제작사 기준 적용. 열화상 수치만으로 결함 원인을 확정하지 않음.'},
{id:'electric',title:'3. 전류·전력·부하 추세',target:'주요 모터·콤프레셔·송풍기',benefit:'부하 변화·에너지 낭비를 정비 및 운전 조건과 함께 검토',items:['측정일·전류 A·전압 V·전력 kW','가동시간·전력량 kWh','동일 제품 생산수량·단위','인버터 주파수·운전 부하'],proof:'전문 측정과 승인된 절차 적용. 동일 운전 조건·동일 생산 단위 기준으로 전력 사용량 비교.'},
{id:'lubrication',title:'4. 윤활·오일·그리스 이력',target:'베어링·감속기·유압 설비',benefit:'오염·윤활 이상 점검 및 적정 교환 시점 판단 지원',items:['설비·부품·주유점 식별자','윤활제 규격·급유일·기재량·단위','급유 전후 온도·소음·진동','오염·수분·점도 등 시험 결과'],proof:'제작사 규격·급유 기준과 대조. 소모량·부품 사용량은 실제 출고 기록과 연결.'},
{id:'leaks',title:'5. 공압·유압 누설·압력',target:'콤프레셔·실린더·호스·밸브',benefit:'누설·압력 손실과 불필요한 가동 원인을 찾아 개선 검토',items:['누설 위치·사진·확인 방법','운전 압력·차압·압력 단위','무부하 운전시간·가동 조건','보수 전후 같은 조건의 측정값'],proof:'누설량·전력단가·가동시간이 확인되기 전에는 절감 금액을 확정하지 않음.'},
{id:'mechanical',title:'6. 구동부·체결·마모 사진',target:'벨트·체인·롤러·축·커플링',benefit:'반복 풀림·정렬·마모 변화를 관찰해 점검 우선순위 검토',items:['설비·부품코드·측정 위치','동일 위치의 전후 사진','장력·유격·마모량과 단위','제작사 허용 기준·확인 조치'],proof:'허용 기준은 현장 승인본 사용. 임의의 공통 허용값을 모든 설비에 적용하지 않음.'},
{id:'failure',title:'7. 실제 고장·정지·부품·비용',target:'생산 영향·반복 고장·고비용 설비 우선',benefit:'반복 원인과 정비 효과를 검증하고 신뢰성 분석의 기초 데이터 확보',items:['고장 부위·부품 식별자','원인 상태(미확인·추정·확인)·근거','실제 정지 시작·생산 재가동 시각','실제 조치·부품 출고·실제 비용','동일 조건 정비 후 재측정'],proof:'수리시간·대기시간·실제 정지시간을 구분. 운전시간 분모와 확정 고장 이력이 확보된 후 MTBF·고장예측 검토.'}
];
type Row={id:string;assignee?:string;dueDate?:string;updatedAt?:string;createdAt?:string;type:string;equipmentName:string;title:string;status:string;note:string;planning?:WorkPlan};
type ProposalItem={id:string;proposalNo:string;proposalDate:string;title:string;category:string;target:string;purpose:string;signals:string[];checklist:string[];statusNote:string;mappingStatus:'review_pending';source:{file:string;path:string;sha256:string;pages:string}};
type MixRate={spec:string;date:string;external:number;internal:number;pending?:boolean};
type ImpactCase={mixRates?:MixRate[];title:string;period:string;volume:number;external:number;internal:number;history:string;prevention:string;source:string;note:string};
type ConditionBasedCase={
 guide:DataGuide;
 summary:string;
 steps:{title:string;description:string}[];
 impact:string;
 sources:string[];
};
type MaintenanceMethod='tbm'|'cbm'|'dm'|'ir'|'pbm'|'ebm'|'cm'|'mp';
type MaintenanceCase={
 id:string;
 title:string;
 status:string;
 trigger:string;
 action:string;
 effect:string;
 documentDate?:string;
 workDate?:string;
 sources:string[];
 pending?:string;
 recordId?:string;
};
type PreventiveDiagnosisData={reviewedAt:string;notice:string;items:ProposalItem[];priority?:DataGuide;conditionBasedCase?:ConditionBasedCase;methodCases?:Partial<Record<MaintenanceMethod,MaintenanceCase[]>>};
export function PriorityInspection({initial,records,onRecord,onOpen,onStart}:{initial?:PreventiveDiagnosisData;records:Row[];onRecord:(id:string)=>void;onOpen?:()=>void;onStart?:(guide:DataGuide)=>void}){
 const section=useSeedSection<PreventiveDiagnosisData>('preventiveDiagnosis',initial);
 const guide=section.value?.priority;
 if(!guide)return null;
 const linked=records.filter(record=>record.note.split('\n').includes(`[PDM:${guide.id}]`)).sort((a,b)=>(b.updatedAt||b.createdAt||'').localeCompare(a.updatedAt||a.createdAt||''));
 const latest=linked[0];
 const followUp=latest&&readFollowUp(latest.note);
 const status=followUp?.recheck?'재확인 기록 있음':followUp?.decision||(!followUp?.location?'현장 확인 대기':'조치 결정 대기');
 return <section className="card cm-panel" aria-label="지정된 예방점검 사례">
  <div className="section-title"><div><span className="priority-inspection-label">기준자료 지정 사례 · {status}</span><h2>{guide.title}</h2><p>{guide.benefit} · 주요 이슈 자동 순위가 아닌 지정 사례입니다.</p></div>
  {onOpen&&<button className="secondary" type="button" onClick={onOpen}>예방점검 열기</button>}
  {onStart&&<button className="secondary" type="button" onClick={()=>onStart(guide)}>후속 점검 초안</button>}</div>
  {latest&&<div className="fft-limit"><p><strong>최근 작업 {latest.status}</strong> · {latest.assignee||'담당 미지정'} · {latest.dueDate||'기한 미지정'}</p>
   {followUp?.location&&<p>확인 위치 · {followUp.location}</p>}
   {followUp?.decision&&<p>조치 결정 · {followUp.decision}</p>}
   <p>다음 조치 · {followUp?.nextAction||'현장 확인 후 입력'}</p>
   {followUp?.recheck&&<p>재확인 · {followUp.recheck}</p>}
   <button className="secondary" type="button" onClick={()=>onRecord(latest.id)}>최근 작업 열기</button>
  </div>}
  {onStart&&<><ul>{guide.items.map(item=><li key={item}>{item}</li>)}</ul><p>{guide.proof}</p></>}
 </section>;
}

function useConfidentialImpact(){
 const [value,setValue]=useState<ImpactCase|null>(null);
 const [status,setStatus]=useState<'loading'|'ready'|'error'>('loading');
 useEffect(()=>{
  let active=true;
  const read=async()=>{
   const {data,error}=await supabase.rpc('hdc_v2_confidential_impact_case');
   if(active){setValue(error?null:data as ImpactCase|null);setStatus(error?'error':'ready');}
  };
  void read().catch(()=>{if(active)setStatus('error');});
  return ()=>{active=false;};
 },[]);
 return {value,status};
}
function ConfidentialImpactPlaceholder({status}:{status:string}){
 return <section className="card cm-panel" aria-label="대외비 비용"><h2>설비 정지 손해 <span className="tag red confidential-cost-label">대외비</span></h2>
 <p>{status==='loading'?'열람 권한 확인 중…':status==='error'?'비용 자료를 확인할 수 없습니다.':'대외비'}</p></section>;
}
export function HistoricalLossCard(){
 const {value,status}=useConfidentialImpact();
 const amount=value&&value.volume>0?Math.round(value.external-value.internal).toLocaleString('ko-KR')+'원':null;
 return <article className="ob-metric risk">
  <small>과거 생산 차질 추가 비용 · 대외비</small>
  <strong>{amount??(status==='loading'?'조회 중':status==='error'?'조회 불가':'대외비')}</strong>
  <p>{amount&&value?`B/P 외부 레미콘 · ${value.period}`:'배치플랜트 외부 생산 사례'}</p>
 </article>;
}

export function CostImpactSummary({initial,onEvidence,onDraft}:{initial?:PreventiveDiagnosisData;onEvidence:()=>void;onDraft:(guide:DataGuide,note:string)=>void}){
 const section=useSeedSection<PreventiveDiagnosisData>('preventiveDiagnosis',initial);
 const [quantities,setQuantities]=useState<Record<string,string>>({});
 const [scenarioDate,setScenarioDate]=useState('');
 const confidential=useConfidentialImpact();
 const comparison=confidential.value;
 if(!comparison)return <ConfidentialImpactPlaceholder status={confidential.status}/>;
 if(comparison.volume<=0)return null;
 const won=(value:number)=>Math.round(value).toLocaleString('ko-KR')+'원';
 const difference=comparison.external-comparison.internal;
 const rates=comparison.mixRates||[];
 const rows=rates.map(rate=>{
  const key=rate.spec+' '+rate.date;
  const amount=quantities[key]||'';
  const volume=Number(amount);
  const valid=amount!==''&&Number.isFinite(volume)&&volume>=0;
  return {rate,key,amount,volume,valid,cost:valid?volume*(rate.external-rate.internal):null};
 });
 const entered=rows.filter(row=>row.amount!=='');
 const valid=entered.length>0&&entered.every(row=>row.valid);
 const volume=entered.reduce((sum,row)=>sum+row.volume,0);
 const total=entered.reduce((sum,row)=>sum+(row.cost??0),0);
 const guide=section.value?.priority;
 const canDraft=valid&&Number.isFinite(total)&&Number.isFinite(volume)&&!!scenarioDate&&!!guide?.equipmentId;
 function openDraft(){
  if(!canDraft||!guide)return;
  const details=entered.map(({rate,volume})=>`- ${rate.spec} · 비교표 발주일 ${rate.date} · ${volume} m³`);
  onDraft(guide,[
   '정지 시 외부 레미콘 대체 계획',`시나리오 날짜 ${scenarioDate} · 합계 ${volume.toLocaleString('ko-KR')} m³`,
   ...details, '금액 산정 근거 · 권한 계정으로 설비 정지 손해 화면에서 조회',
  ].join('\n'));
 }
 return <section className="card cm-panel" aria-label="설비 정지 손해">
  <div className="section-title"><div><h2>설비 정지 손해 <span className="tag red confidential-cost-label">대외비</span></h2><p>시멘트 엘리베이터 정지 시 외부 레미콘 대체 비용을 배합별로 합산합니다.</p></div><button className="secondary" type="button" onClick={onEvidence}>비용 사례 및 점검 보기</button></div>
  <div className="fft-limit">
   <span className="tag amber">일별 추가 비용 추정</span>
   <h3 style={{fontSize:'clamp(1.55rem,4vw,2.5rem)',color:'#9f1239',margin:'8px 0'}} aria-live="polite">{!entered.length?'규격별 물량 입력':valid&&Number.isFinite(total)?`약 ${won(total)}/일`:'입력값 확인 필요'}</h3>
   <label>정지 가정일<input type="date" value={scenarioDate} onChange={event=>setScenarioDate(event.target.value)}/></label>
   <div className="table-wrap"><table><thead><tr><th scope="col">배합 규격 · 기준 발주일</th><th scope="col">단가 차이 (원/m³)</th><th scope="col">대체 물량 (m³/일)</th><th scope="col">추정 추가 비용</th></tr></thead>
   <tbody>{rows.map(({rate,key,amount,cost})=><tr key={key}><th scope="row">{key}{rate.pending&&<small> · 원본 행 금액 대조 필요</small>}</th>
   <td>{won(rate.external-rate.internal)}<small> · 외부 {won(rate.external)} / 당사 {won(rate.internal)}</small></td>
   <td><input type="number" min="0" step="any" value={amount} aria-label={key+' 대체 물량'} onChange={event=>setQuantities(previous=>({...previous,[key]:event.target.value}))}/></td><td>{cost===null?'—':won(cost)}</td></tr>)}</tbody></table></div>
   {valid&&<p>대체 물량 합계 <strong>{volume.toLocaleString('ko-KR')} m³/일</strong></p>}
   <p>같은 규격에 기준일이 여러 개면 이번 물량에 적용할 행에만 입력하세요. 과거 단가 기준 추정이며 수리비와 납기 손해는 별도입니다.</p>
   <button className="primary" type="button" disabled={!canDraft} onClick={openDraft}>배합·물량을 작업 초안에 담기</button>
   <p className="footnote">정지 가정일과 대체 물량을 입력하면 점검 초안을 열 수 있습니다. 담당자 지정과 저장은 작업 양식에서 진행합니다. 공용 작업기록에는 규격과 물량만 기록됩니다.</p>
  </div>
  <p><strong>과거 B.P 외부 생산 추가 비용 {won(difference)}</strong> · {comparison.period} · {comparison.volume} m³</p>
  <p>외부 레미콘 {won(comparison.external)} / 당사 생산비 비교 기준 {won(comparison.internal)}</p>
 </section>;
}

export function PreventiveImpact(){
 const {value,status}=useConfidentialImpact();
 if(!value)return <ConfidentialImpactPlaceholder status={status}/>;
 const won=(amount:number)=>amount.toLocaleString('ko-KR')+'원';
 return <section className="card cm-panel" aria-label="생산 차질 비용 사례">
  <div className="section-title"><div><h2>{value.title} <span className="tag red confidential-cost-label">대외비</span></h2><p>{value.period} · 외부 사용 {value.volume} m³</p></div></div>
  <div className="cm-metrics"><div>외부 레미콘 금액<b>{won(value.external)}</b></div><div>당사 생산비 비교 기준<b>{won(value.internal)}</b></div><div>외부 사용 추가 비용<b>{won(value.external-value.internal)}</b></div></div>
  <p>{value.history}</p><p><strong>예방정비 적용</strong> · {value.prevention}</p>
  <details><summary>비교 근거 및 확인 사항</summary><p>{value.source}</p><p>{value.note}</p></details>
 </section>;
}
export function MaintenanceMethodCases({method,initial,onRecord,onInterviews,records}:{
 method:MaintenanceMethod;
 initial?:PreventiveDiagnosisData;
 onRecord:(id:string)=>void;
 onInterviews?:()=>void;
 records:Row[];
}){
 const {value,loading,error,reload}=useSeedSection<PreventiveDiagnosisData>('preventiveDiagnosis',initial);
 const cases=value?.methodCases?.[method]||[];
 return <section id="method-case-details" tabIndex={-1} className="card cm-panel" aria-label={method.toUpperCase()+' 사례'}>
  <div className="section-title"><h2>{method.toUpperCase()} · 현장 보전 사례</h2>
   {onInterviews&&<button type="button" className="secondary" onClick={onInterviews}>오늘 예방점검·일일 인터뷰 열기 ↗</button>}
  </div>
  {error&&<p role="alert">사례 조회 실패 <button type="button" className="secondary" onClick={()=>void reload()}>다시 조회</button></p>}
  {!cases.length&&!error&&<p role="status">{loading?'사례 조회 중…':'등록된 사례가 없습니다.'}</p>}
  {cases.map(item=><article key={item.id} className="cm-item">
   <span className="tag green cbm-case-label">{item.status}</span>
   <h3>{item.title}</h3>
   <ol className="cm-metrics cbm-case-steps">
    <li><strong>판단 근거</strong><p>{item.trigger}</p></li>
    <li><strong>작업·대책</strong><p>{item.action}</p></li>
    <li><strong>생산·품질 효과</strong><p>{item.effect}</p></li>
   </ol>
   {(item.documentDate||item.workDate)&&<p>{item.documentDate&&<>품의일 <time dateTime={item.documentDate}>{item.documentDate}</time></>}{item.documentDate&&item.workDate&&' · '}{item.workDate&&<>작업일 <time dateTime={item.workDate}>{item.workDate}</time></>}</p>}
   <DashboardDisclosure label="원본 근거와 확인 사항">
    <ul>{item.sources.map(source=><li key={source}>{source}</li>)}</ul>
    {item.pending&&<p><strong>확인 대기</strong> · {item.pending}</p>}
   </DashboardDisclosure>
   {item.recordId&&records.some(record=>record.id===item.recordId)&&<button type="button" className="secondary" onClick={()=>onRecord(item.recordId!)}>기존 작업 기록 열기 ↗</button>}
  </article>)}
 </section>;
}

const overviewMethods=[
 ['cbm','상태보전','cbm'],
 ['tbm','주기보전','tbm'],
 ['dm','일상보전','dm'],
 ['ir','분해점검형 보전','ir'],
 ['pbm','계획사후보전','pbm'],
 ['ebm','긴급사후보전','completion'],
 ['cm','개량보전','cm'],
 ['mp','보전예방','mp'],
] as const;

export function MaintenanceCaseOverview({initial,onOpen}:{initial?:PreventiveDiagnosisData;onOpen:(page:string)=>void}){
 const {value,loading,error,reload}=useSeedSection<PreventiveDiagnosisData>('preventiveDiagnosis',initial);
 const featured=value?.conditionBasedCase;
 const cards=overviewMethods.flatMap(([method,label,page])=>{
  if(method==='cbm'&&featured){
   return [{method,label,page,title:featured.guide.title,summary:featured.summary,status:'현장 운영 방식'}];
  }
  const item=value?.methodCases?.[method]?.[0];
  return item?[{method,label,page,title:item.title,summary:item.effect,status:item.status}]:[];
 });

 return <section className="card cm-panel maintenance-case-overview" aria-labelledby="maintenance-case-overview-heading">
  <h2 id="maintenance-case-overview-heading">보전방식별 대표 사례</h2>
  {error&&<p role="alert">사례 조회 실패 <button type="button" className="secondary" onClick={()=>void reload()}>다시 조회</button></p>}
  {!cards.length&&!error&&<p role="status">{loading?'사례 조회 중…':'등록된 사례가 없습니다.'}</p>}
  <div className="maintenance-case-grid">
   {cards.map(card=><button key={card.method} type="button" className="maintenance-case-card" onClick={()=>onOpen(card.page)}>
    <span className="tag green cbm-case-label">{card.label} [{card.method.toUpperCase()}]</span>
    <strong>{card.title}</strong>
    <span>{card.summary}</span>
    <small>{card.status}</small>
    <span className="maintenance-case-link">사례와 근거 보기 ↗</span>
   </button>)}
  </div>
 </section>;
}

export function ConditionBasedMaintenance({initial,onStart,onInterviews}:{initial?:PreventiveDiagnosisData;onStart:(guide:DataGuide)=>void;onInterviews:()=>void}){
 const {value,loading,error,reload}=useSeedSection<PreventiveDiagnosisData>('preventiveDiagnosis',initial);
 const item=value?.conditionBasedCase;
 return <>
  {error&&<div className="card" role="alert">상태보전 사례를 조회하지 못했습니다. <button type="button" className="secondary" onClick={()=>void reload()}>다시 조회</button></div>}
  {item
   ? <ConditionBasedCaseDetails item={item} onStart={onStart} onInterviews={onInterviews}/>
   : !error&&<p className="card" role="status">{loading?'상태보전 사례 조회 중…':'등록된 상태보전 사례가 없습니다.'}</p>}
 </>;
}

function ConditionBasedCaseDetails({item,onStart,onInterviews}:{item:ConditionBasedCase;onStart:(guide:DataGuide)=>void;onInterviews:()=>void}){
 return <section id="cbm-case-featured" tabIndex={-1} className="card cm-panel">
  <div className="section-title">
   <div><span className="tag green cbm-case-label">상태보전 사례</span><h2>{item.guide.title}</h2><p>{item.summary}</p></div>
  </div>
  <ol className="cm-metrics cbm-case-steps">
   {item.steps.map(step=><li key={step.title}><strong>{step.title}</strong><p>{step.description}</p></li>)}
  </ol>
  <p><strong>생산·품질 보호</strong> · {item.impact}</p>
  <div className="cbm-case-actions">
   <button type="button" className="secondary" onClick={onInterviews}>오늘 예방점검 · 인터뷰 열기 ↗</button>
   <button type="button" className="secondary" onClick={()=>onStart(item.guide)}>라이너 후속 점검 초안</button>
  </div>
  <DashboardDisclosure label="품의 근거와 효과 확인">
   <ul>{item.sources.map(source=><li key={source}>{source}</li>)}</ul>
   <p><strong>비용 효과 검증 대기</strong> · 완료 기록에 실제 정지·재가동 시각, 교체 부품 출고 내역, 실제 비용과 품질 확인을 남깁니다. 비교 가능한 작업과 증빙이 확보되면 비용 효과를 검증합니다.</p>
  </DashboardDisclosure>
 </section>;
}

export default function PreventiveData({records,onStart,onRecord,onFFT,initial}:{records:Row[];onStart:(g:DataGuide)=>void;onRecord:(id:string)=>void;onFFT:()=>void;initial?:PreventiveDiagnosisData}){
 const proposals=useSeedSection<PreventiveDiagnosisData>('preventiveDiagnosis',initial);const[query,setQuery]=useState('');const ops=records.filter(r=>r.type==='workorder'),done=ops.filter(r=>r.status==='완료'),confirmed=done.filter(r=>r.planning?.failureCauseStatus==='확인'&&r.planning.failureEvidence?.trim()),stops=done.filter(r=>{const p=r.planning;return p&&(workIntervalMinutes(p.downtimeStartAt||'',p.downtimeEndAt||'')??0)>0});
 return <><PriorityInspection initial={initial} records={ops} onRecord={onRecord} onStart={onStart}/><PreventiveImpact/><section className="card cm-panel"><div className="section-title"><div><h2>예방보전 데이터 · 수집부터 정비 효과까지</h2><p>측정 → 동일 조건 추세 → 정밀점검 → 승인·정비 → 원인 확인·재측정</p></div><button className="secondary" onClick={onFFT}>FFT 보고서 보기 ↗</button></div><div className="cm-metrics"><div>저장 보전 작업<b>{ops.length}건</b></div><div>완료 작업<b>{done.length}건</b></div><div>확정 원인·근거 입력<b>{confirmed.length}건</b></div><div>실제 정지구간 입력<b>{stops.length}건</b></div></div><p>고장 시점·잔여 수명·고장확률은 현재 자료만으로 확정하지 않습니다. 먼저 중요 설비 몇 대의 장비코드·부품·측정점을 정하고 동일 조건의 실측값과 정비 결과를 누적하세요.</p>{(proposals.loading||proposals.error||(proposals.value?.items?.length||0)>0)&&<DashboardDisclosure label="품의서 자동 분류 · 진단 후보"><section className="fft-limit pdm-proposals"><div className="section-title"><div><h3>품의서 자동 분류 · 진단 후보 {proposals.value?.items?.length||0}건</h3><p>{proposals.value?.notice||'품의서 구매·개선 근거를 예방진단 후보로 분류합니다.'}</p></div><button className="secondary" onClick={()=>void proposals.reload()} disabled={proposals.loading}>{proposals.loading?'조회 중…':'최신 분류 조회'}</button></div>{proposals.error&&<p role="alert" className="error-msg">분류자료 조회 실패: {proposals.error}</p>}{(proposals.value?.items||[]).map(item=><article className="cm-item pdm-proposal" key={item.id}><div className="section-title"><div><span className="tag amber">설비 연결·완료 확인 필요</span><h3>{item.title}</h3><p>{item.proposalNo} · {item.proposalDate} · {item.category}</p></div><button className="secondary" onClick={()=>onStart({id:`proposal-${item.id}`,title:`${item.target} · 후속 확인`,target:item.target,benefit:item.purpose,items:item.checklist,proof:`품의서 ${item.source.file} ${item.source.pages}쪽 근거. 설치·수리 완료와 현장 측정은 별도 확인이 필요합니다.`})}>후속 점검 초안</button></div><dl className="pdm-proposal-meta"><dt>대상</dt><dd>{item.target} · 자산코드 확인 필요</dd><dt>예방 근거</dt><dd>{item.purpose}</dd><dt>점검 후보</dt><dd>{item.checklist.join(' · ')}</dd><dt>기록 상태</dt><dd>{item.statusNote}</dd><dt>원본</dt><dd>{item.source.path} · {item.source.pages}쪽</dd></dl><p className="footnote">품의서는 구매·개선 근거입니다. 실제 결함·현재 위험도·설치/수리 완료를 뜻하지 않습니다. 초안은 기존 접수·검토·승인 절차에서 확인하세요.</p></article>)}</section></DashboardDisclosure>}<section className="fft-limit"><h3>데이터 준비와 다음 행동</h3><ul><li>측정값은 운전 상태·부하·단위·대역이 같은 기록끼리 비교합니다.</li><li>이상 징후는 담당자가 정밀점검 필요성을 검토하고 기존 작업계획·승인 절차로 연결합니다.</li><li>고장 원인은 추정과 확인을 구분하고, 실제 정지시간은 수리 소요시간과 별도로 기록합니다.</li><li>결과·출고·실사 재고가 부족하면 자재 수요와 투자 회수액을 추정값으로 확정하지 않습니다.</li></ul></section><DashboardDisclosure label="수집 아이디어 검색"><label>아이디어 검색어<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="진동, 온도, 전류, 윤활, 누설, 정지…"/></label>{dataGuides.filter(g=>(g.title+g.target+g.benefit).includes(query)).map(g=>{const linked=ops.filter(r=>r.note.includes(`[PDM:${g.id}]`));return <article className="cm-item" key={g.id}><div className="section-title"><div><h3>{g.title}</h3><p>{g.target}</p></div><button className="secondary" onClick={()=>onStart(g)}>수집·점검 계획 작성</button></div><p><b>기대 효과:</b> {g.benefit}</p><ul>{g.items.map(i=><li key={i}>{i}</li>)}</ul><p className="footnote">{g.proof}</p><p>연결 작업 {linked.length}건 · 실행·측정값은 승인 후 완료 등록에서 기록</p>{linked.map(r=><button className="planning-task" key={r.id} onClick={()=>onRecord(r.id)}>{r.equipmentName} · {r.title} · {r.status} ↗</button>)}</article>})}</DashboardDisclosure><h3>타사 시스템에서 참고한 운영 방식</h3><div className="table-wrap"><table><thead><tr><th>참고</th><th>운영 방식</th><th>당사 반영·보완 범위</th></tr></thead><tbody><tr><td>Jump 샘플 보고서</td><td>월간 비교·반복 고장·미조치·자재·작업 흐름</td><td>월간 요약·우선 확인·비용 분석과 원인·정지시간 입력. 샘플 수치는 사용하지 않음.</td></tr><tr><td><a href="https://www.ibm.com/docs/en/masv-and-l/maximo-manage/cd?topic=monitoring-creating-measurement-point-records" target="_blank" rel="noreferrer">IBM Maximo</a></td><td>장비·측정점·단위·한계와 작업계획 연결</td><td>FFT 조건·측정 한계 표시, 출처 기반 점검 계획 작성. 자동 경보·자동 작업 발행은 구현한 것으로 표시하지 않음.</td></tr><tr><td><a href="https://help.getmaintainx.com/set-up-usage-based-maintenance" target="_blank" rel="noreferrer">MaintainX</a></td><td>누적 가동시간·사용량 기반 정비</td><td>가동시간·사용량 수집 항목 제안. 실제 계량 이력이 없으므로 사용량 기반 자동 일정 산출은 준비 단계.</td></tr></tbody></table></div><p className="footnote">기술 배경: <a href="https://www.energy.gov/sites/prod/files/2020/04/f74/omguide_complete_w-eo-disclaimer.pdf" target="_blank" rel="noreferrer">미국 DOE O&amp;M Best Practices</a>. 장비별 기준·측정 주기·경보 한계는 제작사·현장 검토 후 정합니다. 이 목록은 개선 제안이며 실제 측정·절감 실적이 아닙니다.</p></section></>;
}
