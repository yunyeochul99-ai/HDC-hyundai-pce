import test from 'node:test';
import assert from 'node:assert/strict';
import {buildIntake, intakeDateOf, receivedOn, completedOn, needsCompletionTime} from '../src/today-intake.ts';
const equipmentName=(id)=>id==='E1'?'콘크리트 이송 엘리베이터':'기타 설비';
const memberName=()=>'담당A';
const requests=[
 {id:'R1',equipment_id:'E1',symptom:'소음 증가',assignee_id:'M1',created_at:'2026-12-05T09:00:00+09:00',completed_at:'2026-12-07T18:30:00+09:00',inspection_id:'I1',archived:false},
 {id:'R2',equipment_id:'E2',symptom:'누유',assignee_id:'',created_at:'2026-12-07T23:30:00+09:00',completed_at:'',inspection_id:'',archived:false},
];
const work=[
 {id:'W1',title:'벨트 교체',equipmentName:'콘크리트 이송 엘리베이터',assignee:'담당A',status:'완료',createdAt:'2026-12-07T08:00:00+09:00',planning:{actualEndAt:'2026-12-07T17:05'}},
 {id:'W2',title:'모터 점검',equipmentName:'콘크리트 이송 엘리베이터',assignee:'담당B',status:'완료',createdAt:'2026-12-06T10:00:00+09:00',planning:{}},
 {id:'W3',title:'노라 교체',equipmentName:'시멘트 사일로 벨트',assignee:'담당C',status:'완료',createdAt:'2026-12-07T09:00:00+09:00',planning:{}},
];
const workflow=[
 {entity_id:'W2',stage:'complete',occurred_at:'2026-12-07T16:00:00+00:00'},
 {entity_id:'W1',stage:'plan',occurred_at:'2026-12-06T23:50:00+09:00'},
];
const entries=buildIntake(requests,work,workflow,equipmentName,memberName);
const byId=Object.fromEntries(entries.map(r=>[r.id,r]));
test('KST 자정 경계: 완료 시각이 KST 12/8 01:00이면 12/8 당일 완료이고 12/6 당일이 아니다',()=>{
 const w2=byId.W2;
 assert.equal(intakeDateOf(w2.end),'2026-12-08');
 assert.equal(completedOn(w2,'2026-12-08'),true);
 assert.equal(completedOn(w2,'2026-12-06'),false);
 assert.equal(receivedOn(w2,'2026-12-06'),true);
 assert.equal(w2.endLabel,'완료 등록');
});
test('접수일과 완료일이 다른 점검은 양쪽 날짜에서 각각 한 번만 조회된다',()=>{
 const r1=byId.R1;
 assert.equal(receivedOn(r1,'2026-12-05'),true);
 assert.equal(completedOn(r1,'2026-12-07'),true);
 assert.equal(receivedOn(r1,'2026-12-07'),false);
 const on05=entries.filter(r=>intakeDateOf(r.at)==='2026-12-05'||intakeDateOf(r.end)==='2026-12-05');
 assert.deepEqual(on05.map(r=>r.id),['R1']);
 const on07=entries.filter(r=>intakeDateOf(r.at)==='2026-12-07'||intakeDateOf(r.end)==='2026-12-07');
 assert.equal(on07.filter(r=>r.id==='R1').length,1);
});
test('같은 날 접수·완료된 작업은 전체에서 한 번만 집계된다',()=>{
 const w1=byId.W1;
 assert.equal(receivedOn(w1,'2026-12-07'),true);
 assert.equal(completedOn(w1,'2026-12-07'),true);
 const on07=entries.filter(r=>intakeDateOf(r.at)==='2026-12-07'||intakeDateOf(r.end)==='2026-12-07');
 assert.equal(on07.filter(r=>r.id==='W1').length,1);
});
test('완료 등록 시각 대체: actualEnd가 없으면 workflow complete 시각을 사용한다',()=>{
 assert.equal(byId.W2.end,'2026-12-07T16:00:00+00:00');
 assert.equal(byId.W1.end,'2026-12-07T17:05+09:00');
 assert.equal(byId.W1.endLabel,'작업 종료');
});
test('완료 등록 시각이 전혀 없으면 보완 필요로 식별된다',()=>{
 assert.equal(byId.W3.end,undefined);
 assert.equal(needsCompletionTime(byId.W3),true);
 assert.equal(needsCompletionTime(byId.W1),false);
});
test('날짜 선택 조회: 12/5에는 접수 건만 보이고 미완료 접수는 당일 완료가 아니다',()=>{
 assert.equal(completedOn(byId.R1,'2026-12-05'),false);
 assert.equal(receivedOn(byId.R2,'2026-12-07'),true);
 assert.equal(completedOn(byId.R2,'2026-12-07'),false);
});
