export const intakeMethods=[
 ['cbm','상태보전 (CBM)'],['tbm','주기보전 (TBM)'],['dm','일상보전 (DM)'],['ir','분해점검형 보전 (IR)'],
] as const;
export type IntakeMethod=(typeof intakeMethods)[number][0];
const marker=/^\[보전방식:(cbm|tbm|dm|ir)\]\n/;
export const intakeMethod=(value:string)=>(value.match(marker)?.[1]??'') as IntakeMethod|'';
export const intakeMemo=(value:string)=>value.replace(marker,'');
export const intakeNote=(value:string,method:IntakeMethod|'')=>(method?'[보전방식:'+method+']\n':'')+intakeMemo(value);

export function suggestIntakeMethod(symptom:string):IntakeMethod|''{
 const text=intakeMemo(symptom);
 if(/(?:정기|주기)\s*(?:점검|교체|검사)|내용\s*연한|사용\s*연한|제조\s*(?:연월|년도)/.test(text))return 'tbm';
 if(/피복\s*(?:불량|손상|훼손)|(?:외피|피복)(?:가|이)?\s*(?:찢어|벗겨)|(?:이상\s*진동|이상\s*소음|과열|마모|누유)/.test(text))return 'cbm';
 return '';
}
