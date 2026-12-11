import {supabase} from './backend';
import {loadYardView} from './YardDroneView';
import {useEffect,useMemo,useRef,useState} from 'react';

export type CadSceneData={
 sourceFile:string;sourceDate:string;sourceFileSha256?:string;derivedFile:string;derivedFileSha256:string;units:'mm';bounds:[number,number,number,number];
 walls:number[][][];paths:{kind:'site'|'machine'|'structure'|'walkway';points:number[][]}[];
 columns:number[][];columnModels?:{x:number;y:number;width:number;depth:number;baseZ:number;topZ:number}[];supportLevelZ?:number;labels:{text:string;x:number;y:number}[];annotations?:{text:string;x:number;y:number}[];
 gridAxes?:{x:{label:string;coordinate:number}[];y:{label:string;coordinate:number}[]};girders?:{a:[number,number];b:[number,number];axis:'X'|'Y'}[];runwayTracks?:{a:[number,number];b:[number,number];axis:'X';levelZ:number;row:string}[];
 equipmentModels?:{id:string;type:'overhead'|'tower';name:string;hall?:string;yard?:string;capacity?:string;x:number;y:number;yRange?:[number,number];supportLevelZ?:number;basis:string}[];note:string;
};
type Props={scene?:CadSceneData;counts:Record<string,{work:number;expected:number;tone:string}>;zoneNames:Record<string,string>;onSelect:(id:string)=>void;onLocationPick?:(location:string)=>void};
type V3={x:number;y:number;z:number};
type Face={points:{x:number;y:number;d:number}[];fill:string;stroke:string;depth:number};
// Image corners from the 2025 orthophoto fit to the original DWG, in CAD millimetres.
const REFERENCE_DWG_HASH='BB92AD139CFD1904DCBBF948449F40A1D93B839FE45EA28C19B00E505DE8733B';
const REFERENCE_CORNERS=[[5075437.596,1509796.324],[5800573.477,750104.488],[4315745.760,784660.443]] as const;

async function loadCadOrtho(signal:AbortSignal){
 const viewer=await loadYardView('years',signal);
 const html=await viewer.text();
 const payload=html.match(/<script id="source" type="application\/json">([^<]+)<\/script>/)?.[1];
 if(!payload)throw Error('정사영상 자료를 읽지 못했습니다.');
 const source=JSON.parse(payload) as {crs:string;bounds:number[];images:{fileYear:number;jpeg:string}[]};
 const reference=source.images.find(image=>image.fileYear===2025);
 if(source.crs!=='EPSG:5186'||source.bounds.join(',')!=='258050,508750,259100,509800'||!reference?.jpeg)throw Error('정사영상 좌표를 확인하지 못했습니다.');
 const bytes=Uint8Array.from(atob(reference.jpeg),letter=>letter.charCodeAt(0));
 return createImageBitmap(new Blob([bytes],{type:'image/jpeg'}));
}

const norm=(s:string)=>s.toUpperCase().replace(/[^A-Z0-9가-힣]/g,'');

