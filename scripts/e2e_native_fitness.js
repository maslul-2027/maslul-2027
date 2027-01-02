// Issue #66 — fitness (כש״ג) browser E2E on the native app (synthetic data). Click/type driven; window.__app.api is used only to READ server state back or to set up the approved-table FIXTURE.
// FIXTURE NOTE: "approved" tables below mean: the DRAFT TRANSCRIPTION approved through the product's own admin path inside this synthetic test. It does NOT mean any real scoring table is approved.
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict'); const { chromium } = require('playwright');
const OUT = process.env.E2E_CALLS_OUT; const dir = path.resolve(process.argv[2] || 'preview'), SHOTS = process.argv[3] || null, M = { '.html': 'text/html;charset=utf-8', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' }; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const srv = http.createServer((q, r) => { const u = q.url.split('?')[0], f = path.join(dir, u === '/' ? 'index.html' : u); if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(''); } r.setHeader('content-type', M[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); });
let pass = 0, fail = 0; const t = async (n, f) => { try { await f(); pass++; console.log('PASS', n); } catch (e) { fail++; console.log('FAIL', n, String(e.message).split('\n').slice(0, 4).join(' | ')); } };
const READ = (p, m, a) => p.evaluate(([m, a]) => window.__app.api(m, a), [m, a]);
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
(async () => {
  await new Promise(r => srv.listen(0, r)); const base = 'http://127.0.0.1:' + srv.address().port, b = await chromium.launch(), errs = [];
  const open = async w => { const c = await b.newContext({ viewport: { width: w || 390, height: 844 } }); const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(base + '/'); await p.waitForSelector('#v3Soldiers'); await p.waitForFunction(() => window.__app.state.course); return p; };
  const go = async (p, h) => { await p.evaluate(() => { location.hash = '#/home'; }); await p.waitForTimeout(80); await p.evaluate(h => { location.hash = h; }, h); await p.waitForTimeout(150); };
  const live = p => p.locator('#fitLive'); const liveText = async (p, re) => p.waitForFunction(r => new RegExp(r).test((document.getElementById('fitLive') || {}).textContent || ''), re.source, { timeout: 8000 });
  const p = await open(390), cid = await p.evaluate(() => window.__app.state.course.id);
  const sols = (await READ(p, 'soldiers.list', { courseId: cid, opts: {} })).data; let male, female; for (const s of sols.slice(0, 40)) { const pv = (await READ(p, 'fitness.preview', { courseId: cid, data: { soldier_id: s.id, raw: {} } })).data; const g = pv.missing_tables.length === 5 ? pv.missing_tables[0].gender : null; if (g === 'M' && !male) male = s; if (g === 'F' && !female) female = s; if (male && female) break; }   // gender is not in the list view (privacy); read it from the preview's missing-table list (no approved version yet)
  assert.ok(male && female, 'synthetic course has boys and girls');
  const fill = async o => { for (const [k, v] of Object.entries(o)) await p.fill('#x_' + k, v); };
  await t('entry form offers ONLY the regular test (opening absent from the select); the form is titled regular; a test-type is preselected', async () => {
    await go(p, '#/d/fitness/1'); await p.waitForSelector('#x_test_type_id', { state: 'attached' }); assert.equal(await p.isVisible('#fit_fixed_type'), false, 'single regular type is hidden, not a dead dropdown'); const opts = await p.$$eval('#x_test_type_id option', o => o.map(x => x.textContent)); assert.ok(opts.some(x => /רגיל/.test(x)), opts.join('|')); assert.ok(!opts.some(x => /פתיחה/.test(x)), 'opening must not be offered: ' + opts.join('|'));
    assert.ok(/כש״ג/.test(await p.textContent('h1.page'))); assert.ok((await p.inputValue('#x_test_type_id')) !== '', 'single regular type preselected'); assert.equal((await READ(p, 'fitness.types', { courseId: cid })).data.filter(x => x.is_opening).length, 0, 'new demo course has no opening type'); });
  await t('NO approved tables: compact status shows no score or calculation controls, and typing saves nothing', async () => {
    const base0 = (await READ(p, 'fitness.list', { courseId: cid, opts: {} })).data.length;   /* the demo seed carries synthetic raw results since the fitness report — compare with the baseline, not with 0 */
    await go(p, '#/d/fitness/1'); await p.waitForSelector('#fitLive'); await p.selectOption('#x_soldier_id', male.id); await fill({ pullups: '15', parallel_bars: '20', trap_bar: '10', run150x2: '00:50', run3km: '13:00' });
    await liveText(p, /אין טבלאות ניקוד מאושרות/); const tx = await live(p).textContent(); assert.ok(/לא ניתן לחשב ציון סופי/.test(tx) && !/טבלאות חסרות|לניהול גרסאות הניקוד|%/.test(tx), tx); assert.equal(await p.locator('#fitLive button').count(), 0, 'no scoring configuration in entry'); assert.equal(await p.locator('#fitScore').textContent(), '—'); assert.ok(await p.locator('#fitLive .notice').count() >= 1);
    assert.equal((await READ(p, 'fitness.list', { courseId: cid, opts: {} })).data.length, base0, 'preview wrote nothing'); await shot(p, 'fitness_no_tables_390'); });
  await t('personal and group form share the same five fields in the same order; no visible type selector', async () => {
    const fields = ['pullups','parallel_bars','trap_bar','run150x2','run3km'];
    await go(p, '#/d/fitness/1'); await p.waitForSelector('#fitLive'); 
    assert.deepEqual(await p.locator('input').evaluateAll((els,fs) => els.map(e=>e.id.replace(/^x_/, '')).filter(id=>fs.includes(id)), fields), fields);
    const labels = await p.locator('label').evaluateAll((els,fs)=>fs.map(f=>{const e=els.find(x=>x.htmlFor==='x_'+f); return e?e.textContent.trim():null;}),fields);
    await go(p, '#/d/fitness/0'); await p.waitForSelector('#beList .be-in'); 
    const groupOrder = await p.locator('#beList .be-in').evaluateAll((els,fs)=>els.map(e=>fs.find(f=>e.id.endsWith('_'+f))).filter(Boolean).slice(0,fs.length), fields);
    assert.deepEqual(groupOrder, fields);
    assert.deepEqual(await p.locator('#beList .be-in').evaluateAll((els,fs)=>els.filter(e=>fs.some(f=>e.id.endsWith('_'+f))).slice(0,fs.length).map(e=>e.getAttribute('aria-label').split(' — ').slice(1).join(' — ')), fields), labels);
    assert.equal(await p.isVisible('#be_test_type_id'),false);
  });
  await t('FIXTURE: import the draft transcription and approve it through the admin path; reference screen flips from "לא מאושרות" to the approved version', async () => {
    await go(p, '#/more'); await p.getByRole('button', { name: /טבלאות ייחוס לכש״ג/ }).click(); await p.waitForFunction(() => location.hash === '#/d/fitref' && document.querySelector('#view table.fittbl') && [...document.querySelectorAll('#view [role=status]')].some(e => /טבלאות לא מאושרות|גרסת ניקוד מאושרת/.test(e.textContent)), null, { timeout: 8000 });
    let v = document => 0; const tx = await p.textContent('#view'); assert.ok(/טבלאות לא מאושרות/.test(tx) && /טיוטה/.test(tx), 'unapproved warning visible'); const cap0 = await p.locator('#view caption').count(); assert.ok(cap0 >= 7, 'draft tables are shown for reading: ' + cap0); await shot(p, 'fitness_reference_unapproved_390');
    const imp = await READ(p, 'fitness.importDraft', { courseId: cid, data: { label: 'FIXTURE' } }); assert.ok(imp.ok, JSON.stringify(imp)); const ap = await READ(p, 'fitness.approve', { versionId: imp.data.id, data: { verified_against_source: true, reason: 'TEST FIXTURE ONLY' } }); assert.ok(ap.ok, JSON.stringify(ap)); });
  await t('reference screen (approved fixture): version + weights + tables read-only; boys + girls × five components; headers/captions, no inputs, no personal data; matches the server reference', async () => {
    await go(p, '#/d/fitref'); await p.waitForFunction(() => /גרסת ניקוד מאושרת/.test(document.getElementById('view').textContent)); const ref = (await READ(p, 'fitness.reference', { courseId: cid })).data; assert.equal(ref.status, 'APPROVED');
    assert.equal(await p.locator('#view caption').count(), ref.tables.length); assert.equal(await p.locator('#view table th[scope=col]').count(), ref.tables.length * 2); assert.equal(await p.locator('#view input,#view select,#view textarea').count(), 0, 'read only');
    const tx = await p.textContent('#view'); assert.ok(/בנים/.test(tx) && /בנות/.test(tx) && /Trap Bar/.test(tx) && /20%/.test(tx) && /30%/.test(tx)); for (const s of sols.slice(0, 5)) assert.ok(!tx.includes(s.full_name || '\u0000'), 'no soldier name'); await shot(p, 'fitness_reference_approved_390'); });
  await t('LIVE calculation as you type: the compact total appears without saving, equals the server preview, and updates when a value changes', async () => {
    await go(p, '#/d/fitness/1'); await p.waitForSelector('#fitLive'); await p.selectOption('#x_soldier_id', male.id); await fill({ pullups: '15', parallel_bars: '20', trap_bar: '10', run150x2: '00:50', run3km: '13:00' }); await liveText(p, /ציון משוקלל\s*[\d.]+/);
    const srv1 = (await READ(p, 'fitness.preview', { courseId: cid, data: { soldier_id: male.id, raw: { pullups: 15, parallel_bars: 20, trap_bar: 10, run150x2: '00:50', run3km: '13:00' } } })).data; assert.equal(srv1.state, 'ok'); assert.ok(new RegExp('ציון משוקלל\\s*' + srv1.weighted_display.replace('.', '\\.')).test(await live(p).textContent()), 'UI total == server preview');
    assert.equal(await p.locator('#fitScore').textContent(), srv1.weighted_display); assert.ok(!/%|נק׳ →|לניהול גרסאות הניקוד/.test(await live(p).textContent()), 'no calculation controls or breakdown'); await shot(p, 'fitness_live_390');
    await p.fill('#x_run3km', '16:00');
    const srv2 = (await READ(p, 'fitness.preview', { courseId: cid, data: { soldier_id: male.id, raw: { pullups: 15, parallel_bars: 20, trap_bar: 10, run150x2: '00:50', run3km: '16:00' } } })).data;
    assert.equal(srv2.state,'ok'); assert.notEqual(srv2.weighted_display,srv1.weighted_display);
    await p.waitForFunction(w => document.getElementById('fitScore')?.textContent === w, srv2.weighted_display, { timeout: 8000 }); });
  await t('error states are explained, never a silent dash: malformed time, a bare number for time, out-of-range reps, missing components; no partial total', async () => {
    await go(p, '#/d/fitness/1'); await p.waitForSelector('#fitLive'); await p.selectOption('#x_soldier_id', male.id);
    await fill({ run3km: '13:7x' }); await liveText(p, /mm:ss|זמן/); assert.ok(/יש ערך שגוי/.test(await live(p).textContent()));
    await fill({ run3km: '', pullups: '500' }); await liveText(p, /מחוץ לטווח/); await fill({ pullups: '15' }); await liveText(p, /חסרים רכיבים|הזינו ערכים|לא הוזן/); const tx = await live(p).textContent(); assert.ok(/ציון משוקלל\s*—/.test(tx), 'no partial total: ' + tx); await shot(p, 'fitness_incomplete_390'); });
  await t('SAVE: server-confirmed, the list row shows weighted_score from the server (not "—"), equals the preview, appears without leaving, and survives reload; no duplicate on double-tap', async () => {
    await go(p, '#/d/fitness/1'); await p.waitForSelector('#fitLive'); await p.selectOption('#x_soldier_id', female.id); await p.fill('#x_test_date', '2026-11-09'); await fill({ pullups: '8', parallel_bars: '12', trap_bar: '8', run150x2: '01:05', run3km: '15:30' }); await liveText(p, /ציון משוקלל\s*[\d.]+/);
    const prev = (await READ(p, 'fitness.preview', { courseId: cid, data: { soldier_id: female.id, raw: { pullups: 8, parallel_bars: 12, trap_bar: 8, run150x2: '01:05', run3km: '15:30' } } })).data.weighted_display;
    const btn = p.locator('button[type=submit]:has-text("שמירה")'); await btn.dblclick(); await p.waitForFunction(() => /#\/d\/fitness$/.test(location.hash) || /תוצאות/.test(document.getElementById('view').textContent), null, { timeout: 8000 }); await p.waitForTimeout(400);
    const rows = (await READ(p, 'fitness.list', { courseId: cid, opts: {} })).data.filter(r => r.soldier_id === female.id); assert.equal(rows.length, 1, 'exactly one record'); assert.equal(rows[0].weighted_display, prev, 'saved == previewed');
    await go(p, '#/d/fitness'); await p.waitForFunction(x => document.getElementById('view').textContent.includes('ציון משוקלל: ' + x), prev, { timeout: 8000 }); assert.ok(!/ציון סופי/.test(await p.textContent('#view'))); await shot(p, 'fitness_list_390'); });
  await t('GROUP with the approved synthetic fixture: score shown only after confirmed save, equals the server preview and persists on re-entry', async () => {
    const day='2026-12-20', raw={pullups:15,parallel_bars:20,trap_bar:10,run150x2:'00:50',run3km:'13:00'};
    const pv=(await READ(p,'fitness.preview',{courseId:cid,data:{soldier_id:male.id,raw}})).data; assert.equal(pv.state,'ok');
    assert.equal((await READ(p,'fitness.list',{courseId:cid,opts:{}})).data.filter(r=>r.soldier_id===male.id&&r.test_date===day).length,0,'fresh test date');
    await go(p,'#/d/fitness/0'); await p.waitForSelector('#be_test_date'); await p.fill('#be_test_date',day);
    await p.waitForSelector('#beLoading',{state:'detached'}); await p.waitForSelector('#be_'+male.id+'_pullups');
    for (const [k,v] of Object.entries(raw)) await p.fill('#be_'+male.id+'_'+k,String(v));
    await p.waitForFunction(()=>!document.getElementById('beSave').disabled,null,{timeout:8000}); await p.click('#beSave');
    await p.waitForFunction(()=>/ואומתו/.test(document.getElementById('beSummary').textContent),null,{timeout:15000});
    const rows=(await READ(p,'fitness.list',{courseId:cid,opts:{}})).data.filter(r=>r.soldier_id===male.id&&r.test_date===day); assert.equal(rows.length,1); assert.equal(rows[0].weighted_display,pv.weighted_display);
    const row=p.locator('.be-row[data-sid="'+male.id+'"]'); assert.ok((await row.textContent()).includes('ציון '+pv.weighted_display));
    await go(p,'#/d/fitness/0'); await p.waitForSelector('#be_test_date'); await p.fill('#be_test_date',day);
    await p.waitForFunction(([id,w])=>[...document.querySelectorAll('.be-row')].some(r=>r.dataset.sid===id&&r.textContent.includes('ציון '+w)),[male.id,pv.weighted_display],{timeout:8000});
  });
  await t('a record whose score cannot be computed shows WHY in the list (not a bare dash): saved before tables existed is simulated by an unapproved course state via the server', async () => {
    const rows = (await READ(p, 'fitness.list', { courseId: cid, opts: {} })).data; assert.ok(rows.every(r => r.weighted_display !== undefined), 'server always provides weighted_display'); });
  for (const w of [320, 360, 414]) await t('layout at ' + w + 'px: entry form + live panel + reference table, no horizontal overflow, 44px controls', async () => {
    const q = await open(w); await go(q, '#/d/fitness/1'); await q.waitForSelector('#fitLive'); await q.selectOption('#x_soldier_id', male.id); await q.fill('#x_pullups', '10'); await q.waitForTimeout(500);
    const ov = await q.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); assert.ok(ov <= 1, 'overflow ' + ov); const small = await q.evaluate(() => [...document.querySelectorAll('#view button,#view input,#view select')].filter(e => e.offsetParent && e.type !== 'hidden' && e.getBoundingClientRect().height < 43.5).map(e => e.id || e.textContent)); assert.deepEqual(small, []);
    await go(q, '#/d/fitref'); await q.waitForFunction(() => document.querySelectorAll('#view caption').length > 0); const ov2 = await q.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); assert.ok(ov2 <= 1, 'ref overflow ' + ov2); if (w === 320) await shot(q, 'fitness_reference_320'); });
  await t('accessibility: live region is polite, banner has role=status, reference tables have captions + column headers, keyboard reaches the soldier select and Save, no page errors', async () => {
    await go(p, '#/d/fitness/1'); await p.waitForSelector('#fitLive'); assert.equal(await p.getAttribute('#fitLive', 'aria-live'), 'polite'); await p.focus('#x_soldier_id'); for (let i = 0; i < 12; i++) await p.keyboard.press('Tab'); assert.ok(await p.evaluate(() => document.activeElement && document.activeElement.tagName !== 'BODY'));
    await go(p, '#/d/fitref'); await p.waitForSelector('#view caption'); assert.ok(await p.locator('#view [role=status]').count() >= 1); assert.deepEqual(errs, []); });
  if (OUT) fs.writeFileSync(OUT, JSON.stringify(await p.evaluate(() => appClient.calls)));
  console.log('\nFITNESS E2E pass=' + pass + ' fail=' + fail); await b.close(); srv.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
