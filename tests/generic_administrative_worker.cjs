'use strict';
// Actual candidate Worker, original administrative engine functions, SQLite D1 shim.
// All accounts/records are ephemeral synthetic fixtures; no network or Cloudflare account.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{pathToFileURL}=require('node:url'),{D1}=require('./lib/d1_shim.js');
const BASE=path.join(__dirname,'../cloudflare/free-shared-test'),origin='https://candidate.example.test';
let count=0;const pass=t=>{console.log('PASS '+t);count++;};
(async()=>{
 const W=await import(pathToFileURL(path.join(BASE,'src/worker.js')).href),database=new D1(),boot=crypto.randomBytes(32).toString('hex'),env={DB:database,APP_SECRET:crypto.randomBytes(32).toString('hex'),BOOTSTRAP_TOKEN:boot};
 let ip=0;
 function client(){
  let cookie='',csrf='';const addr='10.0.0.'+(++ip);const call=async(method,p,body,override={})=>{
   const h={origin,'cf-connecting-ip':addr,'content-type':'application/json',...(cookie?{cookie}:{}),...(csrf?{'x-csrf-token':csrf}:{}),...override};
   const response=await W.handle(new Request(origin+p,{method,headers:h,body:method==='GET'?undefined:JSON.stringify(body||{})}),env);
   const j=await response.json();if(response.headers.has('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];if(j.csrf)csrf=j.csrf;
   return j;
  };call.api=(method,args)=>call('POST','/api',{method,args:args||{}});return call;
 }
 const admin=client(),anon=client();
 let r=await anon.api('whoAmI');assert.equal(r.code,'UNAUTHENTICATED');pass('unauthenticated access denied');
 r=await admin('POST','/auth/bootstrap',{token:boot,fullName:'מנהל בדיקה',email:'admin@example.test'});assert.ok(r.ok,r.message);const bt=r.enrollToken;
 assert.ok((await admin('POST','/auth/enroll/start',{token:bt})).ok);assert.ok((await admin('POST','/auth/enroll/confirm',{token:bt,pin:'4826'})).ok);
 assert.equal((await admin('POST','/auth/login',{email:'admin@example.test',pin:'0000'})).ok,false);
 assert.ok((await admin('POST','/auth/login',{email:'admin@example.test',pin:'4826'})).ok);pass('bootstrap, enrollment, invalid PIN refused and valid PIN login');
 assert.equal((await admin('POST','/admin/seed-administrative-synthetic',{}, {origin:'https://foreign.example.test'})).code,'CSRF');pass('foreign origin rejected');
 assert.ok((await admin('POST','/admin/seed-administrative-synthetic',{})).ok);
 assert.equal((await admin('POST','/admin/seed-administrative-synthetic',{})).ok,false);
 assert.equal((await admin('POST','/admin/seed-synthetic',{})).code,'POLICY_BLOCKED');
 const courses=await admin.api('courses.list'),cid=courses.data[0].id,rows=await admin.api('soldiers.list',{courseId:cid,opts:{}});assert.equal(rows.data.length,60);pass('administrative fixture loads 60 once; old seed blocked');
 const org=await admin.api('courses.org',{courseId:cid});assert.ok(org.ok,org.message);
 const d={full_name:'חניך בדיקה חדש',personal_number:'99009001',gender:'M',department_id:'fixture-dep-1',team_id:'fixture-team-1',enlistment_date:'2026-12-20'};
 const create={courseId:cid,data:d,idem_:'test-create-001'};r=await admin.api('soldiers.create',create);assert.ok(r.ok,r.message);const id=r.data.id,again=await admin.api('soldiers.create',create);assert.equal(again.data.id,id);pass('create and retry with same idempotency key');
 const duplicate=await admin.api('soldiers.create',{courseId:cid,data:d,idem_:'test-create-002'});assert.equal(duplicate.ok,false);
 const rejected=await admin.api('soldiers.create',{courseId:cid,data:{...d,unsupported:'x'}});assert.equal(rejected.ok,false);pass('duplicate identifier and unreviewed field refused');
 let card=await admin.api('soldiers.card',{id});assert.ok(card.ok,card.message);assert.equal(card.data.soldier.full_name,d.full_name);
 assert.deepEqual(Object.keys(card.data).sort(),['course','department_name','soldier','team_name']);pass('card contains only reviewed fields');
 // Simulate a populated pre-upgrade cache using inert synthetic fields only.
 const identity=await admin('GET','/auth/me');assert.ok(identity.ok);
 const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
 const date=new Date().toISOString().slice(0,10);
 const oldReadKey=hash(['v1','soldiers.card',JSON.stringify({id}),identity.userId,identity.role,identity.courseIds.join(','),date].join('|'));
 const tabs=['CommanderAssignments','Courses','Departments','Soldiers','Teams','Users'];
 const versionRows=database.db.prepare('SELECT tbl, ver FROM meta').all();
 const versions=Object.fromEntries(versionRows.map(v=>[v.tbl,v.ver]));
 const metavers=tabs.map(t=>t+':'+(versions[t]||0)).join('|');
 const legacyBody=JSON.stringify({ok:true,data:{legacy_unreviewed:'not part of current administrative contract'}});
 await database.prepare('INSERT OR REPLACE INTO cache (k,vers,body,exp) VALUES (?1,?2,?3,?4)').bind(oldReadKey,metavers,legacyBody,Date.now()+300000).run();
 const afterUpgrade=await admin.api('soldiers.card',{id});
 assert.ok(afterUpgrade.ok);assert.equal(afterUpgrade.data.legacy_unreviewed,undefined);
 assert.equal(afterUpgrade.data.soldier.full_name,d.full_name);
 const oldWriteKey=hash(['idem1',identity.userId,'soldiers.update','test-update-001'].join('|'));
 await database.prepare('INSERT OR REPLACE INTO cache (k,vers,body,exp) VALUES (?1,?2,?3,?4)').bind(oldWriteKey,'idem',legacyBody,Date.now()+300000).run();
 pass('existing cache namespace cannot replay a pre-upgrade response on administrative read');
 const before=card.data.soldier.updated_at;
 r=await admin.api('soldiers.update',{id,patch:{full_name:'חניך בדיקה מעודכן'},expected_updated_at:before,reason:'תיקון בדוגמה',idem_:'test-update-001'});assert.ok(r.ok,r.message);assert.equal(r.data.legacy_unreviewed,undefined);assert.equal(r.data.full_name,'חניך בדיקה מעודכן');pass('pre-upgrade idempotency cache cannot replay an out-of-scope response');
 const stale=await admin.api('soldiers.update',{id,patch:{full_name:'עריכה ישנה'},expected_updated_at:before,reason:'בדיקה',idem_:'test-update-002'});assert.equal(stale.ok,false);
 const admin2=client();assert.ok((await admin2('POST','/auth/login',{email:'admin@example.test',pin:'4826'})).ok);card=await admin2.api('soldiers.card',{id});assert.equal(card.data.soldier.full_name,'חניך בדיקה מעודכן');assert.equal((await admin2.api('soldiers.list',{courseId:cid,opts:{}})).data.length,61);pass('edit, stale refusal and second session persisted readback');
 async function addScoped(email,role,team){
   const user=client(),reg=await user('POST','/auth/register',{fullName:'משתמש בדיקה',email});assert.ok(reg.ok,reg.message);
   const pending=await admin('GET','/admin/pending'),req=pending.pending.find(x=>x.email===email);assert.ok(req);
   const approved=await admin('POST','/admin/approve',{requestId:req.id,grant:{role,courseIds:[cid],unitIds:[],scope:{type:'team',id:team}}});assert.ok(approved.ok,approved.message);
   assert.ok((await user('POST','/auth/enroll/start',{token:approved.enrollToken})).ok);assert.ok((await user('POST','/auth/enroll/confirm',{token:approved.enrollToken,pin:'5731'})).ok);assert.ok((await user('POST','/auth/login',{email,pin:'5731'})).ok);
   return {user,id:req.id};
 }
 const scoped=await addScoped('scoped@example.test','commander','fixture-team-4');
 const list=await scoped.user.api('soldiers.list',{courseId:cid,opts:{}});assert.ok(list.ok,list.message);assert.equal(list.data.length,15);assert.ok(list.data.every(x=>x.team_id==='fixture-team-4'));pass('registration, approval, enrolment, scoped login and 15 authorized records');
 assert.equal((await scoped.user.api('soldiers.card',{id})).ok,false);
 assert.equal((await scoped.user.api('soldiers.create',{courseId:cid,data:{...d,personal_number:'99009002'}})).ok,false);
 assert.equal((await scoped.user('GET','/admin/users')).code,'FORBIDDEN');
 assert.equal((await scoped.user.api('unreviewed.write',{})).code,'POLICY_BLOCKED');pass('cross-scope, unauthorized mutation and unreviewed methods denied');
 const viewer=await addScoped('viewer@example.test','viewer','fixture-team-3');
 const vw=await viewer.user.api('soldiers.list',{courseId:cid,opts:{}});assert.ok(vw.ok,vw.message);assert.equal(vw.data.length,15);
 assert.equal((await viewer.user.api('soldiers.update',{id:vw.data[0].id,patch:{full_name:'no'},expected_updated_at:'2026-12-20T08:00:00.000Z',reason:'test'})).ok,false);pass('viewer scoped read and server-side write refusal');
 assert.ok((await admin('POST','/admin/set-active',{targetUserId:scoped.id,active:false})).ok);assert.equal((await scoped.user.api('whoAmI')).code,'UNAUTHENTICATED');pass('suspension revokes active session');
 assert.ok((await admin2('POST','/auth/logout',{})).ok);assert.equal((await admin2.api('whoAmI')).code,'UNAUTHENTICATED');pass('logout revokes session');
 const assets=path.join(BASE,'public'),html=fs.readFileSync(path.join(assets,'index.html'),'utf8'),clientJs=fs.readFileSync(path.join(assets,'client.js'),'utf8'),engine=fs.readFileSync(path.join(BASE,'src/engine.generated.js'),'utf8');
 assert.ok(!html.includes('/*DOMAINS*/')&&!html.includes('function BulkEntry(')&&!html.includes('window.appClient=client;'));
 assert.ok(!fs.existsSync(path.join(assets,'engine.js'))&&!fs.existsSync(path.join(BASE,'src/seed.generated.js')));
 assert.ok(!engine.includes('const Navigation =')&&!engine.includes('const Marksmanship =')&&!engine.includes('const Fitness ='));
 const m=/var WRITE = (\/.*?\/i),/.exec(clientJs);assert.ok(m);const re=new RegExp(m[1].slice(1,-2),'i');assert.ok(re.test('soldiers.create')&&re.test('soldiers.update')&&!re.test('soldiers.list'));pass('candidate asset isolation and client write classification');
 database.db.close();console.log('Administrative Worker integration: '+count+'/'+count+' passed (local SQLite shim, no cloud deployment).');
})().catch(e=>{console.error(e);process.exitCode=1});
