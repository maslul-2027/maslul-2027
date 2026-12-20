import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { administrativeEndpointAllowed as endpoint, administrativeMethodAllowed as method, administrativeArgumentsAllowed as args } from '../cloudflare/free-shared-test/src/administrative_scope.mjs';
import { administrativeSeed } from '../cloudflare/free-shared-test/src/administrative_seed.mjs';
let passes=0;
function test(name,fn){fn();passes++;console.log('PASS '+name);}
const fixture=administrativeSeed();
test('60 distinct fictional records, four balanced groups, administrative tables only',()=>{
  assert.deepEqual(fixture.tables,['Courses','Departments','Teams','Soldiers']);
  const people=fixture.rows.filter(r=>r.t==='Soldiers').map(r=>r.j);
  assert.equal(people.length,60);assert.equal(new Set(people.map(r=>r.id)).size,60);
  assert.equal(new Set(people.map(r=>r.full_name)).size,60);assert.equal(new Set(people.map(r=>r.personal_number)).size,60);
  for(const team of fixture.rows.filter(r=>r.t==='Teams')) assert.equal(people.filter(p=>p.team_id===team.j.id).length,15);
  assert.ok(people.every(p=>p.pakal==='' && p.sociometric_third==='' && p.commander_note===''));
});
test('new seed path allowed, previous mixed-data seed denied',()=>{
  assert.equal(endpoint('POST','/admin/seed-administrative-synthetic'),true);
  assert.equal(endpoint('POST','/admin/seed-synthetic'),false);
});
test('only reviewed roster requests and fields allowed',()=>{
  assert.equal(method('soldiers.list'),true);
  assert.equal(args('soldiers.list',{courseId:'fixture-admin-course',opts:{q:'אור',active:true}}),true);
  assert.equal(args('soldiers.card',{id:'fixture-person-1'}),true);
  assert.equal(args('soldiers.create',{courseId:'fixture-admin-course',data:{full_name:'שם לדוגמה',personal_number:'99111111',gender:'F',department_id:'fixture-dep-1',team_id:'fixture-team-1'},idem_:'fixture'}),true);
  assert.equal(args('soldiers.update',{id:'fixture-person-1',patch:{full_name:'שם בדיקה'},expected_updated_at:'fixture',reason:'בדיקה'}),true);
  assert.equal(args('soldiers.list',{courseId:'fixture-admin-course',opts:{unknown:'x'}}),false);
  assert.equal(args('soldiers.create',{courseId:'fixture-admin-course',data:{unexpected:'x'}}),false);
  assert.equal(args('soldiers.update',{id:'fixture-person-1',patch:{unexpected:'x'},expected_updated_at:'fixture',reason:'בדיקה'}),false);
  assert.equal(args('soldiers.card',{id:'fixture-person-1',extra:true}),false);
  assert.equal(method('unreviewed.write'),false);
});
const tables=Object.fromEntries(fixture.tables.map(t=>[t,fixture.rows.filter(r=>r.t===t).map(r=>structuredClone(r.j))]));
const audit=[], admin={role:'admin',email:'fixture@example.test',scopes:['fixture-admin-course']};
const empty={role:'commander',email:'fixture-view@example.test',scopes:[]}, restricted={role:'commander',email:'fixture-member@example.test',scopes:['fixture-admin-course']};
let seq=100, clock=Date.parse('2026-12-20T08:01:00Z');
class AppError extends Error {constructor(code,message){super(message);this.code=code;}}
const inScope=(ctx,c)=>ctx.role==='admin'||ctx.scopes.includes(c);
const box={
  Db:{all:t=>tables[t]||[],where:(t,fn)=>(tables[t]||[]).filter(fn),get:(t,id)=>(tables[t]||[]).find(x=>x.id===id),
  insert:(t,row)=>tables[t].push({...row}),update:(t,id,p)=>Object.assign(tables[t].find(x=>x.id===id),p)},
  Util:{str:v=>v==null?'':String(v).trim(),isBlank:v=>v==null||String(v).trim()==='',isTrue:v=>v===true||v==='true',
  pick:(v,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(v,k)).map(k=>[k,v[k]])),uuid:()=> 'fixture-new-'+(++seq),
  cellToIsoDate:v=>v||'', isoDate:v=>String(v), nowIso:()=>new Date(++clock).toISOString(),todayIso:()=> '2026-12-20'},
  Policy:{inScope,require:(ctx)=>{if(ctx.role!=='admin'&&!ctx.scopes.length)throw new AppError('FORBIDDEN','scope');}},
  Records:{guardCourse_:(ctx,action,c)=>{if(!inScope(ctx,c)||(/create|edit/.test(action)&&ctx.role!=='admin'))throw new AppError('FORBIDDEN','scope');}},
  Locks:{run:fn=>fn()},Audit:{log:(ctx,row)=>audit.push(row)},Assignments:{activeFor_:()=>[{team_id:'fixture-team-1'}],covers_:(list,s)=>list.some(x=>x.team_id===s.team_id)},
  Qualifications:{sync_:()=>{throw Error('Excluded mixed-data operation must not be called');}},
  AppError,ROLES:{ADMIN:'admin',COMMANDER:'commander'},RECORD_STATUS:{ACTIVE:'active',CANCELLED:'cancelled'},COURSE_STATUS:{ACTIVE:'active',ARCHIVED:'archived'},GENDERS:['M','F'],
};
vm.createContext(box);const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
vm.runInContext(read('src/Courses.gs')+'\n'+read('src/Soldiers.gs')+'\nthis.registry=Soldiers; this.courses=Courses;',box);
const s=box.registry,c=box.courses,id='fixture-admin-course';
test('original course metadata routes return only neutral synthetic data',()=>{
  assert.equal(c.list(admin).length,1);assert.equal(c.org(admin,id).teams.length,4);
  assert.throws(()=>c.org(empty,id),e=>e.code==='FORBIDDEN');
});
test('original registry reads 60; scoped reader sees only assigned 15',()=>{
  assert.equal(s.list(admin,id,{}).length,60);assert.equal(s.list(restricted,id,{}).length,15);
  assert.throws(()=>s.list(empty,id,{}),e=>e.code==='FORBIDDEN');
});
test('personal card contains only reviewed administrative blocks and scope denies other group',()=>{
  const card=s.card(restricted,'fixture-person-1');
  assert.deepEqual(Object.keys(card).sort(),['course','department_name','soldier','team_name'].sort());
  assert.ok(!Object.hasOwn(card.soldier,'pakal')&&!Object.hasOwn(card.soldier,'commander_note'));
  assert.throws(()=>s.card(restricted,'fixture-person-16'),e=>e.code==='NOT_FOUND');
});
const data={full_name:'חניך בדיקה חדש',personal_number:'99111111',gender:'F',enlistment_date:'',department_id:'fixture-dep-1',team_id:'fixture-team-1'};
let newRecord;
test('admin creates a fictional record in the original storage model, then reads it back',()=>{
  newRecord=s.create(admin,id,data);
  assert.equal(s.list(admin,id,{}).length,61);
  assert.equal(s.card(admin,newRecord.id).soldier.full_name,data.full_name);
  assert.equal(audit.length,1);
});
test('duplicate identifier and disallowed fields do not write; scoped reader cannot create',()=>{
  assert.throws(()=>s.create(admin,id,data),e=>e.code==='DUPLICATE');
  assert.throws(()=>s.create(admin,id,{...data,personal_number:'99111112',unexpected:'x'}),e=>e.code==='VALIDATION');
  assert.throws(()=>s.create(restricted,id,{...data,personal_number:'99111113'}),e=>e.code==='FORBIDDEN');
  assert.equal(s.list(admin,id,{}).length,61);
});
test('administrative edit persists; stale edit is refused and previous value remains',()=>{
  const updated=s.update(admin,newRecord.id,{full_name:'חניך בדיקה מעודכן'},newRecord.updated_at,'בדיקה סינתטית');
  assert.equal(s.card(admin,newRecord.id).soldier.full_name,'חניך בדיקה מעודכן');
  assert.throws(()=>s.update(admin,newRecord.id,{full_name:'שינוי כפול'},newRecord.updated_at,'בדיקה'),e=>e.code==='CONFLICT');
  assert.equal(s.card(admin,newRecord.id).soldier.updated_at,updated.updated_at);
  assert.equal(audit.length,2);
});
test('dispatch uses the safe card method; frontend uses the administrative paths',()=>{
  assert.ok(read('src/Code.gs').includes("'soldiers.card': function (ctx, a) { return Soldiers.card(ctx, a.id); }"));
  const app=read('native/app.js'),router=app.slice(app.indexOf('  function AdministrativeHome()'),app.indexOf('  /* Read warm-up'));
  assert.ok(router.includes("r==='soldiers'")&&router.includes("r==='soldier-new'")&&router.includes("r==='entry'")&&router.includes("return AdministrativeHome()"));
  assert.ok(!router.includes('InsightHub('));
});
console.log('Administrative registry: '+passes+'/'+passes+' scenarios passed against original source with a simulated store and policy. No connected backend or live browser acceptance.');
