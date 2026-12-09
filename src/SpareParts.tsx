import DashboardDisclosure from './DashboardDisclosure';
import SparePriceTrends from './SparePriceTrends';
import SparePartEditor from './SparePartEditor';
import {mergeSparePart,useSpareEdits,spareTextFields,spareNumberFields} from './spare-edits';
import {supabase,readableError} from './backend';
import {spareStockStatus} from './spare-parts';
import {useState} from 'react';
import {useSeedSection} from './use-seed-section';
import './spare-parts.css';
export type SparePart={id:string;list:string;code:string;group:string;equipment:string;name:string;spec:string;category?:string;method?:string;supplier:string;leadTime:string;price:number|null;safety:number|null;sourceQuantity:number|null;quantityText:string;sourceAmount:number|null;location:string;sourceStatus:string;note:string;sourceSheet:string;sourceRow:number;verification:string;confirmedQuantity:number|null;unitPrice?:number|null};
export type SparePartsData={sourceFile:string;sourceHash:string;loadedAt:string;sourceDate:string;dateBasis:string;items:SparePart[];notice:string;motorRepairs?:MotorRepairData};
const money=(value:number|null)=>value===null?'미기재':new Intl.NumberFormat('ko-KR').format(value)+'원';
const partCategories: Array<[string, RegExp]> = [
 ['모터 부속·브레이크', /브레이크|라이닝|전자코일/],
 ['모터류', /모터|전동기|motor/i],
 ['전장·센서류', /인버터|엔코더|스위치|센서|전기자재|리모컨|조이스틱/],
 ['구동·이송 부품', /베어링|기어|롤러|롤라|체인|와이어|버켓/],
 ['유압·배관·밸브', /유압|호스|배관|밸브|실린더|가스켓/],
 ['필터·소모품', /필터|라이너|팁|칼날|소모/],
];
const sourceLabels: Record<string,string> = {standard:'표준관리대장',receipt:'접수 원본',consumable:'기타 소모자재'};
const quantityUnits: Record<string,string> = {EA:'개',개:'개',대:'대',SET:'세트',세트:'세트',본:'본',M:'m',롤:'롤'};
const numberFormat = new Intl.NumberFormat('ko-KR');

function quantitySummary(items: SparePart[], confirmed: boolean) {
 const totals = new Map<string, number>();
 let unknownUnit=0, missing=0;
 for (const item of items) {
  const match=item.quantityText?.trim().match(/^(\d+(?:\.\d+)?)\s*(EA|개|대|SET|세트|본|M|롤)$/i);
  const count=confirmed?item.confirmedQuantity:match?Number(match[1]):item.sourceQuantity;
  if (typeof count!=='number'||!Number.isFinite(count)||count<0) {missing++;continue;}
  const unit=match?quantityUnits[match[2].toUpperCase()]:null;
  if (!unit) {unknownUnit++;continue;}
  totals.set(unit,(totals.get(unit)??0)+count);
 }
 return [...Array.from(totals,([unit,count])=>numberFormat.format(count)+unit),...(unknownUnit?[`단위 미기재 ${unknownUnit}항목`]:[]),...(missing&&!confirmed?[`수량 미확인 ${missing}항목`]:[])].join(' · ')||'—';
}

