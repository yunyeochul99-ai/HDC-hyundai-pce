import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
// Optional test dependency: import the pinned PGlite package from an isolated QA directory.
const {PGlite}=await import(process.env.HDC_PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite();
const facility='10000000-0000-4000-8000-000000000001',ordinary='10000000-0000-4000-8000-000000000002';
const dir=new URL('../supabase/migrations/',import.meta.url);
const file=(await readdir(dir)).find(f=>f.endsWith('_preventive_inspection_inbox.sql'));
const migration=await readFile(new URL(file,dir),'utf8');
const allowed=await db.query("select collname from pg_collation where collname in ('ko-x-icu','en-x-icu')");
const sql=allowed.rows.length===2?migration:migration.replace(/pg_catalog\."(?:ko|en)-x-icu"/g,'pg_catalog."C"');
const get=async(q,args=[])=>Object.values((await db.query(q,args)).rows[0])[0];
const today=()=>get("select to_char(now() at time zone 'Asia/Seoul','YYYY-MM-DD')");
try{
 await db.exec(`
 create role anon; create role authenticated;
 create schema auth; create schema hdc_v2_private; revoke all on schema hdc_v2_private from public;
 grant usage on schema hdc_v2_private to authenticated;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as
  $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table public.hdc_v2_profiles(id uuid primary key, approved boolean, display_name text);
 create table hdc_v2_private.safety_recorders(actor_id uuid primary key);
 create table public.hdc_v2_form_owner(owner_id uuid);
 create table public.hdc_v2_seed(key text primary key,payload jsonb);
 create table public.hdc_v2_custom_equipment(id text primary key,body jsonb);
 create table public.hdc_v2_custom_checklists(id text primary key,body jsonb);
 create table public.hdc_v2_equipment_lifecycle(equipment_id text primary key,status text);
 create table public.hdc_v2_form_archives(template_id text primary key,state text);
 create table public.hdc_v2_records(id text primary key,body jsonb);
 create function hdc_v2_private.hub_equipment(p_id text) returns jsonb language sql stable as
 $$ select e from public.hdc_v2_seed cross join lateral jsonb_array_elements(payload->'equipment') e where key='factory' and e->>'id'=p_id $$;
 create function hdc_v2_private.is_approved() returns boolean language sql stable as
 $$ select exists(select 1 from public.hdc_v2_profiles where id=auth.uid() and approved) $$;
 create function hdc_v2_private.save_planned_record(r jsonb,p jsonb) returns jsonb language plpgsql as
 $$ begin
 if (r->>'date') is distinct from to_char(now() at time zone 'Asia/Seoul','YYYY-MM-DD')
    or coalesce(r->>'dueDate','')<>'' then
   raise exception using errcode='42501',message='Unexpected user-assigned record date or deadline';
 end if;
 r:=r||'{"version":1}'::jsonb; insert into public.hdc_v2_records values(r->>'id',r);return r;end; $$;
 `);
 await db.exec(sql);
 const apiFix=await readFile(new URL('20261205024600_preventive_result_named_parameters.sql',dir),'utf8');
 await db.exec(apiFix);
 await db.exec(await readFile(new URL('20261205025700_preventive_result_schedule_dates.sql',dir),'utf8'));
 const namedFinish='select public.hdc_v2_finish_preventive_inbox(p_task => $1, p_record => $2)';
 const fakeId='90000000-0000-4000-8000-000000000001';
 await db.query('insert into auth.users values($1),($2)',[facility,ordinary]);
 await db.query("insert into public.hdc_v2_profiles values($1,true,'시설 담당'),($2,true,'일반 구성원')",[facility,ordinary]);
 await db.query('insert into hdc_v2_private.safety_recorders values($1)',[facility]);
 await db.query("insert into public.hdc_v2_seed values('factory',$1)",[{equipment:[{id:'A',name:'Asset A',grade:'A'},{id:'B',name:'Asset B',grade:'A'},{id:'Z',name:'Statutory',isStatutoryTarget:true}],checklists:[{id:'D',equipment:'A',cycle:'일일',items:[{name:'소음',criteria:'점검 기준서 제1항'}]},{id:'B-D',equipment:'B',cycle:'일일',items:[{name:'미확인',criteria:'현장 확인 필요'}]},{id:'Z-D',equipment:'Z',cycle:'일일',items:[{name:'법정',criteria:'법정 기준서'}]}]}]);
 assert.equal(await get("select hdc_v2_private.preventive_slot_date('2027-02-01','주간',5)::text"),'2027-02-27');
 assert.equal(await get("select hdc_v2_private.preventive_slot_date('2027-02-01','일일',6)::text"),'2027-02-06');
 assert.equal(await get("select hdc_v2_private.preventive_slot_date('2026-11-01','월간',11)::text"),'2026-11-02');
 assert.equal(await get("select hdc_v2_private.populate_preventive_inbox('2027-02-07')"),0);
 assert.equal(await get("select hdc_v2_private.populate_preventive_inbox('2027-02-01')"),1);
 assert.equal(await get("select hdc_v2_private.populate_preventive_inbox('2027-02-01')"),0);
 assert.equal(await get("select hdc_v2_private.populate_preventive_inbox('2027-02-02')"),0);
 assert.equal(await get("select count(*)::int from hdc_v2_private.preventive_inbox"),1);
 assert.equal(await get("select count(*)::int from hdc_v2_private.preventive_candidates() where equipment_id='Z'"),0);
 assert.equal(await get("select count(*)::int from hdc_v2_private.preventive_candidates() where equipment_id='B' and items is not null"),0);
 await db.exec("set role anon");
 await assert.rejects(db.query("select public.hdc_v2_preventive_inbox()"),{code:'42501'});
 await assert.rejects(db.query(namedFinish,[fakeId,{}]),{code:'42501'});
 await db.exec("reset role; set role authenticated");
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[ordinary]);
 assert.deepEqual(await get('select public.hdc_v2_preventive_inbox()'),{allowed:false});
 await assert.rejects(db.query(namedFinish,[fakeId,{}]),{code:'42501'});
 await assert.rejects(db.query("select hdc_v2_private.populate_preventive_inbox('2027-02-01')"),{code:'42501'});
 await assert.rejects(db.query("select * from hdc_v2_private.preventive_inbox"),{code:'42501'});
 await assert.rejects(db.query("select public.hdc_v2_add_special_preventive(gen_random_uuid(),'A','이상음','확인 기준')"),{code:'42501'});
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[facility]);
 assert.equal((await get('select public.hdc_v2_preventive_inbox()')).allowed,true);
 // Creating a special on a workday and retrying does not duplicate it.
 const d=await today();
 const working=(await get("select extract(isodow from (now() at time zone 'Asia/Seoul')::date)::int"))!==7;
 const uuid='20000000-0000-4000-8000-000000000001';
 if(working){
   const add="select public.hdc_v2_add_special_preventive($1,'A','추가 사유','정상 기준서 제1항')";
   assert.equal(await get(add,[uuid]),uuid);
   assert.equal(await get(add,[uuid]),uuid);
   let state=await get('select public.hdc_v2_preventive_inbox()');
   assert.equal(state.tasks[0].id,uuid);
   assert.equal(state.tasks[0].due_on,d);
   const finish=namedFinish;
   const body={id:'fixture-1',type:'inspection',equipmentId:'A',version:0,items:[{name:'특별점검',standard:'잘못된 기준',result:'양호'}]};
   await assert.rejects(db.query(finish,[uuid,body]),{code:'22023'});
   body.items[0].standard='정상 기준서 제1항';body.items[0].result='해당없음';
   await assert.rejects(db.query(finish,[uuid,body]),{code:'22023'});
   body.items[0].result='불량';
   await db.exec('reset role');
   const overdue=await get("update hdc_v2_private.preventive_inbox set due_on=due_on-1 where id=$1 returning due_on::text",[uuid]);
   await db.exec('set role authenticated');
   const saved=await get(finish,[uuid,{...body,date:'1900-01-01',dueDate:'2999-12-31'}]);
   assert.equal(saved.date,d); assert.equal(saved.dueDate,'');
   assert.equal(saved.assignee,'시설 담당'); assert.equal(saved.status,'접수');
   assert.deepEqual(await get(finish,[uuid,body]),saved);
   await assert.rejects(db.query(finish,[uuid,{...body,id:'fixture-2'}]),{code:'PT409'});
   state=await get('select public.hdc_v2_preventive_inbox()');
   assert.equal(state.tasks.find(t=>t.id===uuid).inspection_id,'fixture-1');
   assert.equal(state.tasks.find(t=>t.id===uuid).due_on,overdue);
 }else{
   await assert.rejects(db.query("select public.hdc_v2_add_special_preventive($1,'A','추가 사유','확인 기준')",[uuid]),{code:'22023'});
 }
 console.log('Preventive inbox SQL fixtures passed.');
}finally{await db.close();}
