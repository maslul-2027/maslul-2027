'use strict';
// Real-browser E2E for the Cloudflare shared TEST UI: TWO separate browser contexts ("phone 1" admin, "phone 2" commander) against ONE Worker + ONE database.
//   locally  : node scripts/e2e_cf_browser.js            (starts scripts/cf_local_server.js: Worker in-process + SQLite shim)
//   in CI    : CF_BASE_URL=http://127.0.0.1:8787 CF_BOOTSTRAP_TOKEN=... node scripts/e2e_cf_browser.js   (wrangler dev = workerd + local D1)
// Chromium only; this is NOT an iPhone and NOT a hosted deployment. Synthetic data only. Evidence screenshots go to the directory in argv[2].
const fs = require('fs'), path = require('path'), assert = require('assert/strict'), crypto = require('crypto'); const pw = require('playwright');
const OUT = path.resolve(process.argv[2] || 'artifacts/cf_browser'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0, local = null; let pages = []; const logins = [];
const T = async (n, f) => { try { await f(); pass++; console.log('PASS', n); } catch (e) { fail++; console.log('FAIL', n, '\n   ', String(e.stack || e.message).split('\n').slice(0, 4).join('\n    '));
  if (local) { try { const a = await local.db.prepare('SELECT at, ev, data FROM audit ORDER BY id DESC LIMIT 6').all(); console.log('   DIAG audit', JSON.stringify(a.results.map(r => [new Date(r.at).toISOString().slice(14, 23), r.ev, String(r.data).slice(0, 90)]))); } catch (x) {} }
  console.log('   DIAG logins', JSON.stringify(logins));
  for (const [i, p] of pages.entries()) { try { console.log('   DIAG page' + (i + 1), p.url().replace(/#enroll=.*/, '#enroll=…'), '|', (await p.locator('body').innerText({ timeout: 3000 })).replace(/\s+/g, ' ').slice(0, 240)); } catch (x) { console.log('   DIAG page' + (i + 1), 'unreadable', String(x.message).slice(0, 80)); } } } };
function unb32(s) { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0, v = 0; const o = []; for (const ch of s) { v = (v << 5) | A.indexOf(ch); bits += 5; if (bits >= 8) { o.push((v >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(o); }
const totp = (secret, step) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(step)); const h = crypto.createHmac('sha1', unb32(secret)).update(b).digest(), o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1000000).padStart(6, '0'); };
(async () => {
  let BASE = process.env.CF_BASE_URL, BOOT = process.env.CF_BOOTSTRAP_TOKEN; if (!BASE) { local = await require('./cf_local_server.js').start({}); BASE = local.origin; BOOT = local.bootstrapToken; }
  const browser = await pw.chromium.launch(process.env.PW_CHROMIUM_PATH ? {executablePath:process.env.PW_CHROMIUM_PATH,args:['--no-sandbox']} : {}), ctxOf = () => browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'he-IL' }), stamp = Math.random().toString(36).slice(2, 6);
  const P1c = await ctxOf(), P2c = await ctxOf(), P1 = await P1c.newPage(), P2 = await P2c.newPage(); pages = [P1, P2]; const errs = []; for (const [n, p] of [['P1', P1], ['P2', P2]]) {  p.on('request', r => { if (/\/auth\/login$/.test(r.url())) { try { const b = JSON.parse(r.postData() || '{}'); logins.push(n + ' ' + new Date().toISOString().slice(17, 23) + ' email=' + String(b.email).slice(0, 14) + ' pin=' + String(b.pin).length + ' code=' + b.code); } catch (e) {} } }); p.on('pageerror', e => errs.push(n + ': ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/400|401|403|409|502|503|favicon/.test(m.text())) errs.push(n + ' console: ' + m.text()); }); }
  const dev = { last: 0, code(secret) { const cur = Math.floor(Date.now() / 30000); this.last = Math.max(this.last + 1, cur + 1); return totp(secret, this.last); } };
  const dev2 = { last: 0, code(secret) { const cur = Math.floor(Date.now() / 30000); this.last = Math.max(this.last + 1, cur + 1); return totp(secret, this.last); } };
  const fill = async (p, sel, v) => { for (let i = 0; i < 5; i++) { await p.locator(sel).fill(v); await p.waitForTimeout(60); if ((await p.locator(sel).inputValue().catch(() => null)) === v) return; await p.waitForTimeout(250); } throw new Error('could not set ' + sel); };   // race seen in ~1 of 8 runs (field submitted empty): verify the value stuck and re-fill; root cause not isolated
  const ready = p => p.waitForFunction(() => window.__app && window.__app.state && window.__app.state.course && window.__app.state.org, null, { timeout: 30000 });
  let adminAcc, adminSec, cmdAcc, cmdSec; const ADMIN = 'admin-' + stamp + '@example.test', CMD = 'cmd-' + stamp + '@example.test';
  async function enrollPage(p, secretOut) { await p.waitForSelector('#enPin'); assert.equal(await p.locator('#enSecret, #enOtp, #enCode').count(), 0, 'no authenticator step any more'); return { acc: '4826', sec: '' }; }
  async function doLogin(p, email, acc, sec, d) { await p.goto(BASE + '/'); await p.waitForSelector('#auEmail'); await p.waitForLoadState('networkidle'); await fill(p, '#auEmail', email); await fill(p, '#auCode', acc);  assert.equal(await p.locator('#auEmail').inputValue(), email); assert.equal((await p.locator('#auCode').inputValue()).length, acc.length); await p.click('#auGo'); await p.waitForSelector('nav.nav .tab', { timeout: 15000 }); }
  await T('B1 phone 1: first-run screen offers set-up; the sign-in form has a 4-digit PIN field only after enrolment (no code is ever shown to the person)', async () => { await P1.goto(BASE + '/'); await P1.waitForSelector('#auth'); assert.equal(await P1.locator('#auTab_setup').count(), 1); assert.equal(await P1.locator('#enAccess').count(), 0); await P1.screenshot({ path: path.join(OUT, '01_login_setup.png') }); });
  await T('B2 admin set-up: bootstrap token + name + e-mail -> enrolment page asks only for a PIN (twice); a weak PIN is refused; a good PIN activates', async () => {
    await P1.click('#auTab_setup'); await fill(P1, '#auName', 'מנהל סינתטי'); await fill(P1, '#auEmail', ADMIN); await fill(P1, '#auBoot', BOOT); await P1.click('#auGo'); const e = await enrollPage(P1); adminAcc = e.acc; adminSec = e.sec; await P1.screenshot({ path: path.join(OUT, '02_enroll.png') });
    await fill(P1, '#enPin', '1234'); await fill(P1, '#enPin2', '1234'); await P1.click('#enGo'); await P1.waitForSelector('#enMsg.msg.err, #enMsg:not(:empty)'); assert.ok((await P1.locator('#enMsg').textContent()).length > 3);
    await fill(P1, '#enPin', adminAcc); await fill(P1, '#enPin2', adminAcc); await P1.click('#enGo'); await P1.waitForSelector('#enLogin'); });
  await T('B3 admin login with e-mail + PIN -> the four-tab RTL app; wrong PIN refused', async () => {
    await P1.goto(BASE + '/'); await P1.waitForSelector('#auEmail'); await fill(P1, '#auEmail', ADMIN); await fill(P1, '#auCode', '9999'); await P1.click('#auGo'); await P1.waitForSelector('#auMsg:not(:empty)'); assert.equal(await P1.locator('nav.nav .tab').count() > 0 && await P1.locator('nav.nav').isVisible(), false);
    await doLogin(P1, ADMIN, adminAcc, adminSec, dev); assert.equal(await P1.locator('nav.nav .tab').count(), 4); assert.equal(await P1.locator('html').getAttribute('dir'), 'rtl'); await P1.screenshot({ path: path.join(OUT, '03_admin_home_empty.png') }); });
  await T('B4 admin loads the synthetic course with the button; soldiers appear for everyone in the course', async () => { await P1.click('#seedBtn'); await P1.waitForSelector('nav.nav .tab'); await P1.waitForFunction(() => !document.querySelector('#seedBtn')); await P1.evaluate(() => { location.hash = '#/soldiers'; }); await P1.waitForSelector('#view .card'); const n = await P1.locator('#view .card').count(); assert.ok(n >= 30, 'soldier cards: ' + n); await P1.screenshot({ path: path.join(OUT, '04_admin_soldiers.png') }); });
  await T('B5 phone 2 requests access; the admin approves it in the UI (team scope) and gets a one-time enrolment link', async () => {
    await P2.goto(BASE + '/'); await P2.waitForSelector('#auth'); await P2.click('#auTab_register'); await fill(P2, '#auName', 'מפקד צוות סינתטי'); await fill(P2, '#auEmail', CMD); await P2.click('#auGo'); await P2.waitForSelector('#auMsg.msg.ok');
    await P1.evaluate(() => { location.hash = '#/d/access'; }); await P1.waitForSelector('#view >> text=מפקד צוות סינתטי'); await P1.locator('#view .card', { hasText: 'מפקד צוות סינתטי' }).first().click(); await P1.waitForSelector('#acRole'); await P1.selectOption('#acScope', 'team'); await P1.waitForFunction(() => document.querySelectorAll('#acUnit option').length > 0); await P1.screenshot({ path: path.join(OUT, '05_admin_approve.png') });
    await P1.getByRole('button', { name: 'אישור', exact: true }).click(); await P1.waitForSelector('#enrLink'); const link = await P1.locator('#enrLink').inputValue(); assert.match(link, /#enroll=[A-Za-z0-9_-]{40,}$/); P1.link = link; });
  await T('B6 phone 2 logs in: same-course directory with assigned soldiers first and read-only other cards; scoped entry roster and no admin console', async () => {
    await P2.goto(P1.link.replace(/^https?:\/\/[^/]+/, BASE)); const e = await enrollPage(P2); cmdAcc = e.acc; cmdSec = e.sec; await fill(P2, '#enPin', cmdAcc); await fill(P2, '#enPin2', cmdAcc); await P2.click('#enGo'); await P2.waitForSelector('#enLogin');
    assert.equal(P2.url().includes('enroll='), false, 'the token is removed from the address bar'); await doLogin(P2, CMD, cmdAcc, cmdSec, dev2); await ready(P2); await P2.evaluate(() => { location.hash = '#/soldiers'; }); await P2.waitForSelector('#view .card'); const nc = await P2.locator('#view .card').count(), na = await P1.locator('#view .card').count();
    const all = await P1.evaluate(() => window.appClient.api('soldiers.list', { courseId: window.__app.state.course.id, opts: {} }).then(r => r.data.length)), mine = await P2.evaluate(() => window.appClient.api('soldiers.list', { courseId: window.__app.state.course.id, opts: {} }).then(r => r.data.length)); assert.ok(mine > 0 && mine < all, 'team ' + mine + ' of ' + all);
    assert.equal(nc,all);assert.equal(await P2.locator('#people .srow[data-assigned=true]').count(),mine);
    const first=await P2.locator('#people .srow').first().getAttribute('data-assigned');assert.equal(first,'true');
    await P2.click('#directoryMine');assert.equal(await P2.locator('#people .srow').count(),mine);await P2.click('#directoryAll');
    await P2.locator('#people .srow[data-assigned=false]').first().click();await P2.waitForSelector('#directoryReadOnly');assert.equal(await P2.locator('#priv,#emBox,#progBox').count(),0);
    await P2.evaluate(()=>location.hash='#/home');await P2.waitForSelector('.daily-work');assert.equal(await P2.locator('#dailyWeatherCity').count(),0);assert.equal(await P2.locator('.daily-question,.daily-options,.daily-answer').count(),0);assert.equal(await P2.getByText('שאלת היום',{exact:true}).count(),0);assert.ok(await P2.locator('.daily-work-link').count()>0);
    assert.ok(await P2.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'mobile daily strip');await P2.evaluate(()=>location.hash='#/soldiers');await P2.waitForSelector('#directoryAll');void na;
    // Verify the real HTTP status and exact authorization code, not a constant expression.
    const adminRead = await P1.evaluate(async () => { const r = await fetch('/admin/users', { credentials: 'same-origin' }); const j = await r.json(); return { status: r.status, ok: j.ok, users: Array.isArray(j.users) }; });
    assert.deepEqual(adminRead, { status: 200, ok: true, users: true });
    const denied = await P2.evaluate(async () => { const r = await fetch('/admin/users', { credentials: 'same-origin' }); const j = await r.json(); return { status: r.status, ok: j.ok, code: j.code, hasUsers: Object.prototype.hasOwnProperty.call(j, 'users') }; });
    assert.deepEqual(denied, { status: 403, ok: false, code: 'FORBIDDEN', hasUsers: false });
    const adm = await P2.evaluate(() => window.appClient.gw('GET', '/admin/users')); assert.equal(adm.ok, false); assert.equal(adm.code, 'FORBIDDEN');
    const anonymous = await browser.newContext();
    try {
      const r = await anonymous.request.get(BASE + '/admin/users'); const j = await r.json();
      assert.equal(r.status(), 401); assert.equal(j.ok, false); assert.equal(j.code, 'UNAUTHENTICATED'); assert.equal(Object.prototype.hasOwnProperty.call(j, 'users'), false);
    } finally { await anonymous.close(); } await P2.screenshot({ path: path.join(OUT, '06_commander_soldiers.png') }); });
  await T('B7 shared data: a march saved on phone 2 is read by the admin on phone 1 (same database, separate sessions); after a reload both still see it', async () => {
    await ready(P1); await ready(P2);
    const mk = await P2.evaluate(async () => { const cid = window.__app.state.course.id, org = (await window.appClient.api('courses.org', { courseId: cid })).data, mine = (await window.appClient.api('assignments.mine', { courseId: cid })).data, tid = (mine.team_ids || [])[0] || org.teams[0].id, sol = (await window.appClient.api('soldiers.list', { courseId: cid, opts: {} })).data.slice(0, 2);
      const r = await window.appClient.api('marches.create', { courseId: cid, data: { request_id: 'ui-' + Date.now(), march_date: '2026-12-12', location: 'מסע-דפדפן', km_no_stretcher: 5, km_stretcher: 0, scope_type: 'team', scope_id: tid, absent: sol.map(s => ({ soldier_id: s.id })) } }); return r.ok ? r.data.march.id : JSON.stringify(r); }); assert.match(String(mk), /^[0-9a-f-]{8,}$/, 'march saved: ' + mk);
    const seen = id => ({ id, cid: null }); void seen; const read = async p => p.evaluate(async id => { const cid = window.__app.state.course.id, r = await window.appClient.api('marches.list', { courseId: cid, opts: { marchId: id, includeRoster: true } }); return r.ok && r.data[0] ? r.data[0].roster.filter(x => !x.present).length : -1; }, mk); const dbg = await P1.evaluate(async id => { const cid = window.__app.state.course.id, r = await window.appClient.api('marches.list', { courseId: cid, opts: { marchId: id, includeRoster: true } }); return JSON.stringify(r).slice(0, 300); }, mk); assert.equal(await read(P1), 2, dbg); assert.equal(await read(P2), 2);
    await P1.reload(); await P1.waitForSelector('nav.nav .tab'); await P2.reload(); await P2.waitForSelector('nav.nav .tab'); await ready(P1); await ready(P2); assert.equal(await read(P1), 2); assert.equal(await read(P2), 2); await P1.evaluate(() => { location.hash = '#/d/marches'; }); await P1.waitForSelector('#view >> text=מסע-דפדפן'); await P1.screenshot({ path: path.join(OUT, '07_admin_sees_march.png') }); });
  await T('B7b ambiguous write: the server COMMITS but the reply is lost (502 page) -> the app says it cannot confirm (never "data not harmed", never success); the same action replayed later does not duplicate; a failed READ stays a plain retry', async () => {
    await ready(P1); const loc = 'מסע-אובדן-תשובה-' + stamp, args = { courseId: await P1.evaluate(() => window.__app.state.course.id), data: { request_id: 'lost-' + stamp, march_date: '2026-12-21', location: loc, km_no_stretcher: 1, km_stretcher: 0, scope_type: 'course', scope_id: await P1.evaluate(() => window.__app.state.course.id), absent: [] } };
    let committed = 0; await P1.route('**/api', async route => { const req = route.request(); if (req.method() === 'POST' && /"marches\.create"/.test(req.postData() || '')) { const r = await route.fetch(); if (r.status() === 200) committed++; return route.fulfill({ status: 502, contentType: 'text/html', body: '<html>Bad gateway</html>' }); } if (req.method() === 'POST' && /"marches\.list"/.test(req.postData() || '') && P1.__failRead) return route.fulfill({ status: 503, contentType: 'text/html', body: '<html>unavailable</html>' }); return route.continue(); });
    const first = await P1.evaluate(a => window.appClient.api('marches.create', a), args); assert.equal(committed, 1, 'the server really committed the write'); assert.equal(first.ok, false); assert.equal(first.code, 'UNKNOWN_OUTCOME'); assert.match(first.message, /לא ניתן לאשר אם הפעולה נשמרה/); assert.doesNotMatch(first.message, /לא נפגע|הצליח|נשמר בהצלחה/);
    P1.__failRead = true; const rd = await P1.evaluate(c => window.appClient.api('marches.list', { courseId: c }), args.courseId); P1.__failRead = false; assert.equal(rd.ok, false); assert.equal(rd.code, 'PLATFORM_LIMIT'); assert.doesNotMatch(rd.message, /לא נפגע/, 'a read failure must not promise anything about data either');
    await P1.unroute('**/api'); const count = async () => P1.evaluate(async ([c, l]) => (await window.appClient.api('marches.list', { courseId: c })).data.filter(x => x.location === l).length, [args.courseId, loc]);
    assert.equal(await count(), 1, 'the lost-reply write IS saved on the server'); const again = await P1.evaluate(a => window.appClient.api('marches.create', a), args); assert.equal(again.ok, true, JSON.stringify(again).slice(0, 200)); assert.equal(await count(), 1, 'the retry was replayed by the idempotency key, not saved twice'); });
  await T('B7c TWO PEOPLE, one group-entry screen: the admin saves a result for a soldier AFTER the commander opened the screen — the commander\'s save does NOT overwrite it (named error on that soldier), his other soldiers are saved, a retry sends only the failed one, no duplicates', async () => {
    await ready(P1); await ready(P2); const D = '2026-12-14';
    const ty = (await P1.evaluate(c => window.appClient.api('navtypes.list', { courseId: c }), await P1.evaluate(() => window.__app.state.course.id))).data.filter(x => x.active)[0], cid = await P2.evaluate(() => window.__app.state.course.id);
    const mine = (await P2.evaluate(c => window.appClient.api('soldiers.list', { courseId: c, opts: {} }), cid)).data.filter(x => x.active).slice(0, 3); assert.equal(mine.length, 3);
    await P2.evaluate(() => { location.hash = '#/home'; }); await P2.waitForTimeout(80); await P2.evaluate(() => { location.hash = '#/d/nav'; }); await P2.waitForSelector('button:has-text("הזנה קבוצתית")'); await P2.click('button:has-text("הזנה קבוצתית")'); await P2.waitForSelector('#be_navigation_type_id'); await P2.selectOption('#be_navigation_type_id', ty.id); await P2.fill('#be_test_date', D); await P2.fill('#be_distance_km', '5'); await P2.fill('#be_points_total', '10'); await P2.waitForTimeout(400);
    for (const [i, z] of mine.entries()) { await P2.fill('#be_' + z.id + '_plan_score', String(2 + i)); await P2.fill('#be_' + z.id + '_debrief_score', '3'); await P2.fill('#be_' + z.id + '_points_completed', '7'); }
    const adm = await P1.evaluate(([c, z, t, d]) => window.appClient.api('nav.create', { courseId: c, data: { request_id: 'adm-' + Date.now(), soldier_id: z, navigation_type_id: t, test_date: d, distance_km: 5, plan_score: 5, debrief_score: 5, points_completed: 10, points_total: 10, notes: '' } }), [cid, mine[0].id, ty.id, D]); assert.equal(adm.ok, true, JSON.stringify(adm).slice(0, 300));
    await P2.click('#beSave'); await P2.waitForFunction(() => /נכשלו או לא אומתו: 1/.test(document.getElementById('beSummary').textContent), null, { timeout: 20000 }); assert.match(await P2.textContent('.be-fails'), new RegExp(mine[0].full_name.split(' ')[0]));
    const rows = async () => (await P1.evaluate(([c, t, d]) => window.appClient.api('nav.list', { courseId: c, typeId: t, from: d, to: d }), [cid, ty.id, D])).data.filter(x => x.record_status !== 'cancelled'); let r = await rows(); assert.equal(r.length, 3, 'admin row + the commander\'s two others'); assert.equal(Number(r.find(x => x.soldier_id === mine[0].id).plan_score), 5, 'the admin result was NOT overwritten'); assert.equal(Number(r.find(x => x.soldier_id === mine[1].id).plan_score), 3);
    await P2.click('#beSave'); await P2.waitForTimeout(1500); r = await rows(); assert.equal(r.length, 3, 'retry created no duplicate'); assert.equal(Number(r.find(x => x.soldier_id === mine[0].id).plan_score), 5); });
  await T('B7d MEETING SUMMARY on the real Worker + D1: the admin writes a summary with a task for himself, opens the reading screen (קווים מנחים), completes the task with one tap; after reload it is still completed; a stale update (old version) is refused with CONFLICT and nothing is overwritten; the task list shows the same state; the commander cannot complete it; the follow-ups tab never lists it', async () => {
    await ready(P1); await ready(P2); const cid = await P1.evaluate(() => window.__app.state.course.id); const o = (await P1.evaluate(c => window.appClient.api('meetings.options', { courseId: c }), cid)).data; const me = await P1.evaluate(() => window.__app.state.who.email); const asg = o.assignees.find(a => a.email.toLowerCase() === String(me).toLowerCase()) || o.assignees.find(a => /invalid$/.test(a.email)); assert.ok(asg, 'an eligible assignee exists: ' + JSON.stringify(o.assignees.map(a => a.email)));
    const sv = await P1.evaluate(([c, at, em, st]) => window.appClient.api('meetings.save', { courseId: c, data: { request_id: 'b7d-' + st, subject: 'ישיבת סיכום B7d', meeting_at: at, participants: 'מנהל, מפקד', summary: 'עיקרי דברים B7d', decisions: 'קו מנחה B7d', tasks: [{ client_key: 'b7d-t1-' + st, title: 'משימת בדיקה B7d', assignee_email: em, due_date: '2026-12-30', priority: 'high', notes: '' }] } }), [cid, o.now_local, asg.email, stamp]); assert.equal(sv.ok, true, JSON.stringify(sv).slice(0, 300)); const mid = sv.data.meeting.id;
    await P1.evaluate(m => { location.hash = '#/meeting/' + m; }, mid); await P1.waitForSelector('#mvTasks article'); assert.match(await P1.textContent('#mvBody'), /קווים מנחים/); assert.match(await P1.textContent('#mvBody'), /קו מנחה B7d/); const t0 = (await P1.evaluate(c => window.appClient.api('tasks.list', { courseId: c, opts: {} }), cid)).data.tasks.find(x => x.title === 'משימת בדיקה B7d');
    const deny = await P2.evaluate(([id, v]) => window.appClient.api('tasks.setStatus', { id, status: 'completed', note: '', expected_version: v }), [t0.id, t0.version]); assert.equal(deny.ok, false, 'commander cannot complete the admin task');
    await P1.locator('#mvTasks article').getByRole('button', { name: 'סימון כבוצעה' }).click(); await P1.waitForFunction(() => /הושלמה/.test(document.querySelector('#mvTasks article').textContent), null, { timeout: 15000 });
    const stale = await P1.evaluate(([id, v]) => window.appClient.api('tasks.setStatus', { id, status: 'cancelled', note: 'ישן', expected_version: v }), [t0.id, t0.version]); assert.equal(stale.ok, false); assert.equal(stale.code, 'CONFLICT');
    await P1.reload(); await ready(P1); await P1.evaluate(m => { location.hash = '#/meeting/' + m; }, mid); await P1.waitForSelector('#mvTasks article'); assert.match(await P1.locator('#mvTasks article').textContent(), /הושלמה/); await P1.evaluate(() => { location.hash = '#/mgmt'; }); await P1.waitForSelector('#mgSeg_all'); await P1.click('#mgSeg_all'); await P1.waitForSelector('#view .card:has-text("משימת בדיקה B7d")'); assert.match(await P1.locator('#view .card', { hasText: 'משימת בדיקה B7d' }).first().textContent(), /הושלמה/);
    await P1.evaluate(() => { location.hash = '#/tasks'; }); await P1.waitForSelector('#fuAdd'); assert.ok(!(await P1.textContent('#view')).includes('משימת בדיקה B7d')); });
  await T('B8 revocation in the UI: admin deactivates the commander; phone 2 is signed out on its next action and cannot log in', async () => {
    await P1.evaluate(() => { location.hash = '#/d/access'; }); await P1.waitForFunction(() => document.querySelector('#view').innerText.includes('מפקד צוות סינתטי'), null, { timeout: 15000 }).catch(() => {}); const vt = await P1.locator('#view').innerText(); assert.ok(vt.includes('מפקד צוות סינתטי'), 'access page text: ' + vt.slice(0, 400)); await P1.locator('#view .card', { hasText: 'מפקד צוות סינתטי' }).first().click(); await P1.getByRole('button', { name: 'השבתת משתמש' }).click(); await P1.waitForFunction(() => !document.querySelector('dialog'));
    const r = await P2.evaluate(() => window.appClient.api('soldiers.list', { courseId: window.__app.state.course.id, opts: {} })); assert.equal(r.ok, false); await P2.waitForSelector('#auEmail', { timeout: 15000 });  // the app signs itself out and shows the login screen
    await P2.waitForTimeout(300); await fill(P2, '#auEmail', CMD); await fill(P2, '#auCode', cmdAcc); await P2.click('#auGo'); await P2.waitForSelector('#auMsg:not(:empty)'); assert.equal(await P2.locator('nav.nav').isVisible().catch(() => false), false); await P2.screenshot({ path: path.join(OUT, '08_revoked.png') }); });
  await T('B9 group intake: one link in existing mobile app, two anonymous contexts on 320–768px, replay, manager review, real cards and reload', async()=>{await require('./lib/cf_intake_browser.js')(browser,P1,BASE);});
  await T('B9b encrypted group-entry draft survives reload, explicit final save, canonical read-back',async()=>{
    await ready(P1);const cid=await P1.evaluate(()=>window.__app.state.course.id), date='2026-12-29';
    const type=(await P1.evaluate(c=>window.appClient.api('navtypes.list',{courseId:c}),cid)).data.find(x=>x.active);
    const person=(await P1.evaluate(c=>window.appClient.api('soldiers.list',{courseId:c}),cid)).data.find(x=>x.active);
    await P1.goto(BASE+'/#/d/nav');await P1.waitForSelector('button:has-text("הזנה קבוצתית")');await P1.click('button:has-text("הזנה קבוצתית")');
    await P1.selectOption('#be_navigation_type_id',type.id);await P1.fill('#be_test_date',date);await P1.fill('#be_distance_km','5');await P1.fill('#be_points_total','10');
    const cell='#be_'+person.id+'_plan_score';await P1.fill(cell,'4');await P1.waitForFunction(()=>document.querySelector('#beDraftStatus').textContent.includes('טיוטה נשמרה בשרת'));
    const before=await P1.evaluate(([c,t,d])=>window.appClient.api('nav.list',{courseId:c,typeId:t,from:d,to:d}),[cid,type.id,date]);assert.equal(before.data.length,0);
    await P1.reload();await P1.waitForFunction(()=>document.querySelector('#beDraftStatus')?.textContent.includes('טיוטה שוחזרה'));
    assert.equal(await P1.locator(cell).inputValue(),'4');assert.equal(await P1.locator('#be_test_date').inputValue(),date);assert.equal(await P1.locator('#be_distance_km').inputValue(),'5');
    await P1.fill('#be_'+person.id+'_debrief_score','3');await P1.fill('#be_'+person.id+'_points_completed','7');await P1.click('#beSave');
    await P1.waitForSelector('#beResult.msg.ok');await P1.waitForFunction(()=>/טיוטה נסגרה|אין טיוטה פתוחה/.test(document.querySelector('#beDraftStatus').textContent));
    const after=await P1.evaluate(([c,t,d])=>window.appClient.api('nav.list',{courseId:c,typeId:t,from:d,to:d}),[cid,type.id,date]);assert.equal(after.data.filter(x=>x.soldier_id===person.id).length,1);
  });
  await T('B9 event-specific drafts: open two independent events, reload, confirm one and discard the other',async()=>{
    await ready(P1);const cid=await P1.evaluate(()=>window.__app.state.course.id);
    const person=(await P1.evaluate(c=>window.appClient.api('soldiers.list',{courseId:c}),cid)).data.find(x=>x.active);
    async function event(n){await P1.goto(BASE+'/#/d/mk');await P1.getByRole('button',{name:/אירוע קליעה חדש/}).click();await P1.fill('#mkEventName','Synthetic event draft '+stamp+' '+n);await P1.fill('#mkEventDate','2026-12-31');await P1.click('#mkEventSave');await P1.waitForFunction(()=>location.hash.startsWith('#/mk-event/')&&document.getElementById('beDraftStatus')?.textContent.includes('טיוטות נשמרות אוטומטית'));return await P1.evaluate(()=>decodeURIComponent(location.hash.split('/').pop()));}
    const cell='#be_'+person.id+'_examiner_score', e1=await event(1);await P1.fill(cell,'70');await P1.waitForFunction(()=>document.getElementById('beDraftStatus')?.textContent.includes('טיוטה נשמרה בשרת'));
    const e2=await event(2);assert.equal(await P1.inputValue(cell),'');await P1.fill(cell,'80');await P1.waitForFunction(()=>document.getElementById('beDraftStatus')?.textContent.includes('טיוטה נשמרה בשרת'));
    await P1.goto(BASE+'/#/mk-event/'+encodeURIComponent(e1));await P1.waitForFunction(()=>document.getElementById('beDraftStatus')?.textContent.includes('טיוטה שוחזרה'));assert.equal(await P1.inputValue(cell),'70');await P1.reload();await P1.waitForFunction(()=>document.getElementById('beDraftStatus')?.textContent.includes('טיוטה שוחזרה'));assert.equal(await P1.inputValue(cell),'70');
    const results=e=>P1.evaluate(([c,e])=>window.appClient.api('mk.list',{courseId:c,opts:{eventId:e}}),[cid,e]);assert.equal((await results(e1)).data.length,0);assert.equal((await results(e2)).data.length,0);
    await P1.click('#beSave');await P1.waitForSelector('#beResult.msg.ok');await P1.waitForFunction(()=>/טיוטה נסגרה|אין טיוטה פתוחה/.test(document.querySelector('#beDraftStatus').textContent));const final=(await results(e1)).data;assert.equal(final.length,1);assert.equal(Number(final[0].examiner_score),70);
    await P1.goto(BASE+'/#/mk-event/'+encodeURIComponent(e2));await P1.waitForFunction(()=>document.getElementById('beDraftStatus')?.textContent.includes('טיוטה שוחזרה'));assert.equal(await P1.inputValue(cell),'80');await P1.click('#beDiscardDraft');await P1.locator('dialog[open]').getByRole('button',{name:'ביטול טיוטה',exact:true}).click();await P1.waitForFunction(id=>document.getElementById(id)?.value==='',cell.slice(1));assert.equal((await results(e2)).data.length,0);
  });
  await T('B9 new-event drafts: scoped review, refresh, separate attendance/march drafts, lost final reply retries same request',async()=>{
    await ready(P1);const cid=await P1.evaluate(()=>window.__app.state.course.id), org=(await P1.evaluate(c=>window.appClient.api('courses.org',{courseId:c}),cid)).data, roster=(await P1.evaluate(c=>window.appClient.api('soldiers.list',{courseId:c}),cid)).data, team=org.teams.find(t=>roster.some(s=>s.active&&s.team_id===t.id)), eligible=roster.filter(s=>s.active&&s.team_id===team.id), date='2090-02-05', loc='Synthetic draft '+stamp;
    await P1.goto(BASE+'/#/d/marches/0');await P1.waitForFunction(()=>document.getElementById('eventDraftStatus')?.textContent.includes('טיוטות נשמרות אוטומטית'));await P1.selectOption('#x_scope','team:'+team.id);await P1.fill('#x_march_date',date);await P1.fill('#x_location',loc);
    const visibleRoster=()=>P1.locator('#x_absent input[type=checkbox]:visible').evaluateAll(es=>es.map(e=>e.value).sort());
    const eligibleIds=eligible.map(s=>s.id).sort();assert.ok(eligibleIds.length<roster.filter(s=>s.active).length,'fixture has another team');
    assert.deepEqual(await visibleRoster(),eligibleIds,'march chooser only displays selected team');
    const box=P1.locator('#x_absent input[type=checkbox][value="'+eligible[0].id+'"]');await box.check();
    await P1.getByRole('searchbox',{name:'חיפוש חניך חסר'}).fill('לאקיים123');assert.deepEqual(await visibleRoster(),[],'search with no matches hides every row');
    assert.ok((await P1.locator('#review').innerText()).split('\n').some(line=>line.trim()==='חסרים 1 · נוכחים (כל השאר) '+(eligible.length-1)));
    await P1.getByRole('searchbox',{name:'חיפוש חניך חסר'}).fill('');assert.deepEqual(await visibleRoster(),eligibleIds);assert.equal(await box.isChecked(),true);
    await P1.waitForFunction(()=>document.getElementById('eventDraftStatus')?.textContent.includes('טיוטה נשמרה בשרת'));const marches=()=>P1.evaluate(c=>window.appClient.api('marches.list',{courseId:c,opts:{includeRoster:true}}),cid);assert.ok(!(await marches()).data.some(m=>m.location===loc));
    await P1.goto(BASE+'/#/d/attendance/0');await P1.waitForFunction(()=>document.getElementById('eventDraftStatus')?.textContent.includes('טיוטות נשמרות אוטומטית'));const attendanceIds=roster.filter(s=>s.active&&s.record_status!=='cancelled').map(s=>s.id).sort();assert.deepEqual(await visibleRoster(),attendanceIds,'attendance chooser shows entire authorized admin course scope');await P1.getByRole('searchbox',{name:'חיפוש חניך חסר'}).fill('לאקיים123');assert.deepEqual(await visibleRoster(),[],'attendance search hides unmatched rows');await P1.getByRole('searchbox',{name:'חיפוש חניך חסר'}).fill('');assert.deepEqual(await visibleRoster(),attendanceIds);await P1.fill('#x_event_date','2090-02-06');await P1.selectOption('#x_activity_type_id',{index:1});await P1.waitForFunction(()=>document.getElementById('eventDraftStatus')?.textContent.includes('טיוטה נשמרה בשרת'));
    await P1.goto(BASE+'/#/d/marches/0');await P1.waitForFunction(()=>document.getElementById('eventDraftStatus')?.textContent.includes('טיוטה שוחזרה'));assert.equal(await P1.inputValue('#x_location'),loc);assert.equal(await P1.inputValue('#x_scope'),'team:'+team.id);assert.equal(await box.isChecked(),true);await P1.reload();await P1.waitForFunction(()=>document.getElementById('eventDraftStatus')?.textContent.includes('טיוטה שוחזרה'));assert.equal(await box.isChecked(),true);
    let committed=0;await P1.route('**/api',async route=>{const q=route.request();if(q.method()==='POST'&&/"marches\.create"/.test(q.postData()||'')){const r=await route.fetch();if(r.status()===200)committed++;return route.fulfill({status:502,contentType:'text/html',body:'lost reply'});}return route.continue();});await P1.locator('form button[type=submit]').click();await P1.waitForFunction(()=>document.getElementById('eventDraftStatus')?.textContent.includes('האישור לא הושלם'));assert.equal(committed,1);await P1.unroute('**/api');assert.equal((await marches()).data.filter(m=>m.location===loc).length,1);
    await P1.reload();await P1.waitForFunction(()=>document.getElementById('eventDraftStatus')?.textContent.includes('תוצאת האישור הקודם לא ודאית'));assert.equal(await P1.locator('#x_location').isDisabled(),true);await P1.locator('form button[type=submit]').click();await P1.waitForURL(/#\/d\/marches$/);const final=(await marches()).data.filter(m=>m.location===loc);assert.equal(final.length,1);const detail=await P1.evaluate(([c,id])=>window.appClient.api('marches.list',{courseId:c,opts:{marchId:id,includeRoster:true}}),[cid,final[0].id]);assert.ok(detail.ok,JSON.stringify(detail));assert.equal(detail.data.length,1);assert.equal(detail.data[0].id,final[0].id);assert.ok(Array.isArray(detail.data[0].roster));assert.deepEqual(detail.data[0].roster.map(x=>x.soldier_id).sort(),eligible.map(x=>x.id).sort());assert.deepEqual(detail.data[0].roster.filter(x=>!x.present).map(x=>x.soldier_id),[eligible[0].id]);
    await P1.goto(BASE+'/#/d/attendance/0');await P1.waitForFunction(()=>document.getElementById('eventDraftStatus')?.textContent.includes('טיוטה שוחזרה'));assert.equal(await P1.inputValue('#x_event_date'),'2090-02-06');await P1.click('#eventDraftDiscard');await P1.locator('dialog[open]').getByRole('button',{name:'ביטול טיוטה',exact:true}).click();await P1.waitForFunction(()=>document.getElementById('eventDraftStatus')?.textContent.includes('טיוטות נשמרות אוטומטית'));assert.equal(await P1.inputValue('#x_event_date'),'');
  });
  await T('B9 qualification drafts: separate qualifications, restore, confirmed lost reply, exact history and discard',async()=>{
    await ready(P1);const cid=await P1.evaluate(()=>window.__app.state.course.id), roster=(await P1.evaluate(c=>window.appClient.api('soldiers.list',{courseId:c}),cid)).data, sid=roster.find(x=>x.active).id;
    async function define(n){const r=await P1.evaluate(([c,s,n])=>window.appClient.api('qual.define',{courseId:c,data:{name:n,completion_terms:'Synthetic test only',scope_type:'individual',soldier_ids:[s]}}),[cid,sid,'Synthetic draft qualification '+stamp+' '+n]);assert.ok(r.ok,JSON.stringify(r));return r.data.qualification.id;}
    async function assignment(q){const r=await P1.evaluate(([c,q])=>window.appClient.api('qual.assignments',{courseId:c,opts:{qualificationId:q}}),[cid,q]);assert.ok(r.ok,JSON.stringify(r));assert.equal(r.data.length,1);return r.data[0];}
    const q1=await define(1),q2=await define(2),a1=await assignment(q1),a2=await assignment(q2);
    const box=a=>P1.locator('#bq_'+a.id), status=t=>P1.waitForFunction(t=>document.getElementById('bqDraftStatus')?.textContent.includes(t),t);
    async function open(q){await P1.goto(BASE+'/#/d/qual/0');await P1.waitForFunction(q=>[...document.querySelectorAll('#bqQ option')].some(o=>o.value===q),q);await P1.selectOption('#bqQ',q);}
    async function approve(){await P1.click('#bqGo');await P1.locator('dialog[open]').getByRole('button',{name:'אישור',exact:true}).click();}
    await open(q1);await status('טיוטות נשמרות אוטומטית');await P1.selectOption('#bqS','completed');await P1.fill('#bqD','2090-02-10');await box(a1).check();await status('טיוטה נשמרה בשרת');assert.deepEqual(await assignment(q1),a1);for(const width of [320,390,768]){await P1.setViewportSize({width,height:844});assert.ok(await P1.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'qualification width '+width);}await P1.setViewportSize({width:390,height:844});
    await P1.selectOption('#bqQ',q2);await status('טיוטות נשמרות אוטומטית');assert.equal(await box(a2).isChecked(),false);await box(a2).check();await status('טיוטה נשמרה בשרת');
    await P1.selectOption('#bqQ',q1);await status('טיוטה שוחזרה');assert.equal(await box(a1).isChecked(),true);assert.equal(await P1.inputValue('#bqD'),'2090-02-10');
    await P1.reload();await P1.waitForFunction(q=>[...document.querySelectorAll('#bqQ option')].some(o=>o.value===q),q1);await P1.selectOption('#bqQ',q1);await status('טיוטה שוחזרה');
    let writes=0;await P1.route('**/api',async route=>{const q=route.request(),p=q.postData()||'';if(q.method()==='POST'&&p.includes('"qual.update"')){const r=await route.fetch();assert.equal(r.status(),200);const body=await r.json();assert.ok(body.ok,JSON.stringify(body));writes++;return route.fulfill({status:502,contentType:'text/html',body:'lost reply'});}if(writes&&p.includes('"qual.assignments"'))return route.fulfill({status:502,contentType:'text/html',body:'lost readback'});return route.continue();});
    await approve();await status('האישור טרם הושלם');assert.equal(writes,1);await P1.unroute('**/api');const committed=await assignment(q1);assert.equal(committed.status,'completed');assert.equal(committed.completion_date,'2090-02-10');assert.equal(committed.history.length,a1.history.length+1);
    await P1.reload();await P1.waitForFunction(q=>[...document.querySelectorAll('#bqQ option')].some(o=>o.value===q),q1);await P1.selectOption('#bqQ',q1);await status('תוצאת האישור הקודם');assert.equal(await P1.locator('#bqS').isDisabled(),true);
    let retryWrites=0;await P1.route('**/api',async route=>{if((route.request().postData()||'').includes('"qual.update"'))retryWrites++;return route.continue();});
    await approve();await P1.waitForFunction(()=>document.querySelector('#bqMsg .msg.ok')?.textContent.includes('אומתו 1'));await P1.unroute('**/api');assert.equal(retryWrites,0);assert.deepEqual(await assignment(q1),committed);
    await P1.selectOption('#bqQ',q2);await status('טיוטה שוחזרה');assert.equal(await box(a2).isChecked(),true);await P1.click('#bqDiscard');await P1.locator('dialog[open]').getByRole('button',{name:'ביטול טיוטה',exact:true}).click();await status('טיוטות נשמרות אוטומטית');assert.equal(await box(a2).isChecked(),false);assert.deepEqual(await assignment(q2),a2);
  });
  await T('B9 personal result drafts: four independent form routes, soldier lock, reload, stable exam retry and canonical readiness option',async()=>{
    await ready(P1);const cid=await P1.evaluate(()=>window.__app.state.course.id), roster=(await P1.evaluate(c=>window.appClient.api('soldiers.list',{courseId:c}),cid)).data,sid=roster.find(x=>x.active).id;
    const d=await P1.evaluate(([c,n])=>window.appClient.api('exams.defCreate',{courseId:c,data:{name:n}}),[cid,'Synthetic personal draft '+stamp]);assert.ok(d.ok,JSON.stringify(d));const exam=d.data.id;
    const status=t=>P1.waitForFunction(t=>document.getElementById('eventDraftStatus')?.textContent.includes(t),t);
    async function open(dom,idx,t='בחרו חניך'){await P1.goto(BASE+'/#/d/'+dom+'/'+idx);await status(t);}
    async function choose(){await P1.selectOption('#x_soldier_id',sid);assert.ok(await P1.locator('#x_soldier_id').isDisabled());}
    async function discard(){await P1.click('#eventDraftDiscard');await P1.locator('dialog[open]').getByRole('button',{name:'ביטול טיוטה',exact:true}).click();await status('בחרו חניך');assert.equal(await P1.inputValue('#x_soldier_id'),'');}
    const attempts=async()=>{const r=await P1.evaluate(c=>window.appClient.api('exams.attempts',{courseId:c,opts:{}}),cid);assert.ok(r.ok,JSON.stringify(r));return r.data.filter(x=>x.exam_id===exam&&x.soldier_id===sid);};
    await open('exams',2);assert.ok(await P1.locator('#x_score').isDisabled());await choose();await P1.selectOption('#x_exam_id',exam);await P1.selectOption('#x_attempt','A');await P1.fill('#x_attempt_date','2090-03-01');await P1.fill('#x_score','73');await status('טיוטה נשמרה בשרת');assert.equal((await attempts()).length,0);
    await open('nav',1);await choose();await P1.fill('#x_test_date','2090-03-02');await status('טיוטה נשמרה בשרת');
    await open('fitness',1);await choose();await P1.fill('#x_test_date','2090-03-03');await status('טיוטה נשמרה בשרת');
    await open('readiness',1);await choose();await P1.selectOption('#x_status','fit_with_restrictions');await P1.fill('#x_restrictions','Synthetic test only');await P1.fill('#x_start_date','2090-03-04');await status('טיוטה נשמרה בשרת');
    await open('exams',2,'טיוטה שוחזרה');assert.equal(await P1.inputValue('#x_score'),'73');await P1.reload();await status('טיוטה שוחזרה');assert.equal(await P1.inputValue('#x_exam_id'),exam);assert.equal(await P1.inputValue('#x_soldier_id'),sid);
    let requestId='';await P1.route('**/api',async route=>{const q=route.request(),v=q.postData()||'';if(v.includes('"exams.attempt"')){const r=await route.fetch();assert.equal(r.status(),200);const j=await r.json();assert.ok(j.ok,JSON.stringify(j));requestId=JSON.parse(v).args.data.request_id;return route.fulfill({status:502,contentType:'text/html',body:'lost reply'});}return route.continue();});
    await P1.locator('form button[type=submit]').click();await status('האישור לא הושלם');await P1.unroute('**/api');assert.ok(requestId);assert.equal((await attempts()).length,1);
    await P1.reload();await status('תוצאת האישור הקודם');assert.ok(await P1.locator('#x_score').isDisabled());let retryId='';await P1.route('**/api',async route=>{const v=route.request().postData()||'';if(v.includes('"exams.attempt"'))retryId=JSON.parse(v).args.data.request_id;return route.continue();});
    await P1.locator('form button[type=submit]').click();await P1.waitForURL(/#\/d\/exams$/);await P1.unroute('**/api');assert.equal(retryId,requestId);const rows=await attempts();assert.equal(rows.length,1);assert.equal(Number(rows[0].score),73);
    await open('readiness',1,'טיוטה שוחזרה');assert.equal(await P1.inputValue('#x_status'),'fit_with_restrictions');await P1.locator('form button[type=submit]').click();await P1.waitForURL(/#\/d\/readiness$/);const r=await P1.evaluate(c=>window.appClient.api('readiness.list',{courseId:c,opts:{}}),cid);assert.ok(r.ok);assert.ok(r.data.some(x=>x.soldier_id===sid&&x.start_date==='2090-03-04'&&x.status==='fit_with_restrictions'&&x.restrictions==='Synthetic test only'));
    await open('nav',1,'טיוטה שוחזרה');assert.equal(await P1.inputValue('#x_test_date'),'2090-03-02');await discard();
    await open('fitness',1,'טיוטה שוחזרה');assert.equal(await P1.inputValue('#x_test_date'),'2090-03-03');await discard();
  });
  await T('B9c periodic report: real date/area selection, mobile layout, PDF file via audited export',async()=>{
    await P1.goto(BASE+'/#/insight/period');await P1.waitForSelector('#periodFrom');await P1.fill('#periodFrom','2026-01-01');await P1.fill('#periodTo','2026-12-31');await P1.selectOption('#periodBy','team');
    await P1.click('#periodClearAll');await P1.check('#period_navigation');assert.deepEqual(await P1.locator('.period-domains input:checked').evaluateAll(nodes=>nodes.map(n=>n.id)),['period_navigation']);
    await P1.click('#periodLoad');await P1.waitForSelector('#periodPdf',{timeout:30000});assert.ok((await P1.locator('#periodResult').innerText()).includes('ניווט'));
    for(const width of [320,390,768]){await P1.setViewportSize({width,height:844});assert.ok(await P1.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'period report width '+width);}
    const download=P1.waitForEvent('download',{timeout:30000});await P1.click('#periodPdf');const file=await download;assert.ok(file.suggestedFilename().endsWith('.pdf'));const fname=path.join(OUT,'periodic-synthetic.pdf');await file.saveAs(fname);assert.equal(fs.readFileSync(fname).subarray(0,5).toString(),'%PDF-');
    await P1.setViewportSize({width:390,height:844});
  });
  await T('B9d periodic participation: filtered real chart and table, privacy gap, PDF and filter invalidation',async()=>{
    const cid=await P1.evaluate(()=>window.__app.state.course.id), roster=(await P1.evaluate(c=>window.appClient.api('soldiers.list',{courseId:c}),cid)).data.filter(x=>x.active&&x.record_status!=='cancelled');assert.ok(roster.length>=10);
    for(const [month,absent] of [['01',[]],['02',[{soldier_id:roster[0].id}]],['03',[]]]){const r=await P1.evaluate(([cid,month,absent,stamp])=>window.appClient.api('marches.create',{courseId:cid,data:{request_id:'synthetic-period-ui-'+month+'-'+stamp,march_date:'2093-'+month+'-04',scope_type:'course',scope_id:cid,location:'Synthetic only',km_no_stretcher:1,km_stretcher:0,absent}}),[cid,month,absent,stamp]);assert.ok(r.ok,JSON.stringify(r));}
    await P1.goto(BASE+'/#/insight/period');await P1.getByRole('button',{name:'30 ימים אחרונים',exact:true}).click();assert.ok(await P1.inputValue('#periodFrom'));assert.ok(await P1.inputValue('#periodTo'));await P1.fill('#periodFrom','2093-01-01');await P1.fill('#periodTo','2093-03-31');
    await P1.click('#periodSelectAll');assert.equal(await P1.locator('.period-domains input:checked').count(),await P1.locator('.period-domains input').count());
    await P1.click('#periodClearAll');assert.equal(await P1.locator('.period-domains input:checked').count(),0);assert.match(await P1.locator('#periodDomainCount').innerText(),/נבחרו 0 מתוך/);
    await P1.click('#periodLoad');assert.match(await P1.locator('#periodError').innerText(),/תחום אחד לפחות/);assert.equal(await P1.locator('#periodPdf').count(),0);
    await P1.check('#period_marches');assert.deepEqual(await P1.locator('.period-domains input:checked').evaluateAll(nodes=>nodes.map(n=>n.id)),['period_marches']);assert.match(await P1.locator('#periodDomainCount').innerText(),/נבחרו 1 מתוך/);
    await P1.click('#periodLoad');await P1.waitForSelector('#periodPdf',{timeout:30000});const trend=P1.locator('[data-period-trend="marches"]');assert.equal(await trend.locator('circle[data-period]').count(),2);assert.equal(await trend.locator('line.period-line').count(),0,'no line across suppressed month');assert.ok(!(await trend.innerText()).includes('2093-02'));assert.match(await trend.innerText(),/100%/);assert.equal(await P1.locator('[data-period-trend="navigation"]').count(),0,'unselected domain absent');
    await trend.locator('summary').click();const rows=trend.locator('tbody tr');assert.equal(await rows.count(),2);for(let i=0;i<2;i++){const values=await rows.nth(i).locator('td').allTextContents();assert.deepEqual(values,[i?'2093-03':'2093-01','100%',String(roster.length),String(roster.length)]);}
    const cmp=P1.locator('[data-period-comparison="marches"]');assert.ok(await cmp.count());await cmp.locator('summary').click();assert.ok((await cmp.locator('tbody').innerText()).includes('100%'));
    for(const width of [320,390,768]){await P1.setViewportSize({width,height:844});assert.ok(await P1.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'participation report width '+width);}
    const dl=P1.waitForEvent('download',{timeout:30000});await P1.click('#periodPdf');const file=await dl;const fname=path.join(OUT,'participation-synthetic.pdf');await file.saveAs(fname);assert.equal(fs.readFileSync(fname).subarray(0,5).toString(),'%PDF-');
    await P1.selectOption('#periodBy','department');assert.equal(await P1.locator('#periodPdf').count(),0,'changed filters immediately invalidate old export');assert.equal(await P1.locator('[data-period-trend]').count(),0);await P1.click('#periodLoad');await P1.waitForSelector('#periodPdf',{timeout:30000});assert.ok((await P1.locator('[data-period-comparison="marches"]').innerText()).includes('מחלקה'));await P1.setViewportSize({width:390,height:844});await P1.fill('#periodTo','2093-03-30');assert.equal(await P1.locator('#periodPdf').count(),0,'date edit invalidates old export immediately');
  });
  await T('B9e OWNER acceptance: shared intake, four independently scoped commanders, canonical group entry, report and audited PDF',async()=>{await require('./lib/cf_owner_acceptance_browser.js')(browser,P1,BASE,OUT,{fill,ready,doLogin,enrollPage,stamp});});
  await T('B9f Cloudflare preflight displays persisted checks after a real click and reload, never calls unavailable backup a success',async()=>{
    await P1.goto(BASE+'/#/d/backup'); await P1.getByRole('button',{name:'בדיקת מוכנות (Preflight)',exact:true}).waitFor({state:'visible',timeout:30000});
    await P1.getByRole('button',{name:'בדיקת מוכנות (Preflight)',exact:true}).click();
    await P1.getByText('חיבור למסד D1',{exact:true}).waitFor({state:'visible',timeout:30000});
    assert.ok(await P1.getByText('סיכום: INCOMPLETE',{exact:true}).isVisible());
    assert.ok(await P1.getByText('גיבוי עצמאי וייצוא מלא',{exact:true}).isVisible());
    await P1.reload(); await P1.getByText('חיבור למסד D1',{exact:true}).waitFor({state:'visible',timeout:30000});
    assert.ok(await P1.getByText('סיכום: INCOMPLETE',{exact:true}).isVisible());
  });
  await T('B9g radar labels stay inside chart and clear of value cards at phone widths',async()=>{
    await P1.goto(BASE+'/#/insight/course');
    await P1.waitForSelector('#ciStrengthRadar .ci-radar-label',{timeout:30000});
    await P1.waitForSelector('#ciAttendanceRadar .ci-radar-label',{timeout:30000});
    await P1.evaluate(()=>document.fonts.ready);
    for(const width of [320,390,414,768]){
      await P1.setViewportSize({width,height:844});
      const evidence=await P1.evaluate(()=>['ciStrengthRadar','ciAttendanceRadar'].map(id=>{
        const card=document.getElementById(id),b=card.querySelector('svg').getBoundingClientRect(),v=card.querySelector('.ci-radar-values').getBoundingClientRect();
        return Array.from(card.querySelectorAll('text.ci-radar-label')).map(x=>{const t=x.getBoundingClientRect();return {label:x.textContent,inside:t.top>=b.top-0.5&&t.bottom<=b.bottom+0.5&&t.left>=b.left-0.5&&t.right<=b.right+0.5,clear:t.bottom<=v.top-4};});
      }));
      assert.ok(evidence.flat().every(x=>x.inside&&x.clear),JSON.stringify({width,evidence}));
      assert.ok(await P1.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'radar width '+width);
    }
    await P1.setViewportSize({width:390,height:844});
  });
  await T('B9h manual Maslul fitness group entry restores its own draft and verifies time and score from the server',async()=>{
    await ready(P1);const cid=await P1.evaluate(()=>window.__app.state.course.id),date='2099-05-08';
    const person=(await P1.evaluate(c=>window.appClient.api('soldiers.list',{courseId:c}),cid)).data.find(x=>x.active);
    await P1.goto(BASE+'/#/d/fitness');await P1.getByRole('button',{name:/בוחן מסלול — הזנה קבוצתית/}).click();
    await P1.waitForFunction(()=>document.querySelector('#beDraftStatus')?.textContent.includes('טיוטות נשמרות אוטומטית'));
    await P1.fill('#be_test_date',date);
    const duration='#be_'+person.id+'_duration',score='#be_'+person.id+'_score';
    await P1.fill(duration,'12:30');await P1.fill(score,'86');
    await P1.waitForFunction(()=>document.querySelector('#beDraftStatus')?.textContent.includes('טיוטה נשמרה בשרת'));
    await P1.reload();await P1.waitForFunction(()=>document.querySelector('#beDraftStatus')?.textContent.includes('טיוטה שוחזרה'));
    assert.equal(await P1.inputValue(duration),'12:30');assert.equal(await P1.inputValue(score),'86');
    await P1.click('#beSave');await P1.waitForSelector('#beResult.msg.ok',{timeout:30000});
    const after=await P1.evaluate(c=>window.appClient.api('fitness.list',{courseId:c,opts:{test_kind:'maslul_manual'}}),cid);
    const row=after.data.find(x=>x.test_date===date&&x.soldier_id===person.id);assert.ok(row);assert.equal(row.duration,'12:30');assert.equal(row.score,86);
    await P1.goto(BASE+'/#/d/fitness');await P1.waitForFunction(()=>document.body.textContent.includes('12:30')&&document.body.textContent.includes('86'));
  });
  await T('B9i paired fitness: hide a small cohort, compute best of each test, render verified score at phone widths after reload',async()=>{
    await ready(P1);const cid=await P1.evaluate(()=>window.__app.state.course.id);
    const api=(m,a)=>P1.evaluate(([m,a])=>window.appClient.api(m,a,'fresh'),[m,a]);
    const valid=r=>{assert.ok(r.ok,JSON.stringify(r).slice(0,300));return r.data;};
    const roster=valid(await api('soldiers.list',{courseId:cid,opts:{}})).filter(s=>s.active&&s.record_status!=='cancelled');
    assert.ok(roster.length>=10);
    const existing=valid(await api('fitness.list',{courseId:cid,opts:{test_kind:'maslul_manual'}}));
    const first=roster.find(s=>existing.some(r=>r.soldier_id===s.id&&r.test_date==='2099-05-08'));
    assert.ok(first,'B9h persisted record');const cohort=roster.filter(s=>s.team_id===first.team_id).slice(0,5);
    assert.equal(cohort.length,5);
    const type=valid(await api('fitness.types',{courseId:cid})).find(t=>t.selectable&&!t.is_opening);assert.ok(type);
    const overview=()=>api('dash.overview',{courseId:cid,opts:{includeAttendanceProfile:true}}).then(valid);
    const saveRegular=async(s,i,date,trap)=>{
      const request_id='paired-r-'+stamp+'-'+i+'-'+date;
      valid(await api('fitness.create',{courseId:cid,data:{request_id,soldier_id:s.id,test_type_id:type.id,test_date:date,pullups:12,parallel_bars:15,trap_bar:trap,run150x2:'00:50',run3km:'13:00'},idem_:request_id}));
    };
    const saveManual=async(s,i,date,score)=>{
      const request_id='paired-m-'+stamp+'-'+i+'-'+date;
      valid(await api('fitness.create',{courseId:cid,data:{request_id,soldier_id:s.id,test_kind:'maslul_manual',test_date:date,duration:'12:30',score},idem_:request_id}));
    };
    for(const [i,s] of cohort.entries()){
      await saveRegular(s,i,'2099-05-09',8);
      await saveManual(s,i,'2099-05-09',90+i);
      if(i===0){
        const small=(await overview()).fitness_index;
        assert.equal(small.mean,null);assert.equal(small.suppressed,true,'one paired result cannot be published');
      }
      // A newer lower result must not replace the best of either test.
      await saveRegular(s,i,'2099-05-10',6);
      await saveManual(s,i,'2099-05-10',60+i);
    }
    const regular=valid(await api('fitness.list',{courseId:cid,opts:{}}));
    const manual=valid(await api('fitness.list',{courseId:cid,opts:{test_kind:'maslul_manual'}}));
    const scores=(rows,key,s)=>rows.filter(r=>r.soldier_id===s.id&&r.record_status!=='cancelled'&&r[key]!==null&&r[key]!==''&&Number.isFinite(Number(r[key]))).map(r=>Number(r[key]));
    const paired=roster.map(s=>[scores(regular,'weighted_score',s),scores(manual,'score',s)]).filter(([r,m])=>r.length&&m.length);
    assert.equal(paired.length,5,'only the five synthetic paired trainees contribute');
    assert.ok(paired.every(([r,m])=>r.length>=2&&m.length>=2&&Math.max(...m)>=90),'independent attempts persisted');
    const expected=paired.reduce((sum,[r,m])=>sum+(Math.max(...r)+Math.max(...m))/2,0)/paired.length;
    const actual=(await overview()).fitness_index;assert.ok(Math.abs(actual.mean-expected)<1e-9);assert.deepEqual(Object.keys(actual).sort(),['mean','mean_display']);
    await P1.goto(BASE+'/#/insight/course');
    const value=P1.locator('#ciStrengthRadar .ci-radar-value').filter({hasText:'כושר'}).locator('strong');
    await value.waitFor({state:'visible',timeout:30000});
    const rounded=String(Math.round(expected*10)/10);assert.equal(await value.innerText(),rounded);
    for(const width of [320,390,414,768]){
      await P1.setViewportSize({width,height:844});
      assert.ok(await P1.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'paired fitness chart width '+width);
      assert.equal(await value.innerText(),rounded);
    }
    await P1.setViewportSize({width:390,height:844});await P1.reload();await value.waitFor({state:'visible',timeout:30000});
    assert.equal(await value.innerText(),rounded,'score survives reload');
  });
  await T('B10 no page errors were thrown in either phone', async () => { assert.deepEqual(errs, [], JSON.stringify(errs).slice(0, 600)); });
  await browser.close(); if (local) await local.close(); console.log('CF BROWSER E2E (Chromium, mobile viewports, isolated contexts) TOTAL pass=' + pass + ' fail=' + fail); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(2); });
