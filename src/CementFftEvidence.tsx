import {useEffect,useState} from 'react';
import {supabase} from './backend';
import CementFftComparison from './CementFftComparison';

const assets=[
 {id:'pdf',label:'측정 보고서 PDF',extension:'pdf',mime:'application/pdf',parts:5},
 {id:'vibration',label:'측정기 Vibration 원본',extension:'Vibration',mime:'application/octet-stream',parts:7},
 {id:'xls',label:'측정 데이터 Excel',extension:'xls',mime:'application/vnd.ms-excel',parts:21},
] as const;
const videos=[
 {id:'clip1',label:'13:55 촬영 영상',extension:'mp4',mime:'video/mp4',parts:4},
 {id:'clip2',label:'14:06 촬영 영상',extension:'mp4',mime:'video/mp4',parts:4},
] as const;

const fullVideos=[
 {id:'full1',label:'13:55 촬영 영상',extension:'mp4',mime:'video/mp4',parts:85,duration:'10분 24초'},
 {id:'full2',label:'14:06 촬영 영상',extension:'mp4',mime:'video/mp4',parts:86,duration:'10분 31초'},
] as const;

const recordings=[
 {id:'audio1',label:'13:55 촬영 음원',extension:'mp3',mime:'audio/mpeg',parts:60,duration:'10분 24초'},
 {id:'audio2',label:'14:06 촬영 음원',extension:'mp3',mime:'audio/mpeg',parts:60,duration:'10분 31초'},
] as const;

type EvidenceAssetInfo=typeof assets[number]|typeof videos[number]|typeof fullVideos[number]|typeof recordings[number];

function EvidenceAsset({asset}:{asset:EvidenceAssetInfo}){
 const [url,setUrl]=useState('');
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState(false);
 useEffect(()=>()=>{if(url)URL.revokeObjectURL(url);},[url]);
 const video=asset.extension==='mp4';
 const audio=asset.extension==='mp3';
 const duration='duration' in asset?asset.duration:undefined;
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
  const client=supabase;
  if(!client)return;
  setLoading(true);
  setError(false);
  try{
   const batchSize=12;
   const batches=await Promise.all(Array.from({length:Math.ceil(asset.parts/batchSize)},(_,index)=>{
    const first=index*batchSize;
    return client.from('hdc_v2_fft_evidence_chunks').select('part,payload').eq('asset',asset.id)
     .gte('part',first).lt('part',first+batchSize).order('part');
   }));
   if(batches.some(batch=>batch.error))throw new Error('Evidence request failed');
   const data=batches.flatMap(batch=>batch.data??[]);
   if(data.length!==asset.parts||data.some((row,index)=>row.part!==index))throw new Error('Incomplete evidence');
   const bytes=Uint8Array.from(atob(data.map(row=>row.payload).join('')),character=>character.charCodeAt(0));
   const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
   const contents=await new Response(stream).arrayBuffer();
   const objectUrl=URL.createObjectURL(new Blob([contents],{type:asset.mime}));
   if(video||audio)setUrl(objectUrl);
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
 return <div className={audio?'fft-full-audio':undefined}>
  {video&&<div className="fft-video-preview">
   {url?<video controls playsInline preload="metadata" aria-label={asset.label} src={url} poster={poster||undefined}/>:
    <button type="button" disabled={loading} onClick={()=>void load()} aria-label={asset.label+' 불러오기'}>
     {poster&&<img src={poster} alt={asset.label+'의 첫 장면'}/>}
     <span className="fft-video-play" aria-hidden="true">▶</span>
    </button>}
  </div>}
  {audio&&url&&<audio controls preload="metadata" aria-label={asset.label+" 전체 듣기"} src={url}/>}
  {url?<strong>{asset.label}{duration&&<> · {duration}</>}</strong>:
   <button type="button" className="secondary" disabled={loading} onClick={()=>void load()}>
    {loading?'불러오는 중…':asset.label+(video?(duration?' 전체 재생 · '+duration:' 발췌 재생'):audio?' 전체 듣기 · '+duration:' 다운로드')}
   </button>}
  {error&&<p role="alert">자료 조회에 실패했습니다. 버튼을 눌러 다시 시도하세요.</p>}
 </div>;
}

export default function CementFftEvidence({isOwner}:{isOwner:boolean}){
 const [analysis,setAnalysis]=useState<string[]>([]);
 const [analysisFailed,setAnalysisFailed]=useState(false);
 const [audioReady,setAudioReady]=useState(false);
 const [videoReady,setVideoReady]=useState(false);
 useEffect(()=>{
  const client=supabase;
  if(!client)return;
  let active=true;
  void (async()=>{
   async function checkFiles(items:readonly EvidenceAssetInfo[],setAvailable:(available:boolean)=>void){
    try{
     const results=await Promise.all(items.map(item=>client!.from('hdc_v2_fft_evidence_chunks')
      .select('part',{count:'exact',head:true}).eq('asset',item.id)));
     if(active)setAvailable(results.every((result,index)=>!result.error&&result.count===items[index].parts));
    }catch{
     if(active)setAvailable(false);
    }
   }
   void checkFiles(recordings,setAudioReady);
   void checkFiles(fullVideos,setVideoReady);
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
  <div className="button-row">{assets.map(asset=><EvidenceAsset key={asset.id} asset={asset}/>)}</div>
  <h4>현장 동영상</h4>
  <p>{videoReady?'촬영 시작부터 끝까지 소리와 함께 재생합니다.':'영상은 1:00~1:12 발췌 구간입니다.'}{audioReady&&' 소리만 들으려면 전체 듣기를 선택하세요.'}</p>
  <div className="fft-video-grid">{(videoReady?fullVideos:videos).map((asset,index)=><div key={asset.id} className="fft-video-card"><EvidenceAsset asset={asset}/>{audioReady&&<EvidenceAsset asset={recordings[index]}/>}</div>)}</div>
  <h4>영상 음성 분석</h4>
  {analysis.length?analysis.map(line=><p key={line}>{line.split(/(\d+(?:\.\d+)?\s*(?:Hz|초))/g).map((part,index)=>index%2?<strong key={index} className="fft-measurement-value">{part}</strong>:part)}</p>):<p role="status">{analysisFailed?"분석 결과 조회 불가":"분석 결과 조회 중…"}</p>}
  <CementFftComparison isOwner={isOwner}/>
 </section>;
}
