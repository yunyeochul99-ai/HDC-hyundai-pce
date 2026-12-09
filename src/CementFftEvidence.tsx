import {useEffect,useState} from 'react';
import {supabase} from './backend';
import CementFftComparison from './CementFftComparison';

const assets=[
 {id:'pdf',label:'측정 보고서 PDF',extension:'pdf',mime:'application/pdf',parts:5},
 {id:'vibration',label:'측정기 Vibration 원본',extension:'Vibration',mime:'application/octet-stream',parts:7},
 {id:'xls',label:'측정 데이터 Excel',extension:'xls',mime:'application/vnd.ms-excel',parts:21},
 {id:'clip1',label:'13:55 촬영 영상',extension:'mp4',mime:'video/mp4',parts:4},
 {id:'clip2',label:'14:06 촬영 영상',extension:'mp4',mime:'video/mp4',parts:4},
] as const;

function EvidenceAsset({asset}:{asset:typeof assets[number]}){
 const [url,setUrl]=useState('');
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState(false);
 useEffect(()=>()=>{if(url)URL.revokeObjectURL(url);},[url]);
 const video=asset.extension==='mp4';
 const [poster,setPoster]=useState('');
 useEffect(()=>{
  const client=supabase;
  if(!video||!client)return;
  let active=true;
  void (async()=>{
   const {data,error}=await client.from('hdc_v2_fft_evidence_chunks')
    .select('payload').eq('asset',asset.id+'-poster').eq('part',0).maybeSingle();
   if(active&&!error&&data?.payload.startsWith('/9j/'))setPoster('data:image/jpeg;base64,'+data.payload);
  })();
  return()=>{active=false;};
 },[asset.id,video]);
 async function load(){
  if(!supabase)return;
  setLoading(true);
  setError(false);
  try{
   const {data,error}=await supabase.from('hdc_v2_fft_evidence_chunks').select('part,payload').eq('asset',asset.id).order('part');
   if(error||!data||data.length!==asset.parts||data.some((row,index)=>row.part!==index))throw new Error('Incomplete evidence');
   const bytes=Uint8Array.from(atob(data.map(row=>row.payload).join('')),character=>character.charCodeAt(0));
   const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
   const contents=await new Response(stream).arrayBuffer();
   const objectUrl=URL.createObjectURL(new Blob([contents],{type:asset.mime}));
   if(video)setUrl(objectUrl);
   else{
    const link=document.createElement('a');
    link.href=objectUrl;
    link.download='26-12-09  17.06.31(시멘트엘리베이터축).'+asset.extension;
    link.click();
    window.setTimeout(()=>URL.revokeObjectURL(objectUrl),60000);
   }
  }catch{
   setError(true);
  }finally{
   setLoading(false);
  }
 }
 return <div className={video?'fft-video-card':undefined}>
  {video&&<div className="fft-video-preview">
   {url?<video controls playsInline preload="metadata" aria-label={asset.label} src={url} poster={poster||undefined}/>:
    <button type="button" disabled={loading} onClick={()=>void load()} aria-label={asset.label+' 불러오기'}>
     {poster&&<img src={poster} alt={asset.label+'의 첫 장면'}/>}
     <span className="fft-video-play" aria-hidden="true">▶</span>
    </button>}
  </div>}
  {url?<strong>{asset.label}</strong>:
   <button type="button" className="secondary" disabled={loading} onClick={()=>void load()}>
    {loading?'불러오는 중…':asset.label+(video?' 발췌 재생':' 다운로드')}
   </button>}
  {error&&<p role="alert">자료 조회에 실패했습니다. 버튼을 눌러 다시 시도하세요.</p>}
 </div>;
}

export default function CementFftEvidence({isOwner}:{isOwner:boolean}){
 const [analysis,setAnalysis]=useState<string[]>([]);
 const [analysisFailed,setAnalysisFailed]=useState(false);
 useEffect(()=>{
  const client=supabase;
  if(!client)return;
  let active=true;
  void (async()=>{
   try{
    const {data,error}=await client.from('hdc_v2_fft_evidence_chunks').select('payload').eq('asset','analysis').order('part');
    if(error||!data?.length)throw new Error('Missing analysis');
    if(active)setAnalysis(data.map(row=>row.payload));
   }catch{
    if(active)setAnalysisFailed(true);
   }
  })();
  return()=>{active=false;};
 },[]);
 return <section aria-labelledby="cement-fft-evidence">
  <h3 id="cement-fft-evidence">FFT 측정 원본과 동영상 분석</h3>
  <p>2026-12-09 · 시멘트 엘리베이터 하부축 베어링 하우징</p>
  <div className="button-row">{assets.slice(0,3).map(asset=><EvidenceAsset key={asset.id} asset={asset}/>)}</div>
  <h4>현장 동영상</h4>
  <p>두 영상의 1:00~1:12 구간을 재생할 수 있습니다.</p>
  <div className="fft-video-grid">{assets.slice(3).map(asset=><EvidenceAsset key={asset.id} asset={asset}/>)}</div>
  <h4>영상 음성 분석</h4>
  {analysis.length?analysis.map(line=><p key={line}>{line.split(/(\d+(?:\.\d+)?\s*(?:Hz|초))/g).map((part,index)=>index%2?<strong key={index} className="fft-measurement-value">{part}</strong>:part)}</p>):<p role="status">{analysisFailed?"분석 결과 조회 불가":"분석 결과 조회 중…"}</p>}
  <CementFftComparison isOwner={isOwner}/>
 </section>;
}
