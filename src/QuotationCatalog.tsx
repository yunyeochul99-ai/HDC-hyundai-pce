import DashboardDisclosure from './DashboardDisclosure';
import {useState} from 'react';
import {useSeedSection} from './use-seed-section';
import {supabase,readableError} from './backend';
import {PriceGraph} from './SparePriceTrends';
import {priceTrend,type PricePoint} from './price-trend';
import type {SparePartsData} from './SpareParts';
import './spare-price-trends.css';
export type QuoteSupplier={id:string;name:string;phone:string;fax:string;email:string;contact:string;note:string;sources:{documentId:string;page:number}[]};
export type QuotePrice={id:string;documentId:string;page:number;supplierId:string;name:string;spec:string;date:string;amount:number;quantity:number;unit:string;currency:string;vat:string;kind:string;comparisonGroup:string;note:string};
export type QuoteCatalogData={checkedAt:string;root:string;notice:string;documents:{id:string;paths:string[];pageCount:number;reviewState:string;method:string;verifiedScopes:string[];note:string}[];suppliers:QuoteSupplier[];prices:QuotePrice[];stats:{sourceFiles:number;uniqueDocuments:number;ocrPages:number;nativeTextFiles:number;reviewedScopes:number;pendingDocuments:number}};
const fmt=(n:number)=>n.toLocaleString('ko-KR',{maximumFractionDigits:2});
const vatLabel=(vat:string)=>vat==='included'?'포함':vat==='excluded'?'별도':'미확인';
const quoteItemKey=(p:QuotePrice)=>JSON.stringify([p.name,p.spec,p.unit,p.currency,p.vat,p.kind,p.quantity]);

function SupplierPriceTrends({data,selected,onSelect}:{data:QuoteCatalogData;selected:string;onSelect:(key:string)=>void}) {
 const byItem = new Map<string,QuotePrice[]>();
 for (const price of data.prices) {
  const key=quoteItemKey(price);
  const rows=byItem.get(key)??[];
  rows.push(price);
  byItem.set(key,rows);
 }
 const items=[...byItem].map(([key,rows])=>{
  const suppliers=new Map<string,QuotePrice[]>();
  for (const price of rows) {
   const series=suppliers.get(price.supplierId)??[];
   series.push(price);
   suppliers.set(price.supplierId,series);
  }
  const series=[...suppliers].flatMap(([id,prices])=>{
   const supplier=data.suppliers.find(item=>item.id===id);
   if(!supplier) return [];
   const trend=priceTrend(prices.map(p=>({
    id:p.id,part_id:key,price_date:p.date,amount:p.amount,unit:p.unit,vat:p.vat,
    kind:p.kind,supplier:supplier.name,spec:p.spec,evidence:'',supersedes:null,created_at:p.date
   })));
   return trend.last?[{id,name:supplier.name,trend,prices:prices.slice().sort((a,b)=>b.date.localeCompare(a.date)||b.amount-a.amount)}]:[];
  }).sort((a,b)=>b.trend.last!.amount-a.trend.last!.amount||a.name.localeCompare(b.name,'ko'));
  return {key,price:rows[0],series,highest:series[0]?.trend.last?.amount??0};
 }).filter(item=>item.series.length).sort((a,b)=>b.highest-a.highest||a.price.name.localeCompare(b.price.name,'ko'));
 const graphSeries=(item:typeof items[number])=>item.price.currency==='KRW'?item.series.filter(({trend})=>trend.series.length>1&&!trend.ambiguous):[];
 const current=items.find(item=>item.key===selected)??items.find(item=>graphSeries(item).length>0)??items[0];
 if(!current) return <section><h3>품목별 업체 단가 추이</h3><p>비교할 견적 단가가 없습니다.</p></section>;
 const {price,series}=current;
 const formatPrice=(amount:number)=>fmt(amount)+(price.currency==='KRW'?'원':' '+price.currency)+'/'+price.unit;
 return <section>
  <h3>품목별 업체 단가 추이</h3>
  <div className="pm-controls"><label>비교 품목<select value={current.key} onChange={e=>onSelect(e.target.value)}>{items.map(item=><option value={item.key} key={item.key}>{item.price.name} · {item.price.spec||'규격 미기재'} · {item.price.quantity}{item.price.unit} · VAT {vatLabel(item.price.vat)} · {item.price.kind==='quote'?'견적':item.price.kind==='actual'?'실적':item.price.kind} · {fmt(item.highest)}{item.price.currency==='KRW'?'원':' '+item.price.currency}/{item.price.unit}</option>)}</select></label></div>
  <p className="footnote">품목과 업체는 최신 단가가 큰 순서로 표시합니다. 품명·규격·단위·통화·부가세·가격 종류·견적수량이 같은 기록을 묶습니다.</p>
  {graphSeries(current).map(({id,name,trend})=><article key={id} className="quote-supplier"><h4>{name}</h4><PriceGraph points={trend.series}/></article>)}
  <div className="table-wrap"><table><thead><tr><th scope="col">업체</th><th scope="col">최신 단가</th><th scope="col">최신 견적일</th><th scope="col">최초 대비</th><th scope="col">이력</th></tr></thead><tbody>{series.map(({id,name,trend})=><tr key={id}><th scope="row">{name}</th><td><strong>{formatPrice(trend.last!.amount)}</strong></td><td>{trend.last!.price_date}</td><td>{trend.series.length<2||trend.ambiguous||trend.percent===null?'—':(trend.percent>0?'+':'')+fmt(trend.percent)+'%'}</td><td>{trend.series.length}개 날짜 · {trend.label}</td></tr>)}</tbody></table></div>
  {series.map(({id,name,prices})=><article key={id} className="quote-supplier">
   <h4>{name}</h4>


   <details><summary>날짜별 견적 근거 {prices.length}건</summary>{prices.map(p=><p key={p.id}>{p.date} · {formatPrice(p.amount)} · 견적수량 {p.quantity}{p.unit}<br/><small>{p.note}<br/>{data.documents.find(d=>d.id===p.documentId)?.paths[0]||'출처 미확인'} · {p.page}쪽</small></p>)}</details>
  </article>)}
 </section>;
}

