import {useSeedSection} from './use-seed-section';
import DashboardDisclosure from './DashboardDisclosure';
type Case={id:string;date:string;title:string;equipment:string;status:string;report:string;review:string;lessons:string[];source:string};

export default function TrainingCases(){
 const {value,error,loading,reload}=useSeedSection<{educationCases?:Case[]}>('preventiveDiagnosis');
 const cases=value?.educationCases||[];
 return <section className="card cm-panel" aria-label="설비보전 교육 사례집">
  <div className="section-title"><div><h2>설비보전 교육 사례집</h2><p>현장 사례와 재발방지 교육 내용을 확인합니다.</p></div>
   <button className="secondary" type="button" disabled={loading} onClick={()=>void reload()}>새로고침</button>
  </div>
  {error?<p role="alert">교육 자료를 조회할 수 없습니다.</p>:loading&&!cases.length?<p role="status">사례 조회 중…</p>:!cases.length&&<p>등록된 교육 사례가 없습니다.</p>}
  {cases.map((item,index)=>{
   const content=<article className="cm-item" key={item.id}>
   <span className="tag amber">{item.status}</span>{index===0&&<h3>{item.title}</h3>}<p>{item.date} · {item.equipment}</p>
   <h4>현장 보고</h4><p>{item.report}</p>
   <h4>원인 확인 사항</h4><p>{item.review}</p>
   <h4>현장 교육 항목</h4><ol>{item.lessons.map(lesson=><li key={lesson}>{lesson}</li>)}</ol>
   <p className="footnote">{item.source}</p>
   </article>;
   return index===0?content:<DashboardDisclosure key={item.id} label={item.title}>{content}</DashboardDisclosure>;
  })}
 </section>;
}
