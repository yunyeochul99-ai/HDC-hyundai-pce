import {evaluateFftIso,fftZones,type IsoEvidence} from './fft-iso';

export default function FFTISO({evidence,sourceStatus,matches}:{evidence?:IsoEvidence;sourceStatus?:string;matches:boolean}){
 const result=evaluateFftIso(evidence);
 return <section className="fft-iso" aria-label="ISO 진동 심각도">
  <div className="fft-iso-head"><h3>ISO 진동 심각도</h3><strong className={result.ok?'fft-zone-'+result.zone:'fft-zone-pending'}>
   {result.ok?result.zone+' 구역':matches?'판정 보류':'보고서 미선택'}</strong></div>
  {result.ok?<p><b>{result.evidence.value} mm/s RMS</b> · {result.evidence.standard} · {result.evidence.machineGroup} · {result.evidence.support}</p>
   :matches&&<p>{result.reason} <b>mg·g 가속도값과 FFT 피크는 등급으로 바꾸지 않습니다.</b></p>}
  <ul className="fft-zone-grid" aria-label={result.ok?'설비별 등급 경계 (mm/s RMS)':'등급 색상 안내 · 현재 판정 아님'}>{fftZones.map((z,i)=>
   <li key={z.zone} className={'fft-zone-'+z.zone+(result.ok&&result.zone===z.zone?' is-current':'')} aria-current={result.ok&&result.zone===z.zone?'true':undefined}>
    <b>{z.zone}</b><span>{z.label}</span>{result.ok&&<small>{result.thresholds[i]} mm/s RMS</small>}
   </li>)}</ul>
  {result.ok?<details className="fft-info"><summary>측정 조건·기준 출처</summary>
    <p>{result.evidence.equipmentId} · {result.evidence.ratedPowerKw} kW · {result.evidence.rpm} rpm · {result.evidence.load} · {result.evidence.point} / {result.evidence.direction} · {result.evidence.bandHz.join('–')} Hz</p>
    <p>{result.evidence.standard} {result.evidence.clause} · {result.evidence.source} · 확인 {result.evidence.reviewedBy} / {result.evidence.reviewedOn}</p>
   </details>:<p className="fft-iso-note">위 색상은 구역 안내입니다. 첨부 예시의 Class II 수치는 공통 기준으로 사용하지 않습니다.{sourceStatus&&<> · 원 보고서 소견: <b>{sourceStatus}</b> (ISO 구역 아님)</>}</p>}
  <p className="fft-iso-note">등급은 진동 심각도입니다. 운전·정지·재가동은 현장 절차에 따라 권한자가 판단합니다.</p>
 </section>;
}

export function FFTProcess(){return <details className="fft-info"><summary>측정부터 정비 이력까지</summary>
 <ol className="fft-steps"><li>① 측정</li><li>② 심각도 판정</li><li>③ FFT 원인 진단</li><li>④ 조치·작업계획</li><li>⑤ 기록·재측정</li></ol>
 <p>실제 측정값과 원본 보고서에서 시작해, 확인된 이상을 후속 작업계획과 연결합니다. 조치 후 같은 설비·측정점·운전 조건에서 다시 확인합니다.</p>
 <p><a href="https://www.iso.org/standard/89921.html" target="_blank" rel="noreferrer">ISO 20816-1:2026 일반 지침</a> · <a href="https://www.iso.org/standard/89922.html" target="_blank" rel="noreferrer">ISO 20816-3:2026 적용 대상</a> · <a href="https://www.iso.org/standard/68128.html" target="_blank" rel="noreferrer">ISO 13373-2 분석·진단</a> · <a href="https://www.iso.org/standard/71194.html" target="_blank" rel="noreferrer">ISO 17359 상태감시</a></p>
 </details>}
