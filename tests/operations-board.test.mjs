import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOperations, completedProductionResponses, dateRange, intervalLabel, workStep, matchesStatutoryPlan, upcomingStatutoryPlans, maintenanceMethodLabel } from '../src/operations-board.ts';
const now='2026-12-03';
const row=(id,fields={})=>({id,type:'workorder',equipmentId:'E-1',equipmentName:'설비 A',title:id,
 status:'접수',priority:'보통',assignee:'담당',date:now,dueDate:'',note:'',items:[],...fields});
test('KST calendar windows straddle months and years; frequency is not a view period',()=>{
 assert.deepEqual(dateRange(now,'week'),['2026-11-30','2026-12-06']);
 assert.deepEqual(dateRange('2027-01-01','week'),['2026-12-28','2027-01-03']);
 assert.deepEqual(dateRange('2028-02-29','month'),['2028-02-01','2028-02-29']);
 assert.deepEqual(dateRange('2027-01-01','year'),['2027-01-01','2027-12-31']);
 assert.equal(intervalLabel(7,'days'),'주간');
 assert.equal(intervalLabel(1,'months'),'월간');
 assert.equal(intervalLabel(12,'months'),'연간');
 assert.equal(intervalLabel(3,'months'),'3개월마다');
 assert.equal(intervalLabel(null,'days'),'주기 미등록');
});
test('no keyword triage; lateness, urgency and confirmed structured evidence supply reasons',()=>{
 const records=[row('fixed',{note:'[PDM:cement-transfer-priority]'}),
 row('late',{dueDate:'2026-11-28'}),row('urgent',{priority:'긴급'}),row('defect',{items:[{result:'불량'}]}),
 row('closed',{status:'완료',priority:'긴급'}),row('defect-unlinked',{type:'inspection',items:[{result:'불량'}]}),
 row('defect-linked',{type:'inspection',items:[{result:'불량'}]}),row('link',{sourceInspectionId:'defect-linked'})];
 const b=buildOperations(records,[],now,'week');
 assert.deepEqual(b.focus.map(x=>x.record.id),['urgent','defect','late']);
 assert.deepEqual(b.unlinked.map(x=>x.id),['defect-unlinked']);
 assert.deepEqual(b.undated.map(x=>x.id),['closed']);
});
test('period plans separate overdue, scheduled, unsupported and future dates',()=>{
 const p=(id,due,issues=[])=>({id,label:id,equipment:'E',due,issues,activeIds:[],source:'법정 검사'});
 const b=buildOperations([], [p('past','2026-11-20'),p('week','2026-12-04'),p('future','2026-12-07'),p('unknown','2026-12-04',['승인 필요']),p('bad','')],now,'week');
 assert.deepEqual(b.periodic.map(x=>x.id),['past','week']);
 assert.deepEqual(b.missing.map(x=>x.id),['unknown','bad']);
});
test('repair recurrence requires same equipment and verified part, with dates; waiting compared separately',()=>{
 const fix=(id,date)=>row(id,{status:'완료',planning:{category:'고장수리',actualEndAt:date+'T11:00',failurePart:'belt-1',failureCauseStatus:'확인',failureEvidence:'보고서',safetyChecked:true,functionChecked:true,qualityChecked:true,productionHandedOver:true}});
 const b=buildOperations([fix('a','2026-11-15'),fix('b','2026-12-01'),row('match',{planning:{failurePart:'belt-1'}}),
 row('other',{equipmentId:'E-2',planning:{failurePart:'belt-1'}}),
 row('cm',{status:'완료',planning:{category:'개선보전',actualEndAt:'2026-12-01T16:00',cmBeforeMinutes:60,cmAfterMinutes:45,cmUnit:'같은 1회',cmEvidence:'기록',cmWaitBeforeMinutes:20,cmWaitAfterMinutes:5,cmProcess:'라인',cmWaitReason:'배차'}})],[],now,'month');
 assert.deepEqual(b.focus.map(x=>x.record.id),['match']);
 assert.ok(b.recheck.some(x=>x.id==='a'));
 assert.equal(b.cm[0].metric.saved,15);
 assert.equal(b.cm[0].waiting.saved,15);
 assert.equal(workStep(row('held',{planning:{approval:'검토요청'}})),'공장장 검토 대기');
});

