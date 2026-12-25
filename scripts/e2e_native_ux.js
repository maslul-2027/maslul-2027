// UX / accessibility / micro-interaction E2E for the native app (PR #10 shell unchanged): contextual home CTA, group-only insights, motion budget + reduced motion,
const ESC=async p=>{await p.keyboard.press('Escape');await p.waitForTimeout(150);const c=p.locator('.dlg-confirm button:has-text("סגירה בלי לשמור")');if(await p.locator('dialog.closing,dialog[open]').count()){if(await c.count())await c.click();await p.waitForFunction(()=>!document.querySelector('dialog'),null,{timeout:4000}).catch(()=>{})}};const CANCEL=async(p,sel)=>{await p.click(sel);await p.waitForTimeout(150);const c=p.locator('.dlg-confirm button:has-text("סגירה בלי לשמור")');if(await p.locator('dialog.closing,dialog[open]').count()){if(await c.count())await c.click();await p.waitForFunction(()=>!document.querySelector('dialog'),null,{timeout:4000}).catch(()=>{})}};
// dialog focus/Escape/restore, AA contrast, 200% zoom, 320/360/390/414 RTL, 44px targets, interaction timings. SYNTHETIC DATA. Timing numbers are MEASURED here, not Meniv's.
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict'); const { chromium } = require('playwright');
const OUT = process.env.E2E_CALLS_OUT, dir = path.resolve(process.argv[2] || 'preview'), SHOTS = process.argv[3];
const M = { '.html': 'text/html;charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff': 'font/woff' };
const srv = http.createServer((q, r) => { const u = q.url.split('?')[0], f = path.join(dir, u === '/' ? 'index.html' : u); if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(''); } r.setHeader('content-type', M[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); });
(async () => {
  await new Promise(r => srv.listen(0, r)); const base = 'http://127.0.0.1:' + srv.address().port, b = await chromium.launch(), errs = [], perf = {}; let n = 0; const ok = m => console.log('ok', ++n, m);
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const open = async (w, opts) => { const c = await b.newContext(Object.assign({ viewport: { width: w || 390, height: 800 } }, opts || {})); const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(base + '/'); await p.waitForFunction(() => document.getElementById('v3Soldiers') && /\d/.test(document.getElementById('v3Soldiers').textContent)); return p; };
  const noOverflow = async (p, m) => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'overflow ' + m);
  // 1. V7 signature title, real group aggregate panel, local Hebrew fonts and actual navigation.
  { const p = await open(390);
    const palette = await p.evaluate(async () => { await document.fonts.load('700 32px "Miriam Libre"','הקורס'); await document.fonts.load('400 16px Alef','תוצאות'); await document.fonts.ready; const hero = document.querySelector('.v3-home-hero'), panel=document.querySelector('.v7-nav-summary'),cta=document.querySelector('.v3-hero-primary');
      return {hero:getComputedStyle(hero).backgroundColor,panel:getComputedStyle(panel).backgroundColor,
        text:getComputedStyle(hero.querySelector('h1')).color,accent:getComputedStyle(hero.querySelector('.v7-heading-accent')).color,primary:getComputedStyle(cta).backgroundColor,body:getComputedStyle(document.body).backgroundColor,font:getComputedStyle(hero.querySelector('h1')).fontFamily,
        fonts:[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family.replace(/["']/g,'')),icons:document.querySelectorAll('.tab .ui-icon').length,metricsFirst:!!(document.querySelector('.v3-stats').compareDocumentPosition(document.querySelector('.v4-soldiers-grid'))&Node.DOCUMENT_POSITION_FOLLOWING)}; });
    assert.equal(palette.body,'rgb(245, 246, 247)');
    assert.equal(palette.hero,'rgb(245, 246, 247)');
    assert.equal(palette.panel,'rgb(25, 43, 49)');
    assert.equal(palette.text,'rgb(23, 34, 41)');
    assert.equal(palette.accent,'rgb(141, 32, 57)');
    assert.equal(palette.primary,'rgb(137, 29, 58)');
    assert.match(palette.font,/Arial/); assert.ok(palette.fonts.includes('Miriam Libre'));assert.ok(palette.fonts.includes('Alef'));assert.equal(palette.icons,4);assert.equal(palette.metricsFirst,true);
    assert.ok(await p.locator('.v4-soldiers-grid .v4-soldier-card').count()>0);
    await p.click('.v3-hero-primary');await p.waitForFunction(()=>location.hash==='#/entry');
    await p.click('.tab[data-go=home]');await p.click('.v3-hero-secondary');
    await p.waitForFunction(()=>location.hash==='#/insight');
    await p.click('.tab[data-go=home]');
    await p.locator('#homeReportLink button').waitFor({ state: 'visible', timeout: 10000 });
    assert.ok(await p.locator('#homeReportLink button').isVisible());
    assert.equal(await p.locator('.v3-section-title h2').first().innerText(),'תקציר תובנות');
    assert.ok(await p.evaluate(()=>!!(document.querySelector('#homeReportLink').compareDocumentPosition(document.querySelector('.v3-findings')) & Node.DOCUMENT_POSITION_FOLLOWING)));
    await p.click('#homeReportLink button');
    await p.waitForFunction(()=>location.hash==='#/insight/course');
    await p.waitForSelector('.ci-title');
    // The actual Insights tab, not an extra report link, must render the existing visual report.
    await p.click('.tab[data-go=more]');
    await p.waitForFunction(()=>location.hash==='#/more');
    await p.locator('#moreDashboard #ciStamp').waitFor({state:'visible',timeout:15000});
    assert.equal(await p.locator('#moreDashboard .in-kpi').count(),4);
    assert.equal(await p.locator('#moreDashboard .ci-full-detail').getAttribute('open'),null);
    assert.ok(await p.locator('#moreDashboard #ciCoverage').isVisible());
    assert.equal(await p.locator('#moreDashboard .in-act').evaluate(e=>getComputedStyle(e).position),'static');
    assert.ok(await p.evaluate(()=>!!(document.querySelector('#ciCoverage').compareDocumentPosition(document.querySelector('#moreDashboard .in-act'))&Node.DOCUMENT_POSITION_FOLLOWING)));
    const eligible=await p.evaluate(()=>window.__insight.course.comparison.some(r=>Number.isInteger(r[1])&&r[1]>=5));
    if(eligible) { const expected = await p.evaluate(()=>window.__insight.course.comparison.filter(r=>Number.isInteger(r[1])&&r[1]>=5).reduce((n,r)=>n+r.slice(2,6).filter(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100||typeof v==='string'&&/^\d+(\.\d+)?%$/.test(v)&&parseFloat(v)<=100).length,0)); assert.equal(await p.locator('#moreDashboard #ciProfiles .ci-metric-track').count(),expected); assert.equal(await p.locator('#moreDashboard #ciProfiles .ci-metric-row[data-available=false] .ci-metric-track').count(),0); }
    await p.locator('#moreDashboard .ci-full-detail summary').click();
    assert.ok(await p.locator('#moreDashboard #ciExecutive').isVisible());
    await p.locator('#moreDashboard .ci-full-detail summary').click();
    const category=p.locator('#moreDashboard #ciDomainSelect');
    await category.selectOption('navigation');assert.equal(await category.inputValue(),'navigation');
    const tables=p.locator('#moreDashboard .in-table[id^="ciT_"]');
    assert.ok(await tables.count()>0,'navigation must contain real detail tables');
    const domains=await tables.evaluateAll(es=>es.map(e=>({id:e.id,visible:!!e.getClientRects().length}))); 
    assert.ok(domains.every(e=>e.id==='ciT_navigation'&&e.visible),JSON.stringify(domains));
    assert.equal(await p.evaluate(()=>location.hash),'#/more');
    await p.selectOption('#moreDashboard #ciDomainSelect','all');
    await p.click('#moreToolsJump');
    assert.ok(await p.locator('#moreTools').isVisible());
    assert.ok(await p.locator('.more-groups .more-item').count()>0);
    await noOverflow(p,'dashboard first');
    // The original tools are available even when a real report read is slow; the late
    // response must not move the tools while they are being used.
    await p.click('.tab[data-go=home]');
    await p.evaluate(()=>{const original=window.appClient.api;window.__qaOriginalApi=original;const gate=new Promise(resolve=>{window.__qaReleaseGroup=resolve;});window.appClient.api=function(method,args,source){if(method==='dash.groups')return gate.then(()=>original.call(this,method,args,source));return original.call(this,method,args,source);};});
    await p.click('.tab[data-go=more]');
    await p.locator('#moreDashboard[aria-busy=true]').waitFor({state:'attached'});
    await p.click('#moreToolsJump');
    await p.locator('#moreTools').waitFor({state:'visible'});
    assert.equal(await p.locator('#moreDashboard').isVisible(),false);
    await p.evaluate(()=>window.__qaReleaseGroup());
    await p.locator('#moreDashboard[aria-busy=false]').waitFor({state:'attached'});
    assert.equal(await p.locator('#moreDashboard').isVisible(),false);
    await p.click('#moreToolsJump');
    assert.ok(await p.locator('#moreDashboard #ciStamp').isVisible());
    await p.evaluate(()=>{window.appClient.api=window.__qaOriginalApi;delete window.__qaOriginalApi;delete window.__qaReleaseGroup;});
    await p.click('.tab[data-go=home]');
    assert.equal(await p.locator('.home-insight-detail').getAttribute('open'),null);
    await p.locator('.home-insight-detail summary').click();
    assert.ok(await p.locator('.v3-findings').isVisible());
    await p.click('.tab[data-go=home]');await p.fill('#v7ActionSearch','מסע');assert.equal(await p.locator('.v7-action-result').filter({hasText:'מסע'}).count(),2);await p.locator('.v7-action-result').filter({hasText:'מסע חדש'}).click();await p.waitForSelector('#x_location');
    await p.click('.tab[data-go=home]');await p.fill('#v7ActionSearch','zzzzzz');assert.equal(await p.locator('.v7-action-result').count(),0);
    await p.locator('#v7ActionSearch').press('Escape');assert.equal(await p.locator('#v7ActionSearch').inputValue(),'');
    ok('Reference light-gray workspace, graphite group panel, wine action, both locally available Hebrew fonts, line icons, earlier metrics, direct action finder and real home actions verified');await p.context().close(); }
  // 2. privacy contract: soldier names only in own explicit cards, never inside group insights.
  { const p = await open(390);
    await p.waitForFunction(()=>document.querySelector('.v3-findings')?.getAttribute('aria-busy')==='false');
    const names = await p.evaluate(async () => (await window.__app.api('soldiers.list', {
      courseId: (await window.__app.api('courses.list', {})).data[0].id, opts: {active:true}
    })).data.map(s => s.full_name));
    const shown = await p.locator('.v4-soldier-card').count();
    assert.ok(shown > 0 && shown <= 4);
    const insightText = await p.locator('.v3-findings').innerText();
    assert.deepEqual(names.filter(n=>insightText.includes(n)),[],'no personal name in group insights');
    const small = [...insightText.matchAll(/N=(\d+)/g)].map(m=>+m[1]);
    assert.ok(small.every(n=>n>=5),'disclosed group <5');
    assert.ok(await p.locator('.v3-finding').count()<=3);
    ok('scoped soldier cards are intentionally visible; aggregates remain group-only');await p.context().close(); }
  // 3. motion budget (computed from the live CSS) + reduced motion switches everything off
  { const p = await open(390); const v = await p.evaluate(() => { const cs = getComputedStyle(document.documentElement), ms = x => parseFloat(cs.getPropertyValue(x)); return { press: ms('--t-press'), dialog: ms('--t-dialog'), view: ms('--t-view'), reveal: ms('--t-reveal') }; });
    assert.ok(v.press >= 120 && v.press <= 180, 'press ' + v.press); assert.ok(v.dialog >= 160 && v.dialog <= 220, 'dialog ' + v.dialog); assert.ok(v.reveal >= 180 && v.reveal <= 280, 'reveal ' + v.reveal); assert.ok(v.view <= 220); const tr = await p.evaluate(() => getComputedStyle(document.querySelector('button.tab, .tab')).transitionDuration); assert.ok(/0\.15s/.test(tr), tr);
    await p.context().close(); const q = await open(390, { reducedMotion: 'reduce' }); const rm = await q.evaluate(() => ({ t: getComputedStyle(document.querySelector('.tab')).transitionDuration, a: getComputedStyle(document.querySelector('#view > *')).animationName, rv: document.querySelectorAll('.rv-init').length })); assert.equal(rm.a, 'none'); assert.ok(/^0s/.test(rm.t), rm.t); assert.equal(rm.rv, 0); ok('motion budget press ' + v.press + 'ms / dialog ' + v.dialog + 'ms / view ' + v.view + 'ms / reveal ' + v.reveal + 'ms (targets); prefers-reduced-motion removes animation, transition and reveal'); await q.context().close(); }
  // 4. scroll reveal never hides content permanently and never moves what is already visible
  { const p = await open(390); await p.click('[data-go=soldiers]'); await p.waitForSelector('#people .card'); const hidden = await p.evaluate(() => [...document.querySelectorAll('.rv-init:not(.rv-in)')].filter(e => e.getBoundingClientRect().top < innerHeight).length); assert.equal(hidden, 0, 'visible content never pre-hidden'); await p.mouse.wheel(0, 1200); await p.waitForTimeout(400); const lastVis = await p.evaluate(() => { const cs = [...document.querySelectorAll('#people .card')].filter(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }); return cs.length && cs.every(e => getComputedStyle(e).opacity === '1'); }); assert.ok(lastVis, 'cards scrolled into view are fully shown'); await p.waitForTimeout(1700); assert.equal(await p.locator('.rv-init:not(.rv-in)').count(), 0, 'fail-safe: nothing stays hidden'); ok('scroll reveal: below-the-fold only, fully visible once seen, fail-safe un-hides everything'); await p.context().close(); }
  // 5. dialogs: opens quickly, focus moves in, Escape closes, focus returns to the opener
  { const p = await open(390); await p.click('[data-go=soldiers]'); await p.waitForSelector('#people .card'); await p.click('text=+ הוספת חניך'); await p.waitForSelector('#fName'); await p.fill('#fName', 'דיאלוג בדיקה'); await p.fill('#fPn', '7770777'); await p.click('button[type=submit]'); await p.waitForSelector('dl.kv'); await p.click('text=ביטול חניך'); await p.waitForSelector('dialog[open]'); const inside = await p.evaluate(() => document.querySelector('dialog').contains(document.activeElement)); assert.ok(inside, 'focus moves into the dialog'); await ESC(p); await p.waitForFunction(() => !document.querySelector('dialog'));
    const back = await p.evaluate(() => (document.activeElement && document.activeElement.textContent || '').trim()); assert.ok(/ביטול חניך/.test(back), 'focus restored to the opener, got: ' + back); const t0 = Date.now(); await p.click('text=ביטול חניך'); await p.waitForSelector('dialog[open] textarea, dialog[open] input, dialog[open] select'); perf.dialogOpenMs = Date.now() - t0; ok('dialog: focus inside, Escape closes, focus restored to opener (open→interactive ' + perf.dialogOpenMs + ' ms incl. Playwright overhead)'); await p.context().close(); }
  // 6. UI submission is shown after an API-backed soldier-card creation.
  { const p=await open(390);
    await p.click('[data-go=soldiers]');await p.waitForSelector('#people .card');
    const pre=await p.evaluate(()=> (JSON.parse(sessionStorage.getItem('maslul_calls')||'{}')['soldiers.create']||{}).ok||0);
    await p.click('text=+ הוספת חניך');await p.waitForSelector('#fName');
    await p.fill('#fName','חניך UX סינתטי');await p.fill('#fPn','8800771');
    await p.click('button[type=submit]');await p.waitForSelector('dl.kv');
    const post=await p.evaluate(()=> (JSON.parse(sessionStorage.getItem('maslul_calls')||'{}')['soldiers.create']||{}).ok||0);
    assert.equal(post,pre+1,'result visible only after server-engine commit');
    assert.equal(await p.locator('.shero h2').innerText(),'חניך UX סינתטי');
    assert.match(await p.locator('.kvcard > dl.kv').innerText(),/8800771/);
    assert.ok(await p.locator('[aria-live], [role=status], [role=alert]').count()>0);
    ok('committed soldier profile write with visible result and live regions');await p.context().close(); }
  // 7. AA contrast on every tab (computed colours vs effective background; large text 3:1)
  { const p = await open(390); const scan = () => p.evaluate(() => { const lum = c => { const a = c.match(/[\d.]+/g).map(Number); const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(a[0]) + .7152 * f(a[1]) + .0722 * f(a[2]); };
    const bg = el => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor, m = c.match(/[\d.]+/g); if (m && (m.length < 4 || +m[3] >= .99) && c !== 'rgba(0, 0, 0, 0)') return c; } return 'rgb(255,255,255)'; };
    const out = []; document.querySelectorAll('#view *, header *, nav *').forEach(el => { if (!el.offsetParent || ![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return; const cs = getComputedStyle(el); if (+cs.opacity < 1) return; const fg = cs.color, b2 = bg(el), L1 = lum(fg), L2 = lum(b2), r = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05), size = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 700, large = size >= 24 || (size >= 18.66 && bold); if (r < (large ? 3 : 4.5)) out.push(el.tagName + '.' + el.className + ' "' + el.textContent.trim().slice(0, 24) + '" ' + r.toFixed(2)); }); return out; });
    const fails = []; for (const g of ['home', 'soldiers', 'entry', 'more']) { await p.click('[data-go=' + g + ']'); await p.waitForTimeout(500); (await scan()).forEach(x => fails.push(g + ': ' + x)); } assert.deepEqual(fails, [], 'AA contrast failures'); ok('AA contrast ≥4.5:1 (≥3:1 large) on home/soldiers/tasks/more'); await p.context().close(); }
  // 8. layout: 4 tabs, RTL, 320/360/390/414 no overflow + 44px targets; 200% zoom (160 css px) no horizontal scroll
  for (const w of [320, 360, 390, 414]) { const p = await open(w); assert.equal(await p.evaluate(() => document.documentElement.dir), 'rtl'); assert.equal(await p.locator('.tab').count(), 4); for (const g of ['home', 'soldiers', 'entry', 'more']) { await p.click('[data-go=' + g + ']'); await p.waitForTimeout(300); await noOverflow(p, g + '@' + w); const small = await p.evaluate(() => [...document.querySelectorAll('button,a,input,select')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 43.5).map(e => (e.textContent || e.id).slice(0, 18))); assert.deepEqual(small, [], 'targets ' + g + '@' + w); } if (SHOTS) { await p.click('[data-go=home]'); await p.waitForTimeout(500); await p.screenshot({ path: path.join(SHOTS, 'ux_home_' + w + '.png') }); } await p.context().close(); }
  ok('RTL + 4 tabs + no overflow + ≥44px targets at 320/360/390/414');
  { const p = await open(160); for (const g of ['home', 'soldiers', 'entry', 'more']) { await p.click('[data-go=' + g + ']'); await p.waitForTimeout(300); const sw = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); assert.ok(sw[0] <= sw[1] + 1, g + ' overflows at 200% zoom: ' + sw.join('>')); } ok('200% zoom (160 css px): no horizontal overflow on all 4 tabs'); await p.context().close(); }
  // 9. interaction timings (measured, informational budgets): tab switch, first paint of list
  { const p = await open(390); const t = await p.evaluate(async () => { const tabs = ['soldiers', 'entry', 'more', 'home'], res = []; for (const g of tabs) { const s = performance.now(); document.querySelector('[data-go=' + g + ']').click(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); res.push(Math.round(performance.now() - s)); } return res; }); perf.tabSwitchMs = t; assert.ok(Math.max.apply(null, t) < 300, 'tab switch to first painted frame under 300ms: ' + t.join(','));
    const nav = await p.evaluate(() => { const e = performance.getEntriesByType('navigation')[0]; return { dcl: Math.round(e.domContentLoadedEventEnd), load: Math.round(e.loadEventEnd) }; }); perf.nav = nav; const lt = await p.evaluate(() => new Promise(r => { let m = 0; try { new PerformanceObserver(l => l.getEntries().forEach(e => { m = Math.max(m, e.duration); })).observe({ type: 'longtask', buffered: true }); } catch (e) { return r(-1); } setTimeout(() => r(Math.round(m)), 300); })); perf.longestTaskMs = lt; ok('measured: tab switch→painted frame ' + t.join('/') + ' ms; DOMContentLoaded ' + nav.dcl + ' ms; longest long-task ' + lt + ' ms'); await p.context().close(); }
  assert.deepEqual(errs, [], 'page errors'); ok('no page errors'); if (process.env.UX_PERF_OUT) fs.writeFileSync(process.env.UX_PERF_OUT, JSON.stringify(perf)); console.log('PERF', JSON.stringify(perf)); await b.close(); srv.close(); console.log('UX E2E PASS ' + n + ' checks'); process.exit(0);
})().catch(e => { console.error('UX E2E FAIL:', e && e.message || e, process.env.STK ? e.stack : ''); process.exit(1); });
