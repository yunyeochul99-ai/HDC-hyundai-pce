import {useEffect,useRef} from 'react';
import './report-print-preview.css';
import summaryStyles from './management-report.css?inline';

export default function ReportPrintPreview({onClose}:{onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const preview=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const source=document.querySelector('.management-report');
  const target=preview.current;
  dialog.current?.showModal();
  if(!source||!target)return;
  function update(){
   if(!source||!target)return;
   const copy=source.cloneNode(true) as HTMLElement;
   copy.querySelectorAll('.report-controls,.report-equipment-records,.executive-nav').forEach(element=>element.remove());
   copy.querySelectorAll('details').forEach(item=>{item.open=true;});
   copy.querySelectorAll('button').forEach(button=>{
    if(button.classList.contains('executive-kpi')){
     const metric=document.createElement('div');
     metric.className=button.className;
     metric.append(...button.childNodes);
     button.replaceWith(metric);
    }else if(button.closest('td')&&!button.classList.contains('record-item'))button.replaceWith(document.createTextNode(button.textContent||''));
    else button.remove();
   });
   copy.querySelectorAll('[id]').forEach(element=>element.removeAttribute('id'));
   target.replaceChildren(copy);
  }
  update();
  const observer=new MutationObserver(update);
  observer.observe(source,{childList:true,characterData:true,subtree:true});
  return ()=>observer.disconnect();
 },[]);

 function save(){
  const contents=preview.current?.innerHTML;
  if(!contents)return;
  const file=new Blob(['<!doctype html><html lang="ko"><meta charset="utf-8"><title>보전 실적 보고서</title><style>body{font:14px system-ui,sans-serif;margin:24px;color:#182d3c}table{border-collapse:collapse;width:100%;margin:10px 0}td,th{padding:7px;border:1px solid #ccd6de;text-align:left}th{background:#eff5f7}section{margin-bottom:20px}tr{break-inside:avoid}@page{size:A4;margin:14mm}',summaryStyles,'</style><body>',contents,'</body></html>'],{type:'text/html;charset=utf-8'});
  const url=URL.createObjectURL(file);
  const link=document.createElement('a');
  link.href=url;
  link.download='보전 실적 보고서.html';
  link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),60000);
 }

 return <dialog ref={dialog} className="report-print-dialog" aria-labelledby="report-print-heading" onClose={onClose}>
  <header className="report-print-actions">
   <h2 id="report-print-heading">보고서 인쇄 미리보기</h2>
   <div className="button-row">
    <button type="button" className="primary" onClick={()=>window.print()}>인쇄 / PDF 저장</button>
    <button type="button" className="secondary" onClick={save}>인쇄용 파일 저장</button>
    <button type="button" className="secondary" onClick={()=>dialog.current?.close()}>닫기</button>
   </div>
  </header>
  <div className="report-print-document" ref={preview}/>
 </dialog>;
}
