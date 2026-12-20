'use strict';
// Local browser -> real candidate Worker -> SQLite D1 shim. Isolated localhost only.
// No cloud account, current deployment, real credentials, or real records.
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {pathToFileURL}=require('node:url'),{D1}=require('./lib/d1_shim.js'),{chromium}=require('playwright');
const ROOT=path.join(__dirname,'..'), BASE=path.join(ROOT,'cloudflare/free-shared-test'), publicDir=path.join(BASE,'public');
let passed=0;function pass(name){passed++;console.log('PASS '+name);}
async function main(){
 const W=(await import(pathToFileURL(path.join(BASE,'src/worker.js')).href)).default;
 const db=new D1(), boot=crypto.randomBytes(32).toString('hex'),env={DB:db,APP_SECRET:crypto.randomBytes(32).toString('hex'),BOOTSTRAP_TOKEN:boot,ALLOW_LOCAL_HTTP:'1',ASSETS:{fetch:async req=>{
   const u=new URL(req.url),rel=u.pathname==='/'?'index.html':u.pathname.slice(1),f=path.resolve(publicDir,rel);
   if(!f.startsWith(publicDir+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return new Response('Not Found',{status:404});
   const type=({'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.woff':'font/woff','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'})[path.extname(f)]||'application/octet-stream';return new Response(fs.readFileSync(f),{headers:{'content-type':type}});
 }}};
 const srv=http.createServer(async(req,res)=>{try{let chunks=[];for await(const x of req)chunks.push(x);const request=new Request('http://127.0.0.1:'+srv.address().port+req.url,{method:req.method,headers:req.headers,body: ['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks)});const r=await W.fetch(request,env);res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));}catch(e){console.error(e);res.writeHead(500);res.end();}});
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+srv.address().port+'/';
 let browser;try{
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
  const adminCtx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'}),admin=await adminCtx.newPage(),errors=[];
  admin.on('pageerror',e=>errors.push(e.message));
  const wait=(p,sel)=>p.locator(sel).waitFor({state:'visible',timeout:8000});
  const click=async(p,sel)=>p.locator(sel).click({timeout:8000});
  async function login(p,email,pin){await wait(p,'#auEmail');await p.locator('#auEmail').fill(email);await p.locator('#auCode').fill(pin);await click(p,'#auGo');}
  async function enroll(p,pin){await wait(p,'#enPin');await p.locator('#enPin').fill(pin);await p.locator('#enPin2').fill(pin);await click(p,'#enGo');await click(p,'#enLogin');}
  async function noOverflow(p,label){for(const width of [320,390,768,1440]){await p.setViewportSize({width,height:844});await p.waitForTimeout(80);let m=await p.evaluate(()=>({w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,controls:[...document.querySelectorAll('input,select,textarea,button')].filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility==='visible').map(n=>({id:n.id,tag:n.tagName,l:n.getBoundingClientRect().left,r:n.getBoundingClientRect().right,w:n.getBoundingClientRect().width})).filter(r=>r.w>0&&(r.l< -1||r.r>innerWidth+1))}));assert.ok(m.scroll<=m.w+1,label+' width '+width+' '+JSON.stringify(m));assert.equal(m.controls.length,0,label+' controls '+width+' '+JSON.stringify(m.controls));}await p.setViewportSize({width:390,height:844});pass(label+' layout at 320/390/768/1440');}
  await admin.goto(origin);await wait(admin,'#auEmail');assert.equal(await admin.locator('.app').isVisible(),false);await noOverflow(admin,'login');
  // Create an ephemeral synthetic admin only inside this process.
  await click(admin,'#auTab_setup');await admin.locator('#auName').fill('מנהל בדיקה');await admin.locator('#auEmail').fill('admin@example.test');await admin.locator('#auBoot').fill(boot);await click(admin,'#auGo');await enroll(admin,'4826');
  await login(admin,'admin@example.test','4826');await wait(admin,'#seedBtn');pass('initial setup, enrollment, PIN sign-in');
  await click(admin,'#seedBtn');try { await admin.getByRole('button',{name:/כרטיסי חניכים/}).waitFor({timeout:8000}); } catch(e){ console.error('After seed:',await admin.locator('#view').innerText(), 'browser errors:',errors);throw e; }await click(admin,'.tab[data-go=soldiers]');await admin.waitForFunction(()=>document.querySelector('#count')?.textContent==='60 חניכים');await noOverflow(admin,'roster');pass('real seed request and 60 server-backed cards');
  await admin.getByRole('button',{name:'+ הוספת חניך'}).click();await wait(admin,'#fName');await noOverflow(admin,'intake form');
  await admin.locator('#fName').fill('חניך בדיקה חדש');await admin.locator('#fPn').fill('99009001');await admin.locator('#fJoined').fill('2026-12-20');await admin.getByRole('button',{name:'שמירה',exact:true}).click();await admin.getByRole('heading',{name:'חניך בדיקה חדש'}).waitFor();pass('create record through actual form');
  await admin.reload();await admin.getByRole('heading',{name:'חניך בדיקה חדש'}).waitFor();await noOverflow(admin,'card');pass('card readback after reload');
  await admin.getByRole('button',{name:'עריכת פרטים'}).click();await admin.locator('#fName').fill('חניך בדיקה מעודכן');await admin.locator('#fReason').fill('תיקון שם בדוגמה');await admin.getByRole('button',{name:'שמירה',exact:true}).click();await admin.getByRole('heading',{name:'חניך בדיקה מעודכן'}).waitFor();await admin.reload();await admin.getByRole('heading',{name:'חניך בדיקה מעודכן'}).waitFor();pass('edit and persisted readback');
  const newId=await admin.evaluate(()=>location.hash.split('/')[2]);
  const request=async(p,method,args)=>p.evaluate(async({method,args})=>window.__app.api(method,args),{method,args});
  let bad=await request(admin,'soldiers.create',{courseId:'fixture-admin-course',data:{full_name:'כפילות',personal_number:'99009001',gender:'M',department_id:'fixture-dep-1',team_id:'fixture-team-1',enlistment_date:''}});assert.equal(bad.ok,false);pass('server refuses duplicate identifier');
  const anon=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'}),user=await anon.newPage();user.on('pageerror',e=>errors.push(e.message));await user.goto(origin);await click(user,'#auTab_register');await user.locator('#auName').fill('משתמש בדיקה');await user.locator('#auEmail').fill('scoped@example.test');await click(user,'#auGo');await user.locator('#auMsg').filter({hasText:'הבקשה נשלחה'}).waitFor();pass('separate browser sends access request');
  await click(admin,'.tab[data-go=more]');await admin.getByRole('button',{name:/משתמשים ואישורי גישה/}).click();await admin.getByRole('button',{name:/משתמש בדיקה/}).click();await wait(admin,'#acRole');await admin.locator('#acRole').selectOption('commander');await admin.locator('#acScope').selectOption('team');await admin.locator('#acUnit option').first().waitFor({state:'attached'});await admin.locator('#acUnit').selectOption('fixture-team-4');await admin.getByRole('button',{name:'אישור',exact:true}).click();await wait(admin,'#enrLink');const link=await admin.locator('#enrLink').inputValue();assert.ok(link.startsWith(origin+'#enroll='));pass('administrator approves a single scoped account');
  await user.goto(link);await enroll(user,'5731');await login(user,'scoped@example.test','5731');await user.getByRole('button',{name:/כרטיסי חניכים/}).waitFor();await click(user,'.tab[data-go=soldiers]');await user.waitForFunction(()=>document.querySelector('#count')?.textContent==='15 חניכים');assert.equal(await user.getByRole('button',{name:'+ הוספת חניך'}).count(),0);pass('second session sees only 15 assigned fictional cards');
  const denied=await request(user,'soldiers.card',{id:newId});assert.equal(denied.ok,false);const noWrite=await request(user,'soldiers.create',{courseId:'fixture-admin-course',data:{full_name:'לא מורשה',personal_number:'99009002',gender:'M',department_id:'fixture-dep-2',team_id:'fixture-team-4',enlistment_date:''}});assert.equal(noWrite.ok,false);pass('server denies cross-group card and unauthorized write');
  const external=await request(user,'unreviewed.write',{});assert.equal(external.ok,false);assert.equal(external.code,'POLICY_BLOCKED');pass('unreviewed endpoint method remains blocked');
  await click(user,'.tab[data-go=more]');await user.getByRole('button',{name:'התנתקות'}).click();await wait(user,'#auEmail');assert.equal(await user.locator('.app').isVisible(),false);pass('logout returns to login');
  assert.deepEqual(errors,[]);pass('no uncaught browser exceptions');
 }finally{if(browser)await browser.close();await new Promise(r=>srv.close(r));db.db.close();}
 console.log('Administrative local browser scenarios: '+passed+' passed. Real Worker code and SQLite shim; NOT Cloudflare/workerd or physical-device acceptance.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
