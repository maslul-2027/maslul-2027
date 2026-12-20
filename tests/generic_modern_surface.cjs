'use strict';
// Generic visual check. No application scripts, API, data, passwords or server calls.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium,firefox,webkit}=require('playwright');
const root=path.resolve(__dirname,'..');
const names=['app','ds','v6','v7'];
const css=names.map(n=>fs.readFileSync(path.join(root,'native',n+'.css'),'utf8').trimEnd()).join('\n');
const engine=process.argv[2]||'chromium';
const launchOptions=process.env.GENERIC_CHROMIUM_PATH&&engine==='chromium'?{executablePath:process.env.GENERIC_CHROMIUM_PATH,args:['--no-sandbox']}:{};
const fixture=`<div class="app"><header class="top"><div class="brand">מסלול <b>2027</b></div><span class="pill">נתוני הדגמה</span></header><p class="subtitle">סביבת בדיקה</p><div class="notice">נתונים סינתטיים בלבד</div>
<main id="view" class="screen"><h1 class="page">כרטיס משתמש לעריכה</h1>
<div class="card"><h3>פרטי המשתתף</h3><div class="field"><label for="dt">תאריך</label><input id="dt" type="date" value="2026-12-20"></div><div class="field"><label for="nm">שם לדוגמה</label><input id="nm" value="משתתף דמיוני"></div><button class="primary" type="button" id="save">שמירה</button></div>
<section class="v3-actions"><button type="button" class="v3-action"><span class="v3-action-copy"><b>פעולה לדוגמה</b><small>כיתוב תיאורי ארוך בהתאמה למסך</small></span></button><button type="button" class="v3-action"><span class="v3-action-copy"><b>פעולה נוספת</b></span></button></section>
<div class="in-kpis"><div class="in-kpi"><b>42</b><span>נוכחות במפגש</span></div><div class="in-kpi"><b>75%</b><span>תיעוד</span></div></div>
</main></div><nav class="nav"><div class="nav-inner">${['בית','משתתפים','הזנה','תובנות'].map((t,i)=>'<button class="tab"'+(i===0?' aria-current="page"':'')+'>'+t+'</button>').join('')}</div></nav>`;
(async()=>{
 const browser=await ({chromium,firefox,webkit}[engine]).launch(launchOptions);let pass=0;
 try{
  for(const width of [320,360,390,414,768,1440]){
   const page=await browser.newPage({viewport:{width,height:844},locale:'he-IL'});
   await page.route('**/*',r=>r.abort());
   await page.setContent('<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body>'+fixture+'</body></html>');
   let result=await page.evaluate(()=>{
    const el=s=>document.querySelector(s),rx=s=>parseFloat(getComputedStyle(el(s)).borderTopLeftRadius),rect=e=>{let r=e.getBoundingClientRect();return {tag:e.tagName,id:e.id||'',classes:e.className||'',x:r.x,right:r.right,width:r.width,height:r.height};};
    return {body:getComputedStyle(document.body).backgroundColor,card:rx('.card'),action:rx('.v3-action'),input:rx('#dt'),size:parseFloat(getComputedStyle(el('#nm')).fontSize),warning:el('.notice').innerText,
      viewport:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,controls:[...document.querySelectorAll('button,input')].map(rect),cards:[...document.querySelectorAll('.card,.v3-action,.in-kpi')].map(rect)};
   });
   assert.equal(result.body,'rgb(245, 246, 247)','shared surface background');
   assert.equal(result.card,17);assert.equal(result.action,14);assert.equal(result.input,11);assert.ok(result.size>=16);assert.ok(result.warning.includes('סינתטיים'));
   assert.equal(result.scroll,result.viewport,'document width '+width);
   for(const r of [...result.controls,...result.cards])assert.ok(r.x>=-1&&r.right<=width+1,'horizontal containment '+width+' '+JSON.stringify(r));
   for(const r of result.controls)assert.ok(r.height>=44&&r.width>=44,'touch target '+width+' '+JSON.stringify(r));
   await page.locator('#nm').fill('שם חדש');assert.equal(await page.locator('#nm').inputValue(),'שם חדש');
   await page.locator('#dt').fill('2026-12-21');assert.equal(await page.locator('#dt').inputValue(),'2026-12-21');
   assert.ok(await page.locator('#save').isEnabled());await page.close();pass++;
  }
  console.log('PASS '+engine+' modern generic surface '+pass+'/6');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