export default function CadOrbitScene({scene: originalScene,counts,zoneNames,onSelect,onLocationPick}:Props){
 const [overlay,setOverlay]=useState<number[][][]|null>(null);
 const [overlayMessage,setOverlayMessage]=useState('');
 const [showBoundary,setShowBoundary]=useState(true);
 const [showOrtho,setShowOrtho]=useState(false);
 const [orthoRequest,setOrthoRequest]=useState(0);
 const [orthoOpacity,setOrthoOpacity]=useState(76);
 const [ortho,setOrtho]=useState<ImageBitmap|null>(null);
 const [orthoError,setOrthoError]=useState('');
 const applicable=originalScene?.sourceFile==='생산라인 배치도_261120-3_수정.dwg';
 const [walls,setWalls]=useState<number[][][]>([]);
 const baseHash=originalScene?.sourceFileSha256;
 const supportsOrtho=applicable&&baseHash?.toUpperCase()===REFERENCE_DWG_HASH;
 useEffect(()=>{
   if(!orthoRequest||!supportsOrtho)return;
   const ctrl=new AbortController();
   let bitmap:ImageBitmap|undefined;
   setOrthoError('');
   void loadCadOrtho(ctrl.signal).then(image=>{
     if(ctrl.signal.aborted){image.close();return;}
     if(image.width!==1200||image.height!==1200){image.close();throw Error('정사영상 크기를 확인하지 못했습니다.');}
     bitmap=image;setOrtho(image);
   }).catch(()=>{if(!ctrl.signal.aborted)setOrthoError('정사영상을 열 수 없습니다. 다시 시도해 주세요.');});
   return ()=>{ctrl.abort();bitmap?.close();setOrtho(null);};
 },[orthoRequest,supportsOrtho]);
 useEffect(()=>{
   if(!applicable || !baseHash)return;
   let active=true;
   void (async()=>{
     const {data,error}=await supabase.from('hdc_v2_seed').select('payload').eq('key','factory_cad_overlay_261126').maybeSingle();
     if(!active)return;
     const layer=data?.payload;
     if(error || layer?.baseHash!==baseHash || layer.paths?.length!==884 || layer.walls?.length!==22){
       setOverlayMessage('대지경계 조회에 실패했습니다. 기본 도면을 표시합니다.');
       return;
     }
     setOverlay(layer.paths);
     setWalls(layer.walls);
   })();
   return ()=>{active=false;};
 },[applicable,baseHash]);
 const scene=useMemo(()=>{
   if(!originalScene || !applicable) return originalScene;
   // Hide the two open box outlines adjacent to the upper/lower Yard 2 labels.
   const paths=originalScene.paths.filter(path=>{
     if(path.kind!=='structure'||path.points.length!==4)return true;
     const [x,y]=path.points[0];
     return !(Math.abs(y-873802.3815)<1 && [4904594.2380,4990484.9322].some(start=>Math.abs(start-x)<1));
   });
   if(!overlay||!showBoundary)return {...originalScene,paths};
   return {...originalScene,paths:[...paths,...overlay.map(points=>({kind:'site' as const,points}))]};
 },[originalScene,applicable,overlay,showBoundary]);
 async function openOverlay(file?:File){
   if(!file)return;
   try{
     if(file.size>500000)throw Error();
     const bytes=await file.arrayBuffer();
     const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
     if(digest!=='0bc6b9a943e3a9a8217ad605acf44161813ca1f9bf735a6210ce758b73b23db1')throw Error();
     setOverlay(JSON.parse(new TextDecoder().decode(bytes)));
     setShowBoundary(true);
     reset();
     setOverlayMessage('현재 화면에 대지경계 884개 선을 합쳤습니다.');
   }catch{setOverlayMessage('좌표를 확인한 parcel-2C.json 파일을 선택해 주세요.');}
 }
 const viewer=useRef<HTMLElement>(null),canvas=useRef<HTMLCanvasElement>(null),touches=useRef(new Map<number,{x:number;y:number}>()),touchGesture=useRef<{x:number;y:number;distance:number}|null>(null),multiTouch=useRef(false),drag=useRef<{pointerId:number;x:number;y:number;yaw:number;pitch:number;panX:number;panY:number;mode:'orbit'|'pan'}|null>(null),hotspots=useRef<{id:string;x:number;y:number}[]>([]),gridHotspots=useRef<{code:string;x:number;y:number}[]>([]);
 const [yaw,setYaw]=useState(322),[pitch,setPitch]=useState(58),[zoom,setZoom]=useState(1),[pan,setPan]=useState({x:0,y:0}),[gridPick,setGridPick]=useState(false),[pickedGrid,setPickedGrid]=useState(''),[copyMessage,setCopyMessage]=useState(''),[fullscreen,setFullscreen]=useState(false),[showSlopeHatch,setShowSlopeHatch]=useState(true),[size,setSize]=useState({w:980,h:600});
 const labelZones=useMemo(()=>{
  const entries=Object.entries(zoneNames);return (scene?.labels||[]).map(label=>{const key=norm(label.text);const found=entries.find(([,name])=>{const n=norm(name);return n===key||n.includes(key)||key.includes(n)});return {...label,id:found?.[0]||'',count:found?counts[found[0]]:undefined};});
 },[scene,zoneNames,counts]);
 useEffect(()=>{const el=canvas.current;if(!el)return;const ro=new ResizeObserver(entries=>{const box=entries[0]?.contentRect;if(box)setSize({w:Math.max(1,box.width),h:Math.max(1,box.height)});});ro.observe(el);return()=>ro.disconnect();},[]);
 useEffect(()=>{const update=()=>setFullscreen(document.fullscreenElement===viewer.current);document.addEventListener('fullscreenchange',update);return()=>document.removeEventListener('fullscreenchange',update);},[]);
 useEffect(()=>{
  const el=canvas.current,ctx=el?.getContext('2d');if(!el||!ctx)return;
  const ratio=Math.min(window.devicePixelRatio||1,2);el.width=Math.round(size.w*ratio);el.height=Math.round(size.h*ratio);ctx.setTransform(ratio,0,0,ratio,0,0);
  const W=size.w,H=size.h;
  const sky=ctx.createLinearGradient(0,0,0,H);sky.addColorStop(0,'#20272d');sky.addColorStop(.6,'#252e34');sky.addColorStop(1,'#303a40');ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);
  if(!scene||!scene.columns.length){ctx.fillStyle='#345064';ctx.font='600 16px sans-serif';ctx.textAlign='center';ctx.fillText('CAD 3D 데이터가 아직 연결되지 않았습니다.',W/2,H/2);return;}
  const sitePaths=scene.paths.filter(path=>path.kind==='site'),sitePoints=sitePaths.flatMap(path=>path.points),siteX=sitePoints.map(p=>p[0]),siteY=sitePoints.map(p=>p[1]),minX=sitePoints.length?Math.min(...siteX):scene.bounds[0],minY=sitePoints.length?Math.min(...siteY):scene.bounds[1],maxX=sitePoints.length?Math.max(...siteX):scene.bounds[2],maxY=sitePoints.length?Math.max(...siteY):scene.bounds[3],cx=(minX+maxX)/2,cy=(minY+maxY)/2,rad=yaw*Math.PI/180,tilt=Math.max(5,Math.min(86,pitch))*Math.PI/180;
  // CAD +Y is north/up; invert the canvas depth axis so the plan is not vertically mirrored.
  const base=(x:number,y:number,z=0):V3=>{const dx=(x-cx)/1000,dy=(cy-y)/1000;return{x:dx*Math.cos(rad)-dy*Math.sin(rad),y:dx*Math.sin(rad)+dy*Math.cos(rad),z:z/1000};};
  const raw=(p:V3)=>({x:p.x,y:p.y*Math.sin(tilt)-p.z*Math.cos(tilt),d:p.y*Math.cos(tilt)+p.z*Math.sin(tilt)});
   const equipment=scene.equipmentModels||[],girders=scene.girders||[],columnModels=scene.columnModels||[],runways=scene.runwayTracks||[],supportZ=scene.supportLevelZ||7790;
   const model=[...sitePaths.flatMap(path=>path.points.map(([x,y])=>base(x,y,0))),...scene.columns.map(([x,y])=>base(x,y,0)),...girders.flatMap(g=>[base(g.a[0],g.a[1],supportZ),base(g.b[0],g.b[1],supportZ)]),...columnModels.flatMap(c=>[base(c.x,c.y,c.baseZ),base(c.x,c.y,c.topZ)]),...runways.flatMap(g=>[base(g.a[0],g.a[1],g.levelZ+140),base(g.b[0],g.b[1],g.levelZ+140)]),...equipment.flatMap(m=>{const z=m.type==='tower'?28000:(m.supportLevelZ??supportZ)+9200;return[base(m.x,m.y,0),base(m.x,m.y,z),base(m.x+(m.type==='tower'?22000:1200),m.y,z),...(m.yRange?[base(m.x,m.yRange[0],z-1800),base(m.x,m.yRange[1],z-1800)]:[])];})];
  const projected=model.map(raw),minRX=Math.min(...projected.map(p=>p.x)),maxRX=Math.max(...projected.map(p=>p.x)),minRY=Math.min(...projected.map(p=>p.y)),maxRY=Math.max(...projected.map(p=>p.y));
  const scale=Math.min((W-Math.min(80,W*.2))/Math.max(1,maxRX-minRX),(H-Math.min(100,H*.2))/Math.max(1,maxRY-minRY))*zoom;const ox=W/2-(minRX+maxRX)*scale/2,oy=H*.52-(minRY+maxRY)*scale/2;
  const project=(p:V3)=>{const q=raw(p);return{x:ox+q.x*scale+pan.x,y:oy+q.y*scale+pan.y,d:q.d};};
  if(supportsOrtho&&showOrtho&&ortho){
   const [tl,tr,bl]=REFERENCE_CORNERS.map(([x,y])=>project(base(x,y)));
   ctx.save();
   ctx.globalAlpha=orthoOpacity/100;
   ctx.transform((tr.x-tl.x)/ortho.width,(tr.y-tl.y)/ortho.width,(bl.x-tl.x)/ortho.height,(bl.y-tl.y)/ortho.height,tl.x,tl.y);
   ctx.drawImage(ortho,0,0);
   ctx.restore();
  }
  // The DWG's P-Site layer is the source for the lot outline. It is open CAD
  // linework, so render those source contours without inventing a parcel fill.
  // CAD X/Y structural axes: a light floor grid helps crews describe a location by its nearest crossing.
  gridHotspots.current=[];const axes=scene.gridAxes;if(axes?.x.length&&axes.y.length){const x0=axes.x[0].coordinate,x1=axes.x[axes.x.length-1].coordinate,y0=axes.y[0].coordinate,y1=axes.y[axes.y.length-1].coordinate;ctx.save();ctx.setLineDash([5,5]);ctx.strokeStyle='rgba(232,250,223,.72)';ctx.lineWidth=1;ctx.globalAlpha=.48;for(const axis of axes.x){const a=project(base(axis.coordinate,y0)),b=project(base(axis.coordinate,y1));ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}for(const axis of axes.y){const a=project(base(x0,axis.coordinate)),b=project(base(x1,axis.coordinate));ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}ctx.restore();
   ctx.font='700 9px sans-serif';ctx.textAlign='center';for(const axis of axes.x){const p=project(base(axis.coordinate,y1+2200));ctx.fillStyle='rgba(13,43,52,.82)';ctx.beginPath();ctx.roundRect(p.x-12,p.y-9,24,16,5);ctx.fill();ctx.fillStyle='#fff';ctx.fillText(`Y${axis.label}`,p.x,p.y+2);}
   ctx.font='700 9px sans-serif';for(const axis of axes.y){const p=project(base(x0-2600,axis.coordinate));ctx.fillStyle='rgba(13,43,52,.82)';ctx.beginPath();ctx.roundRect(p.x-12,p.y-9,24,16,5);ctx.fill();ctx.fillStyle='#fff';ctx.fillText(`X${axis.label}`,p.x,p.y+2);}
   for(const x of axes.x)for(const y of axes.y){const p=project(base(x.coordinate,y.coordinate));gridHotspots.current.push({code:`X-${y.label} / Y-${x.label}`,x:p.x,y:p.y});ctx.beginPath();ctx.arc(p.x,p.y,gridPick?3:1.8,0,Math.PI*2);ctx.fillStyle=gridPick?'#f8cf58':'rgba(255,255,255,.72)';ctx.fill();}

  }
  // Draw paths directly from CAD layers, keeping the building frame separate from machine geometry.
  for(const path of scene.paths){if(path.points.length<2)continue;ctx.beginPath();path.points.forEach(([x,y],i)=>{const p=project(base(x,y));i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y);});ctx.strokeStyle=path.kind==='site'?'#c5cdd0':path.kind==='walkway'?'#e3bd62':path.kind==='machine'?'#64a9df':'#87959a';ctx.lineWidth=path.kind==='machine'?1.05:path.kind==='site'?2.2:1.5;ctx.globalAlpha=path.kind==='machine'?.78:path.kind==='site'?.98:.9;ctx.stroke();ctx.globalAlpha=1;}
  // A plan-view hatch indicates the CAD parcel edge as a visual slope reference only; no grade or slope height is inferred.
  if((!overlay||!showBoundary)&&showSlopeHatch&&sitePoints.length){const centerX=cx,centerY=cy;ctx.save();ctx.strokeStyle='#879398';ctx.lineWidth=.8;ctx.globalAlpha=.62;for(const path of sitePaths){for(let i=1;i<path.points.length;i++){const [x0,y0]=path.points[i-1],[x1,y1]=path.points[i],dx=x1-x0,dy=y1-y0,len=Math.hypot(dx,dy);if(len<7000)continue;let nx=-dy/len,ny=dx/len;const mx=(x0+x1)/2,my=(y0+y1)/2;if(nx*(centerX-mx)+ny*(centerY-my)<0){nx=-nx;ny=-ny;}for(let d=3500;d<len-2000;d+=7000){const x=x0+dx*d/len,y=y0+dy*d/len,a=project(base(x,y)),b=project(base(x+nx*2600,y+ny*2600));ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}}}ctx.restore();}
   const faces:Face[]=[], craneLines:{a:V3;b:V3;color:string;width:number}[]=[];
   const box=(x0:number,x1:number,y0:number,y1:number,z0:number,z1:number,colors:[string,string,string])=>{const p=[base(x0,y0,z0),base(x1,y0,z0),base(x1,y1,z0),base(x0,y1,z0),base(x0,y0,z1),base(x1,y0,z1),base(x1,y1,z1),base(x0,y1,z1)];const sides:[[number[],string,string],[number[],string,string],[number[],string,string],[number[],string,string],[number[],string,string],[number[],string,string]]=[[[0,1,5,4],colors[0],'#e2eced'],[[1,2,6,5],colors[1],'#e2eced'],[[2,3,7,6],colors[0],'#e2eced'],[[3,0,4,7],colors[1],'#e2eced'],[[4,5,6,7],colors[2],'#f1f7f6'],[[0,1,2,3],colors[1],'#d2dfe0']];for(const [idx,fill,stroke] of sides){const pts=idx.map(i=>project(p[i])),depth=pts.reduce((n,q)=>n+q.d,0)/pts.length;faces.push({points:pts,fill,stroke,depth});}};
   // The new DWG's column solids set the upper support datum; X girders and runway tracks sit directly above them.
   for(const column of columnModels)box(column.x-column.width/2,column.x+column.width/2,column.y-column.depth/2,column.y+column.depth/2,column.baseZ,column.topZ,['#96a8a1','#7d9089','#bdc9c1']);
   for(const girder of girders){const [x0,y0]=girder.a,[x1,y1]=girder.b;if(girder.axis==='X')box(Math.min(x0,x1),Math.max(x0,x1),y0-320,y0+320,supportZ-620,supportZ,['#748f92','#5d777b','#9aafb0']);}
   // The C runway is continuous across two bays with no intermediate CAD column.
   const cAxis=scene.gridAxes?.y.find(axis=>axis.label==='C');
   const cTrack=runways.find(track=>track.row==='C' || (cAxis && Math.abs(track.a[1]-cAxis.coordinate)<500));
   if(applicable && cAxis && cTrack){
     const supports=columnModels.filter(column=>Math.abs(column.y-cAxis.coordinate)<1200).sort((a,b)=>a.x-b.x);
     for(let i=1;i<supports.length;i++){
       const left=supports[i-1],right=supports[i],span=right.x-left.x;
       if(span<13000 || span>15000)continue;
       if(girders.some(g=>g.axis==='X' && Math.abs(g.a[1]-cAxis.coordinate)<1200 && Math.min(g.a[0],g.b[0])<right.x-1000 && Math.max(g.a[0],g.b[0])>left.x+1000))continue;
       const top=cTrack.levelZ,y=cTrack.a[1];
       box(left.x,right.x,y-320,y+320,top-620,top,['#748f92','#5d777b','#9aafb0']);
     }
   }
   for(const track of runways){const x0=Math.min(track.a[0],track.b[0]),x1=Math.max(track.a[0],track.b[0]),y=track.a[1];box(x0,x1,y-90,y+90,track.levelZ,track.levelZ+140,['#4c6067','#354951','#91a6aa']);}
   const beam=(a:V3,b:V3,color='#d9a744',width=2)=>craneLines.push({a,b,color,width});
   for(const item of equipment){if(item.type==='overhead'){const z=item.supportLevelZ??supportZ,[y0,y1]=item.yRange||[item.y-8400,item.y+8400];box(item.x-850,item.x+850,y0-520,y0+520,z,z+420,['#9a552f','#794022','#be8050']);box(item.x-850,item.x+850,y1-520,y1+520,z,z+420,['#9a552f','#794022','#be8050']);box(item.x-480,item.x+480,y0,y1,z+420,z+980,['#d27b3f','#a9552f','#f0a15d']);box(item.x-900,item.x+900,item.y-700,item.y+700,z+980,z+1510,['#354c59','#243843','#647b83']);beam(base(item.x,item.y,z+980),base(item.x,item.y,2600),'#243b47',2);beam(base(item.x-550,item.y,2200),base(item.x+550,item.y,2200),'#243b47',3);}else{const z=27800;for(const dy of [-680,680])for(const dx of [-680,680]){beam(base(item.x+dx,item.y+dy,700),base(item.x+dx,item.y+dy,z),'#526b70',2);for(let level=4200;level<z;level+=4200){beam(base(item.x+dx,item.y+dy,level),base(item.x-dx,item.y-dy,level+4200),'#8eaaa8',1);beam(base(item.x+dx,item.y-dy,level),base(item.x-dx,item.y+dy,level+4200),'#8eaaa8',1);}}box(item.x-900,item.x+900,item.y-900,item.y+900,250,900,['#707c78','#4f5d5c','#aab5ad']);box(item.x-5600,item.x+22000,item.y-340,item.y+340,z,z+650,['#c58c29','#95671d','#e5b956']);box(item.x-8200,item.x-5600,item.y-420,item.y+420,z-150,z+500,['#566971','#3d5157','#74868b']);box(item.x+17500,item.x+18800,item.y-520,item.y+520,z-450,z,['#425963','#2f424a','#74858a']);beam(base(item.x+18150,item.y,z-450),base(item.x+18150,item.y,900),'#293e49',2);for(let i=0;i<8;i++){const x=item.x-5000+i*3300;beam(base(x,item.y-320,z+320),base(x,item.y+320,z+320),'#eed48b',1);}}}
  if(applicable&&overlay&&showBoundary)for(const wall of walls){
    for(let i=1;i<wall.length;i++){
      const [x0,y0]=wall[i-1],[x1,y1]=wall[i];
      const points=[base(x0,y0),base(x1,y1),base(x1,y1,2400),base(x0,y0,2400)].map(project);
      faces.push({points,fill:'rgba(158,186,197,.48)',stroke:'#98a9b3',depth:points.reduce((sum,p)=>sum+p.d,0)/4});
    }
  }
  faces.sort((a,b)=>a.depth-b.depth);for(const face of faces){ctx.beginPath();face.points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.fillStyle=face.fill;ctx.fill();ctx.strokeStyle=face.stroke;ctx.lineWidth=.55;ctx.stroke();}
  for(const line of craneLines){const a=project(line.a),b=project(line.b);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.strokeStyle=line.color;ctx.lineWidth=line.width;ctx.lineCap='round';ctx.stroke();}
  // CAD room names are rendered at their source annotation coordinates.
  hotspots.current=[];for(const label of labelZones){const p=project(base(label.x,label.y,150));if(label.id)hotspots.current.push({id:label.id,x:p.x,y:p.y});const active=label.count?.tone||'empty',color=active==='attention'?'#e51435':active==='running'?'#1976bd':active==='review'?'#8852ad':active==='planned'?'#c78d22':active==='done'?'#218457':'#34596a';ctx.beginPath();ctx.arc(p.x,p.y,4,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='rgba(255,255,255,.8)';ctx.lineWidth=1;ctx.stroke();ctx.font='600 8px sans-serif';const title=label.text.replace(/\s+/g,' ');ctx.lineWidth=2.5;ctx.strokeStyle='#203c3f';ctx.strokeText(title,p.x+6,p.y-4);ctx.fillStyle='#fff';ctx.textAlign='left';ctx.fillText(title,p.x+6,p.y-4);if(label.id&&((label.count?.work||0)+(label.count?.expected||0)>0)){ctx.font='7px sans-serif';const ct=`진행 ${label.count?.work||0} · 예정 ${label.count?.expected||0}`;ctx.lineWidth=2;ctx.strokeStyle='#203c3f';ctx.strokeText(ct,p.x+6,p.y+8);ctx.fillStyle='#f2f6f7';ctx.fillText(ct,p.x+6,p.y+8);}}
   for(const item of equipment){const p=project(base(item.x,item.y,item.type==='tower'?28600:9300)),text=item.type==='tower'?`${item.id} T/C`:`${item.hall?.replace('HALL ','H')} O.H. ${item.capacity?.replace(' ton','t')}`;ctx.font='600 7px sans-serif';const w=ctx.measureText(text).width+8;ctx.fillStyle=item.type==='tower'?'rgba(148,91,20,.72)':'rgba(145,71,33,.7)';ctx.beginPath();ctx.roundRect(p.x-w/2,p.y-9,w,15,3);ctx.fill();ctx.fillStyle='#fff';ctx.textAlign='center';ctx.fillText(text,p.x,p.y+1);}
   for(const annotation of scene.annotations||[]){const p=project(base(annotation.x,annotation.y,120));const text=annotation.text.replace(/\s+/g,' ').trim();ctx.font='500 5.5px sans-serif';ctx.lineWidth=1.5;ctx.strokeStyle='rgba(25,48,54,.8)';ctx.strokeText(text,p.x,p.y);ctx.fillStyle='rgba(255,255,255,.9)';ctx.textAlign='left';ctx.fillText(text,p.x,p.y);}
  const chosen=gridHotspots.current.find(point=>point.code===pickedGrid);
  if(chosen){
    ctx.beginPath();ctx.arc(chosen.x,chosen.y,8,0,Math.PI*2);
    ctx.strokeStyle='#ffcf56';ctx.lineWidth=2;ctx.stroke();
    ctx.font='700 11px sans-serif';ctx.textAlign='left';
    ctx.strokeStyle='#20272d';ctx.lineWidth=4;
    ctx.strokeText(chosen.code,chosen.x+12,chosen.y-9);
    ctx.fillStyle='#ffdf86';ctx.fillText(chosen.code,chosen.x+12,chosen.y-9);
  }
  const compassX=W-42,compassY=47;ctx.beginPath();ctx.arc(compassX,compassY,20,0,Math.PI*2);ctx.fillStyle='rgba(255,255,255,.82)';ctx.fill();ctx.strokeStyle='#8aa5ae';ctx.stroke();ctx.save();ctx.translate(compassX,compassY);ctx.rotate(rad);ctx.beginPath();ctx.moveTo(0,-12);ctx.lineTo(5,5);ctx.lineTo(0,2);ctx.lineTo(-5,5);ctx.closePath();ctx.fillStyle='#df1634';ctx.fill();ctx.restore();ctx.fillStyle='#334e5b';ctx.font='700 9px sans-serif';ctx.textAlign='center';ctx.fillText('CAD +Y',compassX,compassY-24);
  const metres=([100,50,20,10,5,2,1].find(value=>value*scale<=100)??1),bar=metres*scale;
  const sx=20,sy=H-21;
  ctx.fillStyle='rgba(13,32,38,.84)';ctx.beginPath();ctx.roundRect(sx-8,sy-27,Math.max(bar+16,48),37,5);ctx.fill();
  ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(sx,sy-5);ctx.lineTo(sx,sy);ctx.lineTo(sx+bar,sy);ctx.lineTo(sx+bar,sy-5);ctx.stroke();
  ctx.fillStyle='#fff';ctx.font='600 11px sans-serif';ctx.textAlign='left';ctx.fillText(`${metres} m`,sx,sy-9);
 },[scene,labelZones,yaw,pitch,zoom,pan,gridPick,pickedGrid,size,overlay,showBoundary,showSlopeHatch,walls,applicable,showOrtho,supportsOrtho,ortho,orthoOpacity]);
 function measureTouches(){
  const [first,second]=touches.current.values();
  return first&&second?{x:(first.x+second.x)/2,y:(first.y+second.y)/2,distance:Math.hypot(first.x-second.x,first.y-second.y)}:null;
 }
 function endTouch(pointerId:number){
  if(!touches.current.delete(pointerId))return false;
  const wasMultiTouch=multiTouch.current;
  touchGesture.current=measureTouches();
  if(!touches.current.size)multiTouch.current=false;
  return wasMultiTouch;
 }
 function cancel(e:React.PointerEvent<HTMLCanvasElement>){
  endTouch(e.pointerId);
  if(drag.current?.pointerId===e.pointerId)drag.current=null;
 }
 function down(e:React.PointerEvent<HTMLCanvasElement>){
  if(e.pointerType==='touch'){
   touches.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
   if(touches.current.size>1){
    multiTouch.current=true;
    touchGesture.current=measureTouches();
    drag.current=null;
   }
   if(multiTouch.current){e.currentTarget.setPointerCapture(e.pointerId);return;}
  }
  const mode=e.button===1||e.button===2||e.shiftKey?'pan':'orbit';if(e.button===1||mode==='pan')e.preventDefault();drag.current={pointerId:e.pointerId,x:e.clientX,y:e.clientY,yaw,pitch,panX:pan.x,panY:pan.y,mode};e.currentTarget.setPointerCapture(e.pointerId);}
 function move(e:React.PointerEvent<HTMLCanvasElement>){if(touches.current.has(e.pointerId)){
   touches.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
   if(multiTouch.current){
    const previous=touchGesture.current,next=measureTouches();
    touchGesture.current=next;
    if(previous&&next){
     const dx=next.x-previous.x,dy=next.y-previous.y;
     if(dx||dy)setPan(value=>({x:value.x+dx,y:value.y+dy}));
     if(previous.distance>=1&&next.distance>=1&&next.distance!==previous.distance){
      const ratio=next.distance/previous.distance;
      setZoom(value=>Math.max(.65,Math.min(5,value*ratio)));
     }
    }
    return;
   }
  }
  if(drag.current?.pointerId!==e.pointerId)return;const d=drag.current,dx=e.clientX-d.x,dy=e.clientY-d.y;if(d.mode==='pan'){setPan({x:d.panX+dx,y:d.panY+dy});return;}setYaw(((d.yaw+dx*.7)%360+360)%360);setPitch(Math.max(12,Math.min(84,d.pitch-dy*.42)));}
 function up(e:React.PointerEvent<HTMLCanvasElement>){if(endTouch(e.pointerId)||drag.current?.pointerId!==e.pointerId)return;const start=drag.current;drag.current=null;if(start?.mode==='orbit'&&Math.hypot(e.clientX-start.x,e.clientY-start.y)<5){const rect=e.currentTarget.getBoundingClientRect(),x=e.clientX-rect.left-e.currentTarget.clientLeft,y=e.clientY-rect.top-e.currentTarget.clientTop;if(gridPick){const target=gridHotspots.current.map(h=>({h,d:Math.hypot(h.x-x,h.y-y)})).sort((a,b)=>a.d-b.d)[0];if(target&&target.d<42){setPickedGrid(target.h.code);onLocationPick?.(target.h.code);}else setCopyMessage('그리드 교차점 근처를 눌러주세요.');return;}const target=hotspots.current.map(h=>({h,d:Math.hypot(h.x-x,h.y-y)})).sort((a,b)=>a.d-b.d)[0];if(target&&target.d<38)onSelect(target.h.id);}}
 function keydown(e:React.KeyboardEvent<HTMLCanvasElement>){
  const direction={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if(direction){
   e.preventDefault();
   const [dx,dy]=direction;
   if(e.shiftKey){setPan(value=>({x:value.x+dx*30,y:value.y+dy*30}));return;}
   if(dx)setYaw(value=>(value+dx*8+360)%360);
   if(dy)setPitch(value=>Math.max(12,Math.min(84,value-dy*5)));
   return;
  }
  if(e.key==='Home'){e.preventDefault();reset();}
  if(e.key==='+'||e.key==='='){e.preventDefault();setZoom(value=>Math.min(5,value*1.2));}
  if(e.key==='-'){e.preventDefault();setZoom(value=>Math.max(.65,value/1.2));}
 }

 const top=()=>{setYaw(0);setPitch(84)},front=()=>{setYaw(0);setPitch(24)},side=()=>{setYaw(90);setPitch(30)},wheel=(e:React.WheelEvent<HTMLCanvasElement>)=>{e.preventDefault();setZoom(v=>Math.max(.65,Math.min(5,v*(e.deltaY<0?1.12:.89))))},reset=()=>{setYaw(322);setPitch(58);setZoom(1);setPan({x:0,y:0})},copyLocation=async()=>{if(!pickedGrid)return;try{await navigator.clipboard.writeText(pickedGrid);setCopyMessage(`${pickedGrid} 복사 완료`);}catch{setCopyMessage(`${pickedGrid} · 작업 위치에 직접 입력하세요.`);}},toggleFullscreen=()=>{if(!viewer.current)return;if(document.fullscreenElement===viewer.current){void document.exitFullscreen()}else{void viewer.current.requestFullscreen()}};
 return <section ref={viewer} className="cad-orbit" aria-label="CAD 기반 360도 공장 배치도"><div className="cad-orbit-head"><div><span className="cad-badge">CAD SITE · 3D ORBIT</span><h3>CAD 대지 형상 · 공장·크레인 3D 배치</h3><p>대지 전체를 기본 맞춤 · 회전/이동/확대 가능 · 법면 해칭은 평면 참고표시이며 실제 표고·경사값이 아닙니다.</p></div><div className="cad-view-controls" role="group" aria-label="카메라 시점 및 확대 조절"><button type="button" onClick={front}>정면</button><button type="button" onClick={side}>측면</button><button type="button" onClick={top}>상부</button><button type="button" aria-label="축소" title="축소" onClick={()=>setZoom(v=>Math.max(.65,v/1.2))}>−</button><span className="cad-zoom-value" aria-live="polite">{Math.round(zoom*100)}%</span><button type="button" aria-label="확대" title="확대" onClick={()=>setZoom(v=>Math.min(5,v*1.2))}>＋</button><button type="button" onClick={reset}>초기화</button><button type="button" onClick={toggleFullscreen}>{fullscreen?'화면 복귀':'전체화면'}</button></div></div>{applicable&&<div className="cad-label-list"><label>대지경계 합치기 <input type="file" accept=".json" onChange={e=>{void openOverlay(e.target.files?.[0]);e.target.value='';}}/></label>{overlay&&<button type="button" aria-pressed={showBoundary} onClick={()=>setShowBoundary(value=>!value)}>{showBoundary?'경계·벽체 숨기기':'경계·벽체 보기'}</button>}{supportsOrtho&&<button type="button" aria-pressed={showOrtho} onClick={()=>{if(!showOrtho&&(!orthoRequest||orthoError))setOrthoRequest(value=>value+1);setShowOrtho(!showOrtho);}}>{showOrtho?'정사영상 끄기':'2025 정사영상 겹쳐 보기'}</button>}<span role="status">{overlayMessage}</span></div>}
 {showOrtho&&supportsOrtho&&ortho&&<label className="cad-ortho-opacity">정사영상 진하기 <input type="range" min="10" max="100" value={orthoOpacity} onChange={e=>setOrthoOpacity(e.currentTarget.valueAsNumber)}/> <output>{orthoOpacity}%</output></label>}
 {showOrtho&&supportsOrtho&&<p className="cad-orbit-foot" role="status">{orthoError||(ortho?'참고 정합 · 국토지리정보원 2025 정사영상 · 검증 모서리 차이 약 2.6 m. 토지 경계 및 측량 성과 확인에는 별도 자료가 필요합니다.':'정사영상을 불러오는 중…')} <a href="https://www.data.go.kr/data/15059919/fileData.do" target="_blank" rel="noopener noreferrer">정사영상 출처</a></p>}<div className="cad-grid-picker" style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:8,padding:"10px 16px",color:"#eef4f7"}}><button type="button" aria-pressed={gridPick} className={gridPick?'primary':'secondary'} onClick={()=>{setGridPick(v=>!v);setCopyMessage('')}}>{gridPick?'위치 선택 중 · 그리드 교차점을 클릭':'기둥·작업 위치 선택'}</button><b>{pickedGrid?`위치 코드 ${pickedGrid}`:'선택한 위치 없음'}</b>{pickedGrid&&<button type="button" className="secondary" onClick={()=>void copyLocation()}>위치 코드 복사</button>}<small>{gridPick?'기둥 근처의 X축 A~E와 Y축 1~20 교차점을 누르세요.':'위치 선택을 켜고 도면을 누르면 작업 위치 코드가 만들어집니다.'} {copyMessage}</small></div><div className="cad-orbit-grid"><div className="cad-model"><div className="cad-model-label"><span>대지 전체 · CAD 3D 모델</span><label hidden={!!overlay&&showBoundary} className="cad-slope-toggle"><input type="checkbox" checked={showSlopeHatch} onChange={e=>setShowSlopeHatch(e.target.checked)}/>법면 참고 해칭</label><span>회전 {Math.round(yaw)}° · 확대 {Math.round(zoom*100)}%</span></div><canvas ref={canvas} className="cad-orbit-canvas" tabIndex={0} role="img" aria-label="CAD 도면에서 가져온 공장 구조 3D 모델. 왼쪽 드래그로 회전하고 마우스 휠 버튼을 누른 채 움직여 배치도 전체를 이동하며 휠 회전이나 확대 버튼으로 크기를 조정하세요. 터치 화면에서는 한 손가락으로 회전하고 두 손가락을 같은 방향으로 끌어 이동하거나 벌렸다 오므려 확대·축소하세요." onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onLostPointerCapture={cancel} onAuxClick={e=>e.preventDefault()} onContextMenu={e=>e.preventDefault()} onWheel={wheel} onKeyDown={keydown}/><div className="cad-canvas-hint">휠 버튼 누른 채 또는 두 손가락 드래그: 전체 이동 · 왼쪽 드래그: 회전 · 휠 또는 두 손가락 벌리기/오므리기: 확대/축소 · 키보드 Shift+방향키 이동, +/− 확대·축소, Home 초기화</div></div></div><div className="cad-orbit-foot"><span>{scene?`${scene.columns.length}개 CAD 기둥 · ${scene.girders?.length||0}개 기둥 간 거더 · X축 A–E / Y축 1–20 축 · 도면선 ${scene.paths.length}개`: 'CAD 모델 데이터 확인 중'}</span><span>{scene?`3D 기둥·X거더·레일 기준고 ${scene.supportLevelZ?.toLocaleString('ko-KR')||'미확인'}mm · 오버헤드크레인 ${scene.equipmentModels?.filter(item=>item.type==='overhead').length||0}대`:'CAD 기준고 확인 중'} · 크레인 본체 높이·단면은 도면 실측값이 아닌 시각화 형상입니다.</span></div>{!scene&&<p role="status" className="cad-scene-warning">운영 저장소에서 CAD 기반 모델을 불러오지 못했습니다. 이전 엑셀 배치도로 대체 표시하지 않습니다.</p>}<div className="cad-label-list" aria-label="CAD 홀 표식 선택">{labelZones.map(l=><button key={`${l.text}-${l.x}`} type="button" disabled={!l.id} onClick={()=>l.id&&onSelect(l.id)}><b>{l.text}</b><span>{l.id?`작업 ${l.count?.work??0} · 예정 ${l.count?.expected??0}`:'업무 구역 연결 미확인'}</span></button>)}</div><details className="cad-source"><summary>도면 출처와 기준</summary><p>{scene?.sourceFile||'CAD 원본 확인 중'} · {scene?.sourceDate||''}</p><p>{scene?.note||'CAD 벽 선·기둥 기호·설비 형상을 사용합니다.'}</p></details></section>;
}