test('next year keeps linked statutory work out of special checks and excludes prior overdue schedules',()=>{
 const equipmentId='legal-asset';
 const legal={id:'register-plan',label:'법정검사 대상',equipment:'설비 A',equipmentId,due:'2027-02-13',issues:[],activeIds:['linked'],source:'법정 검사'};
 const records=[row('linked',{equipmentId,preventivePlanId:legal.id,dueDate:legal.due,planning:{productionImpact:true}}),
  row('regular',{equipmentId,dueDate:'2027-02-14',priority:'긴급'}),row('current',{dueDate:now,priority:'긴급'})];
 const next=buildOperations(records,[legal,{...legal,id:'past',due:'2026-11-01',activeIds:[]}],now,'nextYear');
 assert.deepEqual([next.start,next.end],['2027-01-01','2027-12-31']);
 assert.deepEqual(next.periodic.map(p=>p.id),[legal.id]);
 assert.deepEqual(next.focus.map(x=>x.record.id),['regular']);
 assert.deepEqual(next.dueOrders.map(x=>x.id),['regular']);
 assert.ok(!buildOperations(records,[legal],now,'month').focus.some(x=>x.record.id==='linked'));
});

test('production warnings distinguish observed conditions from urgent repairs and administrative priority',()=>{
 const b=buildOperations([
  row('observed',{planning:{category:'상태기반'}}),
  row('defect',{items:[{result:'불량'}]}),
  row('overdue',{dueDate:'2026-11-28'}),
  row('priority-only',{priority:'긴급'}),
  row('repair',{priority:'긴급',planning:{category:'고장수리'},items:[{result:'불량'}]}),
 ],[],now,'week');
 assert.deepEqual(b.earlyWarnings.map(x=>x.record.id),['defect','observed']);
 assert.deepEqual(b.emergencyRepairs.map(x=>x.id),['repair']);
});


test('statutory tab uses the linked plan and automatically lists upcoming unregistered inspections',()=>{
 const plan=(id,due)=>({id,label:id,equipment:'설비 A',equipmentId:'E-1',due,issues:[],activeIds:[],source:'법정 검사'});
 const linked=plan('linked','2026-12-07');
 const attached=row('record',{preventivePlanId:'linked',dueDate:'2026-12-07'});
 assert.equal(matchesStatutoryPlan(attached,linked),true);
 assert.equal(matchesStatutoryPlan({...attached,equipmentId:'E-2'},linked),false);
 const next=plan('next','2027-01-02');
 assert.deepEqual(upcomingStatutoryPlans([linked,next,plan('future','2027-01-03')],[attached],now),[next]);
 assert.deepEqual(upcomingStatutoryPlans([linked],[{...attached,status:'완료'}],now),[]);
});
test('method labels preserve source codes without assuming a generic preventive plan is time based',()=>{
 assert.equal(maintenanceMethodLabel('TBM→CBM 병행','예방보전',false),'TBM · CBM');
 assert.equal(maintenanceMethodLabel('DM / IR','예방보전',false),'DM · IR');
 assert.equal(maintenanceMethodLabel('법정검사','예방보전',true),'법정검사');
 assert.equal(maintenanceMethodLabel('','예방보전',false),'방식 확인 필요');
 assert.equal(maintenanceMethodLabel('','상태기반',false),'CBM');
});

test('completed production impact remains visible by verified completion date',()=>{
 const planning={productionImpact:true,actualEndAt:'2026-12-02T16:50'};
 const records=[
  row('completed',{status:'완료',date:'2026-11-30',planning}),
  row('active',{planning}),
  row('legacy',{status:'완료',date:'2026-12-01',planning:{productionImpact:true}}),
  row('no-impact',{status:'완료',planning:{...planning,productionImpact:false}}),
  row('future',{status:'완료',planning:{...planning,actualEndAt:'2026-12-04T16:50'}}),
  row('inspection',{type:'inspection',status:'완료',planning}),
 ];
 const selected=completedProductionResponses(records,'2026-12-01','2026-12-31',now);
 assert.deepEqual(selected.map(x=>[x.record.id,x.date,x.hasActualDate]),[
  ['completed','2026-12-02',true],['legacy','2026-12-01',false],
 ]);
 assert.equal(buildOperations(records,[],now,'month').focus.some(x=>x.record.id==='completed'),false);
});