function SparePartsOverview({items, stockReady}:{items:SparePart[];stockReady:boolean}) {
 const summary=new Map<string,Map<string,SparePart[]>>();
 for (const item of items) {
  const category=partCategories.find(([,pattern])=>pattern.test(item.name))?.[0]??'기타 예비품';
  const sources=summary.get(category)??new Map<string,SparePart[]>();
  const group=sources.get(item.list)??[];
  group.push(item);
  sources.set(item.list,group);
  summary.set(category,sources);
 }
 return <DashboardDisclosure label="예비품 현황 한눈에 보기"><section className="card spare-parts" aria-labelledby="spare-overview-title"><div className="card-heading"><div><h2 id="spare-overview-title">예비품 현황 한눈에 보기</h2><p>전체 {items.length}항목{stockReady&&` · 실사 재고 미확인 ${items.filter(item=>item.confirmedQuantity==null).length}항목`}</p></div></div>
 <p className="footnote">품목명 기준으로 분류했습니다. 원본이 다르면 같은 부품이 중복될 수 있어 수량은 원본·단위별로 표시합니다.</p>
 <div className="table-wrap"><table><thead><tr><th scope="col">품목 분류</th><th scope="col">등록 항목</th><th scope="col">원본 기재 수량</th><th scope="col">실사 확인 수량</th></tr></thead><tbody>
 {partCategories.map(([name])=>name).concat('기타 예비품').map(name=>{
  const sources=summary.get(name);
  if (!sources) return null;
  const groups=[...sources];
  return <tr key={name}><th scope="row">{name}</th><td>{groups.reduce((sum,[,group])=>sum+group.length,0)}항목</td><td>{groups.map(([id,group])=><div key={id}>{sourceLabels[id]??id} · {quantitySummary(group,false)}</div>)}</td><td>{stockReady?groups.map(([id,group])=>{const unknown=group.filter(item=>item.confirmedQuantity==null).length;return <div key={id}>{sourceLabels[id]??id} · {unknown===group.length?'미확인 '+unknown+'항목':quantitySummary(group,true)+(unknown?` · 미확인 ${unknown}항목`:'')}</div>;}):'실사 수정 내용 조회 중'}</td></tr>;
 })}
 </tbody></table></div></section></DashboardDisclosure>;
}

type MotorRepairRow = {row:number;date:string;supplier:string;job:string;spec:string;poles:string;quantity:number;unitPrice:number;amount:number;recordMarked:boolean;yearConflict:boolean};
type MotorRepairData = {sourceFile:string;sheet:string;rows:MotorRepairRow[]};
const repairCondition = (row:MotorRepairRow) => [row.job,row.spec,row.poles].join(' · ');

