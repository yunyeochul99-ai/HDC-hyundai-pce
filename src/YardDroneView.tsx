import {useEffect,useRef,useState} from 'react';
import {supabase} from './backend';

const BUCKET='hdc-v2-yard-3d';
const views={
 drone:{file:'yard-drone-surrounding-v3.html.gz',bytes:27695963,htmlBytes:57001856,sha256:'01bc0f1f452d8b081ded0b32f7f17d85c4d212847f769b1563123e8a425aa4bc',title:'위성사진 기준 공장·야적장 3D'},
 years:{file:'yard-ngii-orthophoto-v1.html.gz',bytes:5290130,htmlBytes:6888244,sha256:'bcaf8c5ac82bcda0ae5aca4278c68ba311d455a2844ba7384c9cfaedeb84eeda',title:'여주공장 연도별 정사영상·주변 지형'},
} as const;
type YardView=keyof typeof views;

export async function loadYardView(kind:YardView,signal:AbortSignal):Promise<Blob>{
 const view=views[kind];
 if(typeof DecompressionStream!=='function'||!globalThis.crypto?.subtle)throw Error('Edge 또는 Chrome 최신 버전에서 열어 주세요.');
 const {data,error}=await supabase.storage.from(BUCKET).download(view.file);
 if(signal.aborted)throw new DOMException('Aborted','AbortError');
 if(error||!data)throw Error('3D 자료를 불러오지 못했습니다. 로그인과 연결 상태를 확인한 뒤 다시 시도하세요.');
 if(data.size!==view.bytes)throw Error('3D 자료 크기가 맞지 않아 열지 않았습니다.');
 const digest=await crypto.subtle.digest('SHA-256',await data.arrayBuffer());
 const hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==view.sha256)throw Error('3D 자료 확인에 실패해 열지 않았습니다.');
 const html=await new Response(data.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 if(html.byteLength!==view.htmlBytes)throw Error('3D 자료를 읽지 못했습니다.');
 if(kind==='years')return new Blob([html],{type:'text/html;charset=utf-8'});
 const labeledHtml=new TextDecoder().decode(html)
  .replace(/주[ \t\u00a0]*야적장/g,'1야적장')
  .replace(/별도[ \t\u00a0]*야적장/g,'2야적장');
 return new Blob([labeledHtml],{type:'text/html;charset=utf-8'});
}

export default function YardDroneView(){
 const [url,setUrl]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [kind,setKind]=useState<YardView>('drone');
 const current=useRef(''),pending=useRef<AbortController|null>(null);
 function close(){
  pending.current?.abort();pending.current=null;
  if(current.current)URL.revokeObjectURL(current.current);
  current.current='';setUrl('');setBusy(false);
 }
 useEffect(()=>()=>{pending.current?.abort();if(current.current)URL.revokeObjectURL(current.current);},[]);
 async function open(next:YardView){
  if(pending.current||current.current)return;
  const ctrl=new AbortController();pending.current=ctrl;setKind(next);setError('');setBusy(true);
  try{
   const blob=await loadYardView(next,ctrl.signal);if(ctrl.signal.aborted)return;
   current.current=URL.createObjectURL(blob);setUrl(current.current);
  }catch(e){if(!ctrl.signal.aborted)setError(e instanceof Error?e.message:'3D 자료를 불러오지 못했습니다.');}
  finally{if(pending.current===ctrl){pending.current=null;setBusy(false);}}
 }
 return <section className="layout-yard-drone" aria-label="공장·야적장 드론 3D">
  <div className="button-row">
   {!url&&!busy&&<>
    <button type="button" className="primary" onClick={()=>void open('drone')}>공장·야적장 3D 열기</button>
    <button type="button" className="secondary" onClick={()=>void open('years')}>연도별 정사영상·3D 열기</button>
   </>}
   {(url||busy)&&<button type="button" className="secondary" onClick={close}>3D 닫기</button>}
  </div>
  {!url&&!busy&&<p className="layout-aerial-note">공장·야적장 3D 및 주변 지형 약 28MB · 연도별 국토지리정보원 정사영상과 2025년 공개 DEM 약 5.3MB</p>}
  {busy&&<p role="status">3D 자료를 불러오는 중입니다…</p>}
  {error&&<p role="alert">{error}</p>}
  {url&&<iframe title={views[kind].title} sandbox="allow-scripts" referrerPolicy="no-referrer" src={url} style={{width:'100%',height:'clamp(520px,78vh,940px)',border:0,borderRadius:12,marginTop:10}}/>}
  {url&&kind==='years'&&<p className="layout-aerial-note">국토교통부 국토지리정보원 · <a href="https://www.data.go.kr/data/15059919/fileData.do" target="_blank" rel="noopener noreferrer">정사영상 원본 안내</a> · <a href="https://www.data.go.kr/data/15059920/fileData.do" target="_blank" rel="noopener noreferrer">공개 DEM 원본 안내</a></p>}
 </section>;
}
