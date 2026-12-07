import {useEffect,useRef,useState} from 'react';
import {supabase} from './backend';

const BUCKET='hdc-v2-yard-3d';
const FILE='yard-view-20261207-v1.html.gz';
const BYTES=26569493;
const SHA256='394b291846681d0ab7802eb9699792c906933b770e3424979a19f99c74ac88d4';

async function loadYardView(signal:AbortSignal):Promise<Blob>{
 if(typeof DecompressionStream!=='function'||!globalThis.crypto?.subtle)throw Error('Edge 또는 Chrome 최신 버전에서 열어 주세요.');
 const {data,error}=await supabase.storage.from(BUCKET).download(FILE);
 if(signal.aborted)throw new DOMException('Aborted','AbortError');
 if(error||!data)throw Error('3D 자료를 불러오지 못했습니다. 로그인과 연결 상태를 확인한 뒤 다시 시도하세요.');
 if(data.size!==BYTES)throw Error('3D 자료 크기가 맞지 않아 열지 않았습니다.');
 const digest=await crypto.subtle.digest('SHA-256',await data.arrayBuffer());
 const hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==SHA256)throw Error('3D 자료 확인에 실패해 열지 않았습니다.');
 const html=await new Response(data.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 if(html.byteLength!==56195155)throw Error('3D 자료를 읽지 못했습니다.');
 const labeledHtml=new TextDecoder().decode(html)
  .replace(/주[ \t\u00a0]*야적장/g,'1야적장')
  .replace(/별도[ \t\u00a0]*야적장/g,'2야적장');
 return new Blob([labeledHtml],{type:'text/html;charset=utf-8'});
}

export default function YardDroneView(){
 const [url,setUrl]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const current=useRef(''),pending=useRef<AbortController|null>(null);
 function close(){
  pending.current?.abort();pending.current=null;
  if(current.current)URL.revokeObjectURL(current.current);
  current.current='';setUrl('');setBusy(false);
 }
 useEffect(()=>()=>{pending.current?.abort();if(current.current)URL.revokeObjectURL(current.current);},[]);
 async function open(){
  if(pending.current||current.current)return;
  const ctrl=new AbortController();pending.current=ctrl;setError('');setBusy(true);
  try{
   const blob=await loadYardView(ctrl.signal);if(ctrl.signal.aborted)return;
   current.current=URL.createObjectURL(blob);setUrl(current.current);
  }catch(e){if(!ctrl.signal.aborted)setError(e instanceof Error?e.message:'3D 자료를 불러오지 못했습니다.');}
  finally{if(pending.current===ctrl){pending.current=null;setBusy(false);}}
 }
 return <section className="layout-yard-drone" aria-label="공장·야적장 드론 3D">
  <div className="button-row">
   {!url&&!busy&&<button type="button" className="primary" onClick={()=>void open()}>{error?'다시 시도':'공장·야적장 3D 열기'}</button>}
   {(url||busy)&&<button type="button" className="secondary" onClick={close}>3D 닫기</button>}
  </div>
  {!url&&!busy&&<p className="layout-aerial-note">버튼을 눌러 불러옵니다(약 27MB). 위성사진 방향·CAD 방향과 두 야적장 확대를 지원합니다.</p>}
  {busy&&<p role="status">3D 자료를 불러오는 중입니다…</p>}
  {error&&<p role="alert">{error}</p>}
  {url&&<iframe title="위성사진 기준 공장·야적장 3D" sandbox="allow-scripts" referrerPolicy="no-referrer" src={url} style={{width:'100%',height:'clamp(520px,78vh,940px)',border:0,borderRadius:12,marginTop:10}}/>}
 </section>;
}