function MotorRepairTrends({data}:{data?:MotorRepairData}) {
 const [supplier,setSupplier]=useState('');
 const [selectedCondition,setSelectedCondition]=useState('');
 const rows=data?.rows??[];
 if (!rows.length) return <section className="card spare-parts"><h2>모터류 수선대장</h2><p>등록된 모터 수리 견적이 없습니다.</p></section>;
 const supplierNames=[...new Set(rows.map(row=>row.supplier))].sort((a,b)=>a.localeCompare(b,'ko'));
 const filtered=rows.filter(row=>!supplier||row.supplier===supplier);
 const years=[...new Set(rows.map(row=>row.date.slice(0,4)))].sort();
 const comparable=rows.filter(row=>row.job&&row.spec&&row.poles&&!row.yearConflict&&row.quantity>0);
 const conditions=[...new Set(comparable.map(repairCondition))].sort((a,b)=>a.localeCompare(b,'ko'));
 const defaultCondition=conditions.find(key=>new Set(comparable.filter(row=>repairCondition(row)===key).map(row=>row.date.slice(0,4))).size>1)??conditions[0];
 const condition=conditions.includes(selectedCondition)?selectedCondition:defaultCondition;
 const comparison=comparable.filter(row=>repairCondition(row)===condition&&(!supplier||row.supplier===supplier));
 const bucket = (items:MotorRepairRow[])=>items.reduce((sum,row)=>sum+row.amount,0);
 const yearly=years.map(year=>{
  const entries=filtered.filter(row=>row.date.startsWith(year));
  const marked=entries.filter(row=>row.recordMarked);
  return {year,quote:entries.length?bucket(entries):null,quoteCount:entries.length,actual:marked.length?bucket(marked):null,actualCount:marked.length};
 });
 const peak=Math.max(1,...yearly.flatMap(({quote,actual})=>[quote??0,actual??0]));
 const tickBase=10**Math.floor(Math.log10(peak/4));
 const step=Math.ceil(peak/(4*tickBase))*tickBase;
 const chartMax=step*4;
 return <DashboardDisclosure label="모터 수리비와 업체별 단가"><section className="card spare-parts">
  <div className="card-heading"><div><h2>모터류 수선대장</h2><p>{data?.sourceFile} · 모터 수리 {rows.length}항목 · 전체 수리 견적 {money(bucket(rows))}</p></div></div>
  <p className="spare-notice">원본 견적 금액 기준입니다. 구매는 제외하고, 연도는 견적일 기준으로 집계합니다. 원본의 실적 확인 표시는 지급액 검증과 별개이며, 부가세 포함 여부는 미확인입니다.</p>
  <div className="pm-controls"><label>업체<select value={supplier} onChange={event=>setSupplier(event.target.value)}><option value="">전체 업체</option>{supplierNames.map(name=><option key={name}>{name}</option>)}</select></label></div>
  <h3 id="motor-repair-yearly-title">연도별 모터 수리비 추이</h3>
  <figure className="motor-repair-figure" aria-labelledby="motor-repair-yearly-title">
   <figcaption><span className="motor-quote-key">수리 견적 합계</span><span className="motor-actual-key">원본 실적 확인 표시</span><span>단위 만원 · 자료 없는 연도는 빈칸</span></figcaption>
   <div className="motor-repair-chart-scroll">
    <div className="motor-repair-chart" aria-hidden="true" style={{minWidth:75+yearly.length*42}}>
     <div className="motor-repair-axis">{[4,3,2,1,0].map(n=><span key={n}>{(n*step/10000).toLocaleString('ko-KR')}</span>)}</div>
     <div className="motor-repair-columns">
      {yearly.map(({year,quote,actual})=><div className="motor-repair-year" key={year}>
       <div className="motor-repair-bars">
        {[quote,actual].map((value,index)=><span key={index} className={index===0?'motor-repair-bar motor-quote-key':'motor-repair-bar motor-actual-key'} style={{height:value===null?0:(value/chartMax)*100+'%'}} title={value===null?'자료 없음':money(value)}/>)}
       </div>
       <span className="motor-repair-year-label">{year}</span>
      </div>)}
     </div>
    </div>
   </div>
  </figure>
  <DashboardDisclosure label="연도별 금액과 항목 수 보기">
   <div className="table-wrap"><table><thead><tr><th scope="col">견적 연도</th><th scope="col">수리 견적</th><th scope="col">원본 실적 확인 표시</th></tr></thead><tbody>{yearly.map(({year,quote,quoteCount,actual,actualCount})=>
    <tr key={year}><th scope="row">{year}년</th><td>{quote===null?'자료 없음':money(quote)+' · '+quoteCount+'항목'}</td><td>{actual===null?'자료 없음':money(actual)+' · '+actualCount+'항목'}</td></tr>
   )}</tbody></table></div>
  </DashboardDisclosure>
  <h3>업체·연도별 모터 수리 단가 추이</h3>
  <p className="footnote">수리 항목, 규격, 극수가 같은 행을 수량으로 가중평균합니다. 규격·극수 미기재나 견적일과 확인연도가 다른 행은 이 비교에서 제외합니다.</p>
  <div className="pm-controls"><label>비교 규격과 수리 항목<select value={condition??''} onChange={event=>setSelectedCondition(event.target.value)}>{conditions.map(key=><option key={key}>{key}</option>)}</select></label></div>
  <div className="table-wrap"><table><thead><tr><th scope="col">업체</th><th scope="col">견적 연도</th><th scope="col">가중평균 견적 단가</th><th scope="col">전년 대비</th><th scope="col">근거</th></tr></thead><tbody>{supplierNames.flatMap(name=>years.map(year=>{
   const selected=comparison.filter(row=>row.supplier===name&&row.date.startsWith(year));
   if (!selected.length) return null;
   const average=(entries:MotorRepairRow[])=>bucket(entries)/entries.reduce((total,row)=>total+row.quantity,0);
   const current=average(selected);
   const previous=average(comparison.filter(row=>row.supplier===name&&row.date.startsWith(String(Number(year)-1))));
   const change=previous>0?(current/previous-1)*100:null;
   return <tr key={name+'-'+year}><th scope="row">{name}</th><td>{year}년</td><td>{money(Math.round(current))}</td><td>{change===null?'비교 자료 없음':(change>0?'+':'')+change.toFixed(1)+'%'}</td><td>{selected.length}항목<small> · {data?.sheet} {selected.map(row=>row.row).join(', ')}행</small></td></tr>;
  }))}</tbody></table></div>
  {!comparison.length&&<p>선택한 업체의 동일 조건 견적이 없습니다.</p>}
 </section></DashboardDisclosure>;
}

