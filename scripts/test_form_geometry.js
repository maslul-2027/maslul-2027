/* Isolated responsive form geometry: no application records or backend. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const pw = require('playwright');
const engine = process.argv[2] || 'webkit';
const css = ['app.css','ds.css','v6.css','v7.css'].map(f => fs.readFileSync(path.join(__dirname,'../native',f),'utf8')).join('\n');
const markup = '<!doctype html><html dir="rtl" lang="he"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>'+css+'</style><body><div class="app"><header class="top"><div class="brand">טופס</div><span class="pill">TEST</span></header><main id="view"><h1 class="page">הזנה בודדת</h1><div class="field" id="single"><label>תאריך</label><input type="date" value="2026-12-19"></div><h1 class="page">הזנה קבוצתית</h1><div class="card be-card"><div class="be-shared"><div class="field" id="group"><label>תאריך</label><input type="date" value="2026-12-19"></div></div></div><div style="height:900px"></div></main></div></body></html>';
(async () => {
 const browser = await pw[engine].launch();
 try {
  for (const width of [160,320,360,390,402,414,430,768,1180]) {
   const page = await browser.newPage({viewport:{width,height:844},...(engine==='firefox'?{}:{isMobile:width<768,hasTouch:width<768})});
   await page.setContent(markup);
   const r = await page.evaluate(() => {
    const d = document.documentElement;
    const fields = [...document.querySelectorAll('.field')].map(f => {
     const a=f.getBoundingClientRect(), b=f.querySelector('input').getBoundingClientRect();
     return {id:f.id,outer:[a.left,a.right],input:[b.left,b.right],width:b.width};
    });
    return {width:d.clientWidth,scrollWidth:d.scrollWidth,fields};
   });
   for (const f of r.fields) {
    assert(f.input[0]>=f.outer[0]-1 && f.input[1]<=f.outer[1]+1 && f.width>0,JSON.stringify({engine,width,f}));
    assert(f.input[0]>=-1 && f.input[1]<=width+1,JSON.stringify({engine,width,f}));
   }
   assert(r.scrollWidth<=r.width+1,JSON.stringify({engine,width,r}));
   await page.locator('#single input').fill('2026-12-20');
   assert.equal(await page.locator('#single input').inputValue(),'2026-12-20');
   if (width<768) {
    // Simulate the safe-area inset; a desktop runner cannot reproduce a physical iOS status bar.
    await page.evaluate(() => document.documentElement.style.setProperty('--ui-safe-top','59px'));
    const m = await page.evaluate(() => ({head:document.querySelector('.top').getBoundingClientRect().top,cover:getComputedStyle(document.body,'::before').height,position:getComputedStyle(document.body,'::before').position}));
    assert(m.head>=59 && m.cover==='59px' && m.position==='fixed',JSON.stringify({engine,width,m}));
    await page.evaluate(() => { scrollTo(0,300); });
    const mask = await page.evaluate(() => ({height:getComputedStyle(document.body,'::before').height,position:getComputedStyle(document.body,'::before').position,top:getComputedStyle(document.body,'::before').top}));
    assert(mask.height==='59px' && mask.position==='fixed' && mask.top==='0px',JSON.stringify({engine,width,mask}));
   }
   console.log('PASS',engine,width);
   await page.close();
  }
 } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exit(1);});
