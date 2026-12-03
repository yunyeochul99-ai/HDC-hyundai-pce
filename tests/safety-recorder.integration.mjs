// Run against an isolated PGlite database; never against production.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.HDC_PGLITE_MODULE || '@electric-sql/pglite');
const db=new PGlite();
const owner='00000000-0000-4000-8000-000000000001';
const actor='00000000-0000-4000-8000-000000000002';
const other='00000000-0000-4000-8000-000000000003';
const notApproved='00000000-0000-4000-8000-000000000004';
const entry='00000000-0000-4000-8000-000000000005';
const decision='00000000-0000-4000-8000-000000000006';
await db.exec(`
create role authenticated; create role anon;
create schema auth; create schema hdc_v2_private;
grant usage on schema hdc_v2_private to authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as
'select nullif(current_setting(''request.jwt.claim.sub'',true),'''')::uuid';
create table public.hdc_v2_records(id text primary key,owner_id uuid,body jsonb,version integer,updated_at timestamptz default now());
create table public.hdc_v2_form_owner(owner_id uuid);
create table public.hdc_v2_work_archives(record_id text,archived boolean);
create table public.hdc_v2_inspection_requests(id text);
create table hdc_v2_private.workflow_events(entity_id text,stage text,actor_id uuid,actor_name text);
create function hdc_v2_private.is_approved() returns boolean language sql stable
as 'select coalesce(auth.uid()::text in (''${owner}'',''${actor}'',''${other}''),false)';
insert into auth.users values ('${owner}'),('${actor}'),('${other}'),('${notApproved}');
insert into public.hdc_v2_form_owner values ('${owner}');
insert into public.hdc_v2_records(id,owner_id,body,version) values
('assigned','${owner}','{"type":"workorder","status":"접수","assignee":"Operator","approval":"unchanged"}',1),
('unassigned','${owner}','{"type":"workorder","status":"접수","assignee":"Someone else"}',1),
('completed','${owner}','{"type":"workorder","status":"완료","assignee":"Operator"}',1),
('archived','${owner}','{"type":"workorder","status":"접수","assignee":"Operator"}',1),
('self','${actor}','{"type":"workorder","status":"접수","assignee":"Operator"}',1),
('inspection','${owner}','{"type":"workorder","status":"접수","assignee":"Operator"}',1);
insert into public.hdc_v2_work_archives values ('archived',true);
insert into public.hdc_v2_inspection_requests values ('inspection');
insert into hdc_v2_private.workflow_events values ('assigned','approve','${owner}','Owner');
`);
await db.exec(await readFile(new URL('../supabase/migrations/20261203090000_assigned_safety_recording.sql',import.meta.url),'utf8'));
await db.exec(`insert into hdc_v2_private.safety_recorders values ('${actor}','Operator'), ('${notApproved}','Blocked');`);
const signIn=async(id)=>db.exec(`reset role; select set_config('request.jwt.claim.sub','${id}',false); set role authenticated;`);
const view=async id=>(await db.query('select public.hdc_v2_safety_record_view($1) as value',[id])).rows[0].value;
const add=(id,version=1,key=entry,kind='accept',note='observed')=>db.query('select public.hdc_v2_safety_record_add($1,$2,$3,$4,$5)',[id,version,key,kind,note]);
await signIn(actor);
assert.equal((await view('assigned')).canWrite,true);
for(const id of ['unassigned','completed','archived','self','inspection','absent']){
  assert.equal((await view(id)).canWrite,false);await assert.rejects(add(id),{code:'42501'});
}
await assert.rejects(add('assigned',0),{code:'PT409'});
await assert.rejects(add('assigned',1,entry,'approve'),{code:'22023'});
await assert.rejects(add('assigned',1,entry,'check','  '),{code:'22023'});
await assert.rejects(db.query('select * from hdc_v2_private.safety_recorders'),{code:'42501'});
await add('assigned');await add('assigned');
await assert.rejects(add('assigned',1,decision),{code:'PT409'});
await add('assigned',1,decision,'restart','판단 근거');
const state=await view('assigned');
assert.equal(state.accepted,true);assert.equal(state.entries.length,2);
assert.ok(state.entries.every(e=>e.actor_name==='Operator'));
await signIn(other);
await assert.rejects(add('assigned'),{code:'42501'});assert.deepEqual((await view('assigned')).entries,[]);
await signIn(notApproved);await assert.rejects(add('assigned'),{code:'42501'});
await db.exec('reset role; set role anon;');
await assert.rejects(view('assigned'),{code:'42501'});
await signIn(owner);assert.equal((await view('assigned')).entries.length,2);assert.equal((await view('assigned')).canWrite,false);
await db.exec('reset role;');
const result=await db.query("select version,body from public.hdc_v2_records where id='assigned'");
assert.deepEqual(result.rows[0],{version:1,body:{type:'workorder',status:'접수',assignee:'Operator',approval:'unchanged'}});
assert.deepEqual((await db.query("select stage,actor_id from hdc_v2_private.workflow_events where entity_id='assigned' order by stage")).rows,[{stage:'accept',actor_id:actor},{stage:'approve',actor_id:owner}]);
await db.exec("update public.hdc_v2_records set body=jsonb_set(body,'{assignee}',to_jsonb('Someone else'::text)) where id='assigned';");
await signIn(actor);await assert.rejects(add('assigned'),{code:'42501'});
await db.exec('reset role;');
await db.exec("update public.hdc_v2_records set body=body||'{\"assignee\":\"Operator\",\"items\":[{\"name\":\"Existing item\",\"standard\":\"Keep\",\"result\":\"미점검\"},{\"name\":\"Second\",\"standard\":\"Keep\",\"result\":\"미점검\"}],\"photoIds\":[\"same\"]}'::jsonb where id='assigned';");
await db.exec(await readFile(new URL('../supabase/migrations/20261203091700_assigned_safety_checklist.sql',import.meta.url),'utf8'));
const checklist=(id,version,changes)=>db.query('select public.hdc_v2_safety_checklist_save($1,$2,$3) as value',[id,version,JSON.stringify(changes)]);
const good={index:0,result:'양호',value:'Measured'};
await signIn(other);await assert.rejects(checklist('assigned',1,[good]),{code:'42501'});
await signIn(actor);
for(const id of ['unassigned','completed','archived','self','inspection']){
  await assert.rejects(checklist(id,1,[good]),{code:'42501'});
}
await assert.rejects(checklist('assigned',0,[good]),{code:'PT409'});
await assert.rejects(checklist('assigned',1,[{...good,status:'완료'}]),{code:'22023'});
await assert.rejects(checklist('assigned',1,[good,{...good,index:5}]),{code:'22023'});
await assert.rejects(checklist('assigned',1,[good,good]),{code:'22023'});
assert.equal((await view('assigned')).entries.length,2);
const saved=(await checklist('assigned',1,[good,{index:1,result:'미점검',value:'Not reproduced'}])).rows[0].value;
assert.equal(saved.version,2);
assert.equal(saved.status,'접수');assert.equal(saved.approval,'unchanged');
assert.equal(saved.assignee,'Operator');assert.deepEqual(saved.photoIds,['same']);
assert.deepEqual(saved.items,[{name:'Existing item',standard:'Keep',result:'양호',value:'Measured'},{name:'Second',standard:'Keep',result:'미점검',value:'Not reproduced'}]);
await assert.rejects(checklist('assigned',1,[good]),{code:'PT409'});
assert.equal((await checklist('assigned',2,[good])).rows[0].value.version,2);
assert.equal((await view('assigned')).entries.length,4);
await db.exec('reset role; set role anon;');
await assert.rejects(checklist('assigned',2,[good]),{code:'42501'});
console.log('Facility checklist: permission, validation, rollback, item-only updates and audit checks passed.');
await db.close();
console.log('Safety recorder: assigned, denied, stale, duplicate, actor identity, approval and reassignment checks passed.');
