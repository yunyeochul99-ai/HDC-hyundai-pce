import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

test('planning lanes are independent views of the same record, with no lane delete', async()=>{
  const server=await createServer({server:{middlewareMode:true,ws:false},appType:'custom'});
  try{
    const {PlanningBoard,PlanFields}=await server.ssrLoadModule('/src/WorkPlanning.tsx');
    const {defaultPlan,defaultPolicy}=await server.ssrLoadModule('/src/maintenance.ts');
    const scheduled={...defaultPlan,category:'상태기반',window:'weekday',idleEquipment:true,estimatedMinutes:45};
    const record={id:'fixture',type:'workorder',status:'접수',title:'검증용 작업',equipmentName:'설비 A',assignee:'',date:'2026-12-03'};
    const html=(planning,canEdit=true)=>renderToStaticMarkup(createElement(PlanningBoard,{
      records:[{...record,planning}],policy:defaultPolicy,onOpen(){},onEditPlan(){},canEditPlan:()=>canEdit
    }));
    const lane=(markup,name)=>markup.split('<h3>'+name+'</h3>')[1]?.split('</section>')[0]??'';
    const long='장기·별도 근무일 정지',idle='유휴설비 관리';
    const both=html(scheduled);
    assert.doesNotMatch(both,/<button[^>]*>[^<]*삭제/);
    for(const name of [long,idle]){
      assert.match(lane(both,name),/검증용 작업/);
      assert.match(lane(both,name),/분류·일정 수정/);
      assert.doesNotMatch(lane(html(scheduled,false),name),/분류·일정 수정/);
    }
    const reclassified=html({...scheduled,idleEquipment:false});
    assert.doesNotMatch(lane(reclassified,idle),/검증용 작업/);
    assert.match(lane(reclassified,long),/검증용 작업/);
    const idleByType=html({...scheduled,idleEquipment:false,category:'유휴설비관리'});
    assert.match(lane(idleByType,idle),/검증용 작업/);
    assert.doesNotMatch(lane(html({...scheduled,window:'unplanned',estimatedMinutes:90}),long),/검증용 작업/);
    assert.match(lane(html({...scheduled,window:'unplanned',estimatedMinutes:91}),long),/검증용 작업/);
    const form=renderToStaticMarkup(createElement(PlanFields,{value:scheduled,onChange(){},isAdmin:true,policy:defaultPolicy,mode:'planning'}));
    assert.match(form,/별도 근무일 일정은 그대로 두면 유지됩니다/);
  }finally{await server.close();}
});
