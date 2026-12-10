export const intakeMethods=[
 ['cbm','상태보전 (CBM)'],['tbm','주기보전 (TBM)'],['dm','일상보전 (DM)'],['ir','분해점검형 보전 (IR)'],
] as const;
export type IntakeMethod=(typeof intakeMethods)[number][0];
const marker=/^\[보전방식:(cbm|tbm|dm|ir)\]\n/;
export const intakeMethod=(value:string)=>(value.match(marker)?.[1]??'') as IntakeMethod|'';
export const intakeMemo=(value:string)=>value.replace(marker,'');
export const intakeNote=(value:string,method:IntakeMethod|'')=>(method?'[보전방식:'+method+']\n':'')+intakeMemo(value);