export default function QuotationCatalog({initial,spares,isOwner=false,compact=false,onOpen}:{initial?:QuoteCatalogData;spares?:SparePartsData;isOwner?:boolean;compact?:boolean;onOpen?:()=>void}){
 const source=useSeedSection('quotationCatalog',initial),[search,setSearch]=useState(''),[group,setGroup]=useState(''),[selected,setSelected]=useState(''),[part,setPart]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const data=source.value,groups=[...new Set((data?.prices||[]).map(p=>p.comparisonGroup).filter(Boolean))];
 const points=(id:string):PricePoint[]=>(data?.prices||[]).filter(p=>p.comparisonGroup===id).map(p=>({id:p.id,part_id:id,price_date:p.date,amount:p.amount,unit:p.unit,vat:p.vat,kind:p.kind,supplier:data?.suppliers.find(s=>s.id===p.supplierId)?.name||'',spec:p.spec,evidence:data?.documents.find(d=>d.id===p.documentId)?.paths[0]||'',supersedes:null,created_at:p.date}));
 const signals=groups.map(id=>({id,trend:priceTrend(points(id)),first:data!.prices.find(p=>p.comparisonGroup===id)!}));

 const match=(text:string)=>text.toLowerCase().includes(search.trim().toLowerCase()),supplier=(id:string)=>data?.suppliers.find(s=>s.id===id),path=(id:string)=>data?.documents.find(d=>d.id===id)?.paths[0]||'출처 미확인';
 const entry=data?.prices.find(p=>p.id===selected);
 async function link(){if(!entry||!part||busy)return;setBusy(true);try{const s=supplier(entry.supplierId);const r=await supabase.rpc('hdc_v2_spare_price_save',{p_id:entry.id,p_part:part,p_date:entry.date,p_amount:entry.amount,p_unit:entry.unit,p_vat:entry.vat,p_kind:entry.kind,p_supplier:s?.name||'',p_spec:entry.spec,p_evidence:`원본 ${data!.root}\\${path(entry.documentId)} / ${entry.page}쪽. ${entry.name}. ${entry.note} 관리자 수동 설비·품목 연결.`,p_supersedes:null});if(r.error)throw Error(readableError(r.error));setMessage('선택 품목에 견적 근거를 연결했습니다. 예비품 목록의 최신 이력 조회에서 품의서를 작성하세요.');}catch(e){setMessage((e instanceof Error?e.message:'연결 실패')+' · 연결 품목과 기존 이력을 확인하세요.');}finally{setBusy(false);}}
 function csv(){if(!data)return;const cell=(v:unknown)=>'"'+String(v??'').replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"',rows=[['업체명','전화(원본표기)','팩스','이메일','담당자','주의사항','원본근거'],...data.suppliers.map(s=>[s.name,s.phone,s.fax,s.email,s.contact,s.note,s.sources.map(r=>path(r.documentId)+' '+r.page+'쪽').join(' / ')])];const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='견적업체_연락처.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 if(!data)return <DashboardDisclosure label="품목별 업체 단가 추이"><section className="card price-panel"><h2>견적·업체 검토</h2><p role="status">{source.error||'비공개 견적 자료 조회 중…'}</p><button className="secondary" onClick={source.reload}>다시 조회</button></section></DashboardDisclosure>;
 return <DashboardDisclosure label="품목별 업체 단가 추이"><section className="card price-panel"><div className="card-heading"><div><h2>견적·업체 연락처 · 단가 근거</h2><p>검토 {new Date(data.checkedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})} · 원본 {data.root}</p></div>{compact?<button className="primary" onClick={onOpen}>업체·견적 추이 보기 ↗</button>:<div className="button-row"><button className="secondary" onClick={source.reload}>최신 검토 조회</button><button className="secondary" onClick={csv}>업체 연락처 CSV</button></div>}</div>{source.error&&<p role="alert">최신 조회 실패: {source.error}</p>}<p><b>연락처 정리 {data.suppliers.length}개 업체 · 확인 단가 {data.prices.length}행</b> · 원본 후보 {data.stats.sourceFiles}개 / 중복 제외 {data.stats.uniqueDocuments}개</p><p className="report-data-note">문자 판독 {data.stats.nativeTextFiles}개 · 로컬 OCR {data.stats.ocrPages}쪽. 일부 항목 대조 {data.stats.reviewedScopes}개 문서 · 값 확정 대기 {data.stats.pendingDocuments}개. ‘일부 대조’는 문서 전체 검증 완료가 아닙니다.</p>{compact?<div>{signals.filter(s=>(s.trend.delta||0)>0).map(s=><button className="price-signal" key={s.id} onClick={onOpen}><b>{s.first.name} · {s.first.spec}</b><span>{supplier(s.first.supplierId)?.name} · 최초 대비 +{fmt(s.trend.percent||0)}% · {s.trend.series.length}개 날짜</span></button>)}<p className="footnote">규격·단위·수량 할인 조건 차이를 원본과 대조하세요. 2회 가격 차이는 미래 상승 추세 확정이 아닙니다.</p></div>:<><p>{data.notice}</p><label>업체·연락처·품목·규격·원본 검색<input value={search} onChange={e=>setSearch(e.target.value)}/></label><SupplierPriceTrends data={data} selected={group} onSelect={setGroup}/><DashboardDisclosure label="확인 단가 목록 · 금액 큰 순"><div className="table-wrap"><table><thead><tr><th>견적일</th><th>업체 / 품목·규격</th><th>기재 단가</th><th>견적수량</th><th>주의·출처</th></tr></thead><tbody>{data.prices.filter(p=>match(`${supplier(p.supplierId)?.name} ${p.name} ${p.spec} ${path(p.documentId)}`)).sort((a,b)=>b.amount-a.amount||b.date.localeCompare(a.date)).map(p=><tr key={p.id}><td>{p.date}</td><td>{supplier(p.supplierId)?.name}<br/><b>{p.name}</b><br/>{p.spec}</td><td>{fmt(p.amount)}원/{p.unit}<br/>VAT {p.vat==='included'?'포함':'별도'}</td><td>{p.quantity}{p.unit}</td><td>{p.note}<details><summary>원본 근거</summary><p>{path(p.documentId)} · {p.page}쪽</p></details>{isOwner&&<button className="secondary" onClick={()=>{setSelected(p.id);setPart('');setMessage('아래에서 실제 같은 규격의 예비품을 선택한 후 연결하세요.');}}>예비품 연결 검토</button>}</td></tr>)}</tbody></table></div>{isOwner&&entry&&<div className="price-entry"><h3>견적 근거와 기존 예비품 연결</h3><p>{entry.name} · {entry.spec} · {entry.date} · {fmt(entry.amount)}원/{entry.unit}</p><p>품목코드·실제 설비·포장 수량·동일 규격을 직접 대조하세요. 이름만으로 연결하지 않습니다. 새 예비품·발주·입고·승인은 생성하지 않습니다.</p><label>검증한 동일 예비품<select value={part} disabled={busy} onChange={e=>setPart(e.target.value)}><option value="">직접 확인 후 선택</option>{(spares?.items||[]).map(i=><option value={i.id} key={i.id}>{i.code||i.id} · {i.name} · {i.spec}</option>)}</select></label><button className="primary" disabled={!part||busy} onClick={()=>void link()}>{busy?'연결 저장 중…':'선택 예비품의 단가 이력에 연결'}</button></div>}</DashboardDisclosure><h3>업체 연락처</h3>{data.suppliers.filter(s=>match(`${s.name} ${s.phone} ${s.contact} ${s.email}`)).map(s=><article key={s.id} className="quote-supplier"><h4>{s.name}</h4><dl><dt>전화</dt><dd>{s.phone||'원본 미확인'}</dd><dt>팩스</dt><dd>{s.fax||'미확인'}</dd><dt>담당</dt><dd>{s.contact||'미확인'}</dd><dt>이메일</dt><dd>{s.email||'미확인'}</dd></dl>{s.note&&<p>{s.note}</p>}<details><summary>연락처 출처 {s.sources.length}건</summary>{s.sources.map((r,i)=><p key={i}>{path(r.documentId)} · {r.page}쪽</p>)}</details></article>)}<details><summary>원본별 검토 범위 · 전체 {data.documents.length}개</summary>{data.documents.filter(d=>match(d.paths.join(' '))).map(d=><article className="quote-supplier" key={d.id}><b>{d.paths[0]}</b><p>{d.method} · {d.pageCount}쪽 · {d.reviewState==='partial_verified'?'일부 항목 대조':'값 확정 대기'}</p><p>{d.verifiedScopes.join(' / ')||d.note}</p>{d.paths.length>1&&<p>중복 원본 {d.paths.length}개 경로 · 단가 중복 합산 제외</p>}</article>)}</details></>}{message&&<p role="status" className="report-data-note">{message}</p>}</section></DashboardDisclosure>;
}
