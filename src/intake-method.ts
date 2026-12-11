export const intakeMethods=[
 ['cbm','상태보전 (CBM)'],['tbm','주기보전 (TBM)'],['dm','일상보전 (DM)'],['ir','분해점검형 보전 (IR)'],
 ['pdm','예지보전 (PdM)'],['pbm','계획사후보전 (PBM)'],['ebm','긴급사후보전 (EBM)'],['cm','개량보전 (CM)'],['mp','보전예방 (MP)'],
] as const;
export type IntakeMethod=(typeof intakeMethods)[number][0];
export type IntakeSelection=IntakeMethod|'unclassified'|'';
const marker=new RegExp('^\\[보전방식:('+intakeMethods.map(([code])=>code).join('|')+'|unclassified)\\]\\r?\\n');
export const intakeSelection=(value:string)=>(value.match(marker)?.[1]??'') as IntakeSelection;
export function intakeMethod(value:string):IntakeMethod|''{
 const selection=intakeSelection(value);
 return selection==='unclassified'?'':selection;
}
export const intakeMemo=(value:string)=>value.replace(marker,'');
export const intakeNote=(value:string,method:IntakeSelection)=>(method?'[보전방식:'+method+']\n':'')+intakeMemo(value);
export const methodLabels=[...intakeMethods,['','미분류'] as const];

export function workRecordMethod(record:{note?:string;planning?:{category?:string}}):IntakeMethod|''{
 const method=intakeSelection(record.note??'');
 if(method)return method==='unclassified'?'':method;
 if(record.planning?.category==='긴급사후보전')return 'ebm';
 if(record.planning?.category==='상태기반')return 'cbm';
 if(record.planning?.category==='개선보전')return 'cm';
 return '';
}

const methodEvidence:ReadonlyArray<readonly [IntakeMethod,RegExp]>=[
 ['tbm',/(?:정기|주기|매월|매주|매년)\s*(?:예방\s*)?(?:점검|교체|검사)|내용\s*연한\s*(?:만료|도래)/],
 ['cbm',/(?:고장\s*(?:전|없음)|기능\s*정상).{0,45}(?:마모|누유|피복\s*손상|이상\s*(?:소음|진동)|풀림)|(?:피복\s*손상|볼트\s*풀림).{0,35}(?:선제|예방)\s*(?:점검|정비|조치)/],
 ['dm',/(?:일상|일일)\s*(?:점검|윤활|청소)\s*(?:실시|수행|완료)|시업\s*전\s*(?:점검|윤활|청소)/],
 ['ir',/(?:내부\s*상태|열화|손상)\s*확인\s*(?:목적으로|을\s*위해).{0,20}분해|분해\s*검사\s*(?:목적|계획|실시)/],
 ['pdm',/(?:열화|진동|마모)\s*추세.{0,35}(?:고장\s*시점|잔여\s*수명|교체\s*시점)\s*(?:예측|예상)/],
 ['pbm',/(?:기능\s*상실|고장\s*확인).{0,40}(?:정지\s*시간\s*확보|계획\s*정지|수리\s*일정\s*확정)/],
 ['ebm',/(?:기능\s*상실|작동\s*불가|설비\s*정지|고장\s*발생).{0,40}(?:즉시|긴급)\s*(?:수리|복구|보수)/],
 ['cm',/(?:구조|사양|재질)\s*(?:개선|변경).{0,35}(?:재발\s*방지|수명\s*연장|성능\s*향상)|(?:재발\s*방지|수명\s*연장).{0,35}(?:구조|사양|재질)\s*(?:개선|변경)/],
 ['mp',/(?:설계|도입)\s*단계.{0,35}(?:보전성|정비성|정비\s*접근성).{0,15}(?:반영|확보|개선)/],
];

export function suggestIntakeMethod(...evidence:(string|undefined)[]):IntakeMethod|''{
 const statements=evidence.flatMap(value=>intakeMemo(value??'').split(/[\n.!?]+/))
  .filter(line=>!/(?:미확인|미정|추정|검토\s*(?:예정|필요|중)|여부|근거\s*없)/.test(line));
 const matches=methodEvidence.filter(([,rule])=>statements.some(line=>rule.test(line)));
 const specific=matches.some(([method])=>method==='pdm')?matches.filter(([method])=>method!=='cbm'):matches;
 return specific.length===1?specific[0][0]:'';
}

export function classifyNewWork<T extends {
 type:string;version:number;title:string;note:string;
 items?:{note?:string}[];photoDetails?:Record<string,{caption:string}>;
 planning?:{failureEvidence?:string;cmEvidence?:string;installImprovements?:string;installNote?:string;emergencyReason?:string};
}>(record:T):T{
 if(record.type!=='workorder'||record.version!==0||intakeSelection(record.note))return record;
 const p=record.planning;
 const method=suggestIntakeMethod(record.title,record.note,...(record.items??[]).map(i=>i.note),
  ...Object.values(record.photoDetails??{}).map(photo=>photo.caption),
  p?.failureEvidence,p?.cmEvidence,p?.installImprovements,p?.installNote,p?.emergencyReason);
 return {...record,note:intakeNote(record.note,method||'unclassified')};
}
