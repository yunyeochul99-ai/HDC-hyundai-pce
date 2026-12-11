export const intakeMethods=[
 ['cbm','상태보전 (CBM)'],['tbm','주기보전 (TBM)'],['dm','일상보전 (DM)'],['ir','분해점검형 보전 (IR)'],
 ['pdm','예지보전 (PdM)'],['pbm','계획사후보전 (PBM)'],['ebm','긴급사후보전 (EBM)'],['cm','개량보전 (CM)'],['mp','보전예방 (MP)'],
] as const;
export type IntakeMethod=(typeof intakeMethods)[number][0];
const marker=new RegExp('^\\[보전방식:('+intakeMethods.map(([code])=>code).join('|')+')\\]\\r?\\n');
export const intakeMethod=(value:string)=>(value.match(marker)?.[1]??'') as IntakeMethod|'';
export const intakeMemo=(value:string)=>value.replace(marker,'');
export const intakeNote=(value:string,method:IntakeMethod|'')=>(method?'[보전방식:'+method+']\n':'')+intakeMemo(value);
export const methodLabels=[...intakeMethods,['','미분류'] as const];

export function workRecordMethod(record:{note?:string;planning?:{category?:string}}):IntakeMethod|''{
 const method=intakeMethod(record.note??'');
 if(method)return method;
 if(record.planning?.category==='긴급사후보전')return 'ebm';
 if(record.planning?.category==='상태기반')return 'cbm';
 if(record.planning?.category==='개선보전')return 'cm';
 return '';
}
