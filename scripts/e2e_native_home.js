// MASLUL V3: home is a scoped professional decision cockpit, not a task manager.
// Synthetic data only; uses real browser clicks and the existing engine / permissions.
'use strict';
const OUT=process.env.E2E_CALLS_OUT, http=require('http'), fs=require('fs'), path=require('path'), assert=require('assert/strict');
const {chromium}=require('playwright');
const dir=path.resolve(process.argv[2]||'preview'), shots=process.argv[3]?path.resolve(process.argv[3]):null;
const TYPES={'.html':'text/html;charset=utf-8','.js':'text/javascript','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
const srv=http.createServer((req,res)=>{
  const loc=req.url.split('?')[0], file=path.join(dir,loc==='/'?'index.html':loc);
  if(!fs.existsSync(file)){res.statusCode=404;res.end('');return;}
  res.setHeader('content-type',TYPES[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));
});
(async()=>{
  if(shots)fs.mkdirSync(shots,{recursive:true});
  await new Promise(r=>srv.listen(0,r));const base='http://127.0.0.1:'+srv.address().port,browser=await chromium.launch();
  let passed=0;const errors=[];
  async function create(width,role,reducedMotion){
    const context=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:2,reducedMotion:reducedMotion||'no-preference'});
    const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
    if(role)await page.addInitScript(r=>localStorage.setItem('maslul_native_role',r),role);
    return {page,context};
  }
  async function ready(page,valid){
    await page.goto(base+'/');
    await page.waitForSelector('.v3-home-hero');
    await page.waitForFunction(()=>document.querySelector('.v3-findings')?.getAttribute('aria-busy')==='false');
    if(valid!==false)await page.waitForFunction(()=>document.getElementById('v3Soldiers')?.textContent!=='—');
  }
  function ok(label){passed++;console.log('PASS',label);}
  let o=await create(390);
  const external=[];o.page.on('request',r=>{if(!r.url().startsWith(base)&&!r.url().startsWith('data:'))external.push(r.url());});
  await ready(o.page);
  assert.match(await o.page.textContent('.v7-greeting'),/בוקר טוב|צהריים טובים|ערב טוב|לילה טוב/);
  assert.equal(await o.page.textContent('#v3Soldiers'),'60');
  assert.match(await o.page.textContent('.v3-home-hero h1'),/הקורס.*במבט אחד/);
  assert.ok(await o.page.locator('#v7ActionSearch').count());
  assert.ok(await o.page.locator('.v3-finding').count()>0);
  assert.ok(await o.page.locator('.v3-finding').count()<=3);
  assert.equal(await o.page.locator('.home-insight-detail').getAttribute('open'),null);
  await o.page.locator('.home-insight-detail summary').click();
  const readback=await o.page.locator('.v3-finding').first().innerText();
  assert.match(readback,/מבוסס על \d+ תצפיות/);
  await o.page.locator('.home-insight-detail summary').click();
  assert.ok(!/לא AI גנרטיבי/.test(await o.page.textContent('.v3-home-hero')));
  assert.equal(await o.page.locator('.v3-home #fuLink').count(),0);
  assert.equal(await o.page.evaluate(()=>window.__app.insightProvider.enabled),false);
  assert.deepEqual(external,[]);ok('authenticated-role greeting, live KPI, sourced top findings, no fake AI or external traffic');
  const people=await o.page.evaluate(async()=>{let a=await window.__app.api('soldiers.list',{courseId:window.__app.state.course.id,opts:{}});return a.data.map(x=>x.full_name);});
  const insightText=await o.page.textContent('.v3-findings');
  for(const n of people)assert.ok(!insightText.includes(n),'unscoped name in aggregate: '+n);
  ok('home aggregate insights do not expose individual names');
  await o.page.locator('.v3-actions .v3-action-main').click();
  await o.page.waitForFunction(()=>location.hash==='#/entry');
  await o.page.waitForSelector('#ehTypeGroup');
  assert.equal(await o.page.locator('.eh-tile:visible').count(),0);
  await o.page.click('#ehTypeGroup'); const groupCount=await o.page.locator('.eh-g:visible').count();
  await o.page.click('#ehTypePersonal'); assert.ok(groupCount+await o.page.locator('.eh-p:visible').count()>=8);
  const retired=await o.page.locator('[data-entry=rdy-g],[data-entry=rdy-p],[data-entry=evt-p]').count();
  assert.equal(retired,0);
  await o.page.locator('.tab[data-go=more]').click();
  await o.page.waitForFunction(()=>location.hash==='#/more');
  await o.page.waitForSelector('button.card:has-text("טופס קליטת לוחם")');
  assert.ok(await o.page.locator('button.card:has-text("טופס קליטת לוחם")').count()>0);
  assert.ok(await o.page.locator('button.card:has-text("מרכז תובנות ודוחות")').count()>0);
  assert.equal(await o.page.locator('button.card:has-text("ניהול וישיבות")').count(),0);
  ok('entry is scores-first, soldier intake remains, meetings and medical shortcuts absent');
  if(shots){await o.page.goto(base+'/');await ready(o.page);await o.page.screenshot({path:path.join(shots,'v3-home-390.png'),fullPage:true});}
  if(OUT)fs.writeFileSync(OUT,JSON.stringify(await o.page.evaluate(()=>window.appClient.calls)));
  await o.context.close();
  // Commander sees only their assigned synthetic roster, not all 60.
  o=await create(390,'commander');await ready(o.page);
  assert.equal(await o.page.textContent('#v3Soldiers'),'15');
  assert.match(await o.page.textContent('.v3-hero-desc'),/באחריותך/);
  const claims=await o.page.locator('.v3-finding').allTextContents();
  claims.forEach(txt=>assert.ok(!/N=[1-4]\b/.test(txt)));
  ok('commander-specific welcome and scoped data');
  await o.context.close();
  // Verify error states instead of silently inventing a number.
  o=await create(390);await ready(o.page);
  await o.page.evaluate(()=>{const native=window.appClient.api;window.appClient.api=function(method,args,src){if(method==='analytics.insights')return Promise.resolve({ok:false,code:'NOT_CONNECTED',message:'בדיקת תקלה'});return native.call(this,method,args,src);};location.hash='#/more';});
  await o.page.waitForFunction(()=>location.hash==='#/more');
  await o.page.evaluate(()=>location.hash='#/home');
  await o.page.waitForFunction(()=>document.querySelector('.v3-findings')?.getAttribute('aria-busy')==='false' && /לא הצלחתי לטעון/.test(document.querySelector('.v3-findings').textContent));
  assert.match(await o.page.textContent('.v3-findings'),/לא הצלחתי לטעון/);
  assert.equal(await o.page.textContent('#v3Findings'),'—');
  ok('unavailable insights are disclosed and not filled with invented scores');
  await o.context.close();
  // Mobile accessibility, no horizontal scroll, touch controls and no page errors.
  for(const width of [320,360,390,414]){
    o=await create(width);await ready(o.page);
    assert.equal(await o.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'horizontal overflow '+width);
    const small=await o.page.evaluate(()=>[...document.querySelectorAll('.v3-home button')]
      .filter(x=>x.offsetParent&&x.getBoundingClientRect().height<44).map(x=>x.textContent.trim().slice(0,25)));
    assert.deepEqual(small,[],'short touch target '+width+': '+JSON.stringify(small));
    if(shots)await o.page.screenshot({path:path.join(shots,'v3-home-'+width+'.png')});
    await o.context.close();ok('mobile width '+width+' — no overflow / controls >=44px');
  }
  o=await create(390,null,'reduce');await ready(o.page);
  const reduced=await o.page.evaluate(()=>getComputedStyle(document.querySelector('.v3-action')).transitionDuration);
  assert.ok(reduced.split(',').every(x=>parseFloat(x)===0),'transition must reduce: '+reduced);
  await o.context.close();ok('reduced motion honored');
  assert.deepEqual(errors,[],'browser errors '+errors.join('; '));
  console.log('HOME E2E pass='+passed+' fail=0');
  await browser.close();srv.close();
})().catch(e=>{console.error('V3 HOME E2E FAIL:',e.stack||e);try{srv.close()}catch(_){}process.exit(1);});