export default function SpareParts({initial,isOwner=false}:{initial?:SparePartsData;isOwner?:boolean}){
 const {value,error,loading,reload}=useSeedSection('spareParts',initial),[list,setList]=useState('standard'),[search,setSearch]=useState(''),[group,setGroup]=useState('');
 const [panel,setPanel]=useState<'inventory'|'motor'>('inventory');
 const changes=useSpareEdits(),[editing,setEditing]=useState<{item:SparePart;version:number}|null>(null),[message,setMessage]=useState(''),[history,setHistory]=useState<{id:string;text:string}|null>(null);
 async function showHistory(id:string){setHistory({id,text:'조회 중…'});const {data,error}=await supabase.rpc('hdc_v2_spare_history',{p_id:id});setHistory({id,text:error?readableError(error):(data as {version:number;reason:string;created_at:string;before_patch:Record<string,unknown>;after_patch:Record<string,unknown>}[]).map(h=>`${new Date(h.created_at).toLocaleString('ko-KR')} · 수정 ${h.version} · ${h.reason}\n`+Object.keys(h.after_patch).filter(k=>JSON.stringify(h.before_patch[k])!==JSON.stringify(h.after_patch[k])).map(k=>`${({...spareTextFields,...spareNumberFields} as Record<string,string>)[k]||k}: ${h.before_patch[k]??'원본값'} → ${h.after_patch[k]??'미확인'}`).join('\n')).join('\n\n')||'수정 이력이 없습니다.'});}
 const sourceItems=Array.isArray(value?.items)?value.items:[],items=sourceItems.map(i=>mergeSparePart(i,changes.edits.find(e=>e.part_id===i.id))),inList=items.filter(i=>i.list===list),rows=inList.filter(i=>(!group||i.group===group)&&`${i.code} ${i.name} ${i.equipment} ${i.spec} ${i.location} ${i.supplier}`.toLowerCase().includes(search.toLowerCase()));
 const groups=[...new Set(inList.map(i=>i.group).filter(Boolean))];
 function exportRows(){const cell=(v:unknown)=>{let s=String(v??'');if(/^\s*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};const fields=[['코드','대상설비','부품명','규격','원본기재수량','실사확인수량','안전재고기준','보관위치','조달처','리드타임','관리단가(원)','비고','출처시트','출처행'],...rows.map(i=>[i.code,i.equipment,i.name,i.spec,i.quantityText,i.confirmedQuantity??'미확인',i.safety??'미기재',i.location,i.supplier,i.leadTime,i.unitPrice??'미기재',i.note,i.sourceSheet,i.sourceRow])];const url=URL.createObjectURL(new Blob(['\uFEFF'+fields.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download='예비품_목록.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return <><div className="filter-tabs" aria-label="예비품 자료 구분"><button type="button" aria-pressed={panel==='inventory'} className={panel==='inventory'?'selected':''} onClick={()=>setPanel('inventory')}>예비품 현황</button><button type="button" aria-pressed={panel==='motor'} className={panel==='motor'?'selected':''} onClick={()=>setPanel('motor')}>모터류 수선대장</button></div>{panel==='motor'?<MotorRepairTrends data={value?.motorRepairs}/>:<>{items.length>0&&<SparePartsOverview items={items} stockReady={changes.ready&&!changes.error}/>}<SparePriceTrends initial={initial} isOwner={isOwner}/><DashboardDisclosure label={`예비품 목록 · 조회 ${rows.length}항목`}><section className="card spare-parts"><div className="card-heading"><div><h2>예비품 목록</h2><p>설비·부품·규격·원본 보유수량·안전재고 기준·보관위치·조달정보</p></div><div className="button-row"><button type="button" className="secondary" onClick={exportRows} disabled={!rows.length}>조회 목록 CSV</button><button type="button" className="secondary" disabled={loading} onClick={()=>{void reload();void changes.reload();}}>{loading?'조회 중…':'최신 목록 조회'}</button></div></div>{error&&<p className="error-msg" role="alert">최신 예비품 확인 실패: {error}</p>}{changes.error&&<p className="error-msg" role="alert">수정 내용 확인 실패: {changes.error}</p>}<p className="footnote">{changes.live?'실시간 갱신 연결됨':'실시간 연결 대기 · 15초 간격 재확인'} · {isOwner?'품목별 내용 수정 버튼으로 저장할 수 있습니다.':'수정은 윤여철 공장장 계정에서 가능합니다.'}</p>{message&&<p role="status">{message}</p>}{editing&&<SparePartEditor key={editing.item.id} item={editing.item} version={editing.version} latestVersion={changes.edits.find(e=>e.part_id===editing.item.id)?.version||0} onCancel={()=>setEditing(null)} onSaved={async()=>{await changes.reload();setEditing(null);setMessage('예비품 수정 내용을 서버에 저장했습니다.');}}/>}{value&&<><p className="spare-notice">{value.notice}</p><p className="footnote">원본: {value.sourceFile} · {value.sourceDate} ({value.dateBasis}) · 반영 {new Date(value.loadedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}</p></>}<div className="filter-tabs">{[['standard','표준관리대장'],['receipt','접수 원본'],['consumable','기타 소모자재']].map(([id,label])=><button type="button" key={id} className={list===id?'selected':''} onClick={()=>{setList(id);setGroup('');}}>{label} <span>{items.filter(i=>i.list===id).length}</span></button>)}</div><p className="footnote">분류별로 원본을 구분합니다. 같은 예비품이 여러 시트에 기재됐을 수 있어 수량을 합산하지 않습니다. 입출고·실사 정보가 없으면 현재 재고와 발주 필요수량을 확정하지 않습니다.</p><div className="pm-controls"><label>품목·설비·규격·위치 검색<input value={search} onChange={e=>setSearch(e.target.value)}/></label><label>적용 설비군<select value={group} onChange={e=>setGroup(e.target.value)}><option value="">전체 설비군</option>{groups.map(g=><option key={g}>{g}</option>)}</select></label></div><p>조회 {rows.length}항목 · 실사 재고 미확인 {rows.filter(i=>i.confirmedQuantity===null).length}항목</p>{rows.map(item=><article className="spare-row" key={item.id}><header><div><b>{item.name}</b><p>{item.code||'원본 품목코드 미기재'} · {item.equipment}</p></div><div><span className="tag amber">{spareStockStatus(item)}</span>{isOwner&&<button type="button" className="secondary" disabled={!changes.ready||!!changes.error||!!editing} onClick={()=>{setMessage('');setEditing({item:{...item},version:changes.edits.find(e=>e.part_id===item.id)?.version||0});}}>내용 수정</button>}</div></header><dl><dt>관리 단가</dt><dd>{money(item.unitPrice??null)}</dd><dt>규격·상세사양</dt><dd>{item.spec||'미기재'}</dd><dt>원본 기재 수량</dt><dd>{item.quantityText||'미기재'}{item.sourceStatus&&` · 원본 표기: ${item.sourceStatus}`}</dd><dt>실사 확인 수량</dt><dd>{item.confirmedQuantity??'미확인'}</dd><dt>안전재고 기준</dt><dd>{item.safety??'미기재'}</dd><dt>보관위치</dt><dd>{item.location||'미기재'}</dd><dt>조달처 / 리드타임</dt><dd>{item.supplier||'미기재'} / {item.leadTime||'미기재'}</dd></dl><details><summary>원본 금액·비고·출처</summary><p>원본 단가 {money(item.price)} · 원본 기재 금액 {money(item.sourceAmount)} · 현재 재고금액과 구분</p><p>{item.note||'추가 비고 없음'}</p><p>원본 품목명: {sourceItems.find(i=>i.id===item.id)?.name} · 원본 사양: {sourceItems.find(i=>i.id===item.id)?.spec||'미기재'}</p><p>출처: {item.sourceSheet} · {item.sourceRow}행</p></details>{changes.edits.some(e=>e.part_id===item.id)&&<p className="footnote">공장장 수정 반영 · {new Date(changes.edits.find(e=>e.part_id===item.id)!.updated_at).toLocaleString('ko-KR')}</p>}{isOwner&&<button type="button" className="secondary" onClick={()=>void showHistory(item.id)}>수정 이력 보기</button>}{history?.id===item.id&&<pre className="spare-history">{history.text}</pre>}</article>)}{!rows.length&&!loading&&<p>조회되는 예비품이 없습니다. 검색 조건 또는 원본 반영 상태를 확인하세요.</p>}<p className="footnote">원본 수정·추가 자료는 지정된 설비보전 DB 폴더에서 확인 후 반영합니다. 설비코드가 원본과 운영 자산에서 다를 수 있으므로 이름 유사성만으로 자동 연결하지 않습니다.</p></section></DashboardDisclosure></>}</>;
}
