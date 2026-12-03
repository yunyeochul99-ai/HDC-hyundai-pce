export const fftZones=[
 {zone:'A',label:'낮은 진동 구역',tone:'green'},
 {zone:'B',label:'추세 관찰',tone:'yellow'},
 {zone:'C',label:'정밀점검 검토',tone:'orange'},
 {zone:'D',label:'우선 안전 검토',tone:'red'},
] as const;

// Optional structured evidence supplied only after a qualified review of the report.
// No generic table: ISO part/edition, equipment grouping, support and band must match.
export type IsoEvidence={
 standard:string; clause:string; equipmentId:string; machineGroup:string; ratedPowerKw:number;
 support:string; rpm:number; load:string; point:string; direction:string;
 source:string; reviewedBy:string; reviewedOn:string;
 metric:'broadband-velocity-rms'; unit:'mm/s RMS'; value:number;
 bandHz:[number,number]; requiredBandHz:[number,number];
 limits:[number,number,number]; equality:'lower-zone'|'upper-zone';
};

const label=(x:unknown):x is string=>typeof x==='string'&&x.trim().length>0;
const pos=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const band=(b:unknown):b is [number,number]=>Array.isArray(b)&&b.length===2&&pos(b[0])&&pos(b[1])&&b[0]<b[1];

export function evaluateFftIso(e?:IsoEvidence){
 if(!e)return {ok:false,reason:'종합 진동속도(mm/s RMS)와 설비별 적용 기준이 확인되지 않았습니다.'} as const;
 if(e.metric!=='broadband-velocity-rms'||e.unit!=='mm/s RMS'||typeof e.value!=='number'||!Number.isFinite(e.value)||e.value<0)
  return {ok:false,reason:'측정값이 종합 진동속도(mm/s RMS)로 확인되지 않았습니다.'} as const;
 if(!label(e.standard)||!/^ISO 20816-(?:[2-9]|\d{2,}):\d{4}$/.test(e.standard)||![e.clause,e.equipmentId,e.machineGroup,e.support,e.load,e.point,e.direction,e.source,e.reviewedBy,e.reviewedOn].every(label)||!pos(e.rpm)||!pos(e.ratedPowerKw))
  return {ok:false,reason:'적용 표준과 설비·운전 조건 또는 검토 근거가 불완전합니다.'} as const;
 if(!band(e.bandHz)||!band(e.requiredBandHz)||e.bandHz[0]!==e.requiredBandHz[0]||e.bandHz[1]!==e.requiredBandHz[1])
  return {ok:false,reason:'보고서의 종합 진동속도 산출 대역이 적용 기준과 일치하지 않습니다.'} as const;
 const t=e.limits;
 if(!Array.isArray(t)||t.length!==3||!t.every(pos)||!(t[0]<t[1]&&t[1]<t[2])||!['lower-zone','upper-zone'].includes(e.equality))
  return {ok:false,reason:'검토된 A/B·B/C·C/D 경계 또는 경계값 포함 규칙이 없습니다.'} as const;
 const upper=e.equality==='upper-zone';
 const idx=t.findIndex(x=>upper?e.value<x:e.value<=x);
 const thresholds=upper?['< '+t[0],t[0]+' 이상 ~ '+t[1]+' 미만',t[1]+' 이상 ~ '+t[2]+' 미만','≥ '+t[2]]:['≤ '+t[0],t[0]+' 초과 ~ '+t[1]+' 이하',t[1]+' 초과 ~ '+t[2]+' 이하','> '+t[2]];
 return {ok:true,zone:fftZones[idx<0?3:idx].zone,thresholds,evidence:e} as const;
}
