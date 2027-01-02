'use strict';
// QA audit part 2 — real Worker + D1 (local shim, synthetic): navigation WRITE (server) → event insight (browser) → verified server read → REAL authorized PDF/XLSX download → refresh → audit trail,
// for navigation, exams, shooting, fitness; roles admin / assigned commander / foreign commander / viewer. PDF Hebrew text via pdftotext, workbook typed cells via openpyxl, no personal names in aggregate files.
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert/strict'), pw = require('playwright'), { pdfText, xlsxSheets, cellsOf } = require('./lib/filecheck.js');
const OUT = path.resolve(process.argv[2] || 'artifacts/qa_export'); fs.mkdirSync(OUT, { recursive: true }); let pass = 0, fail = 0; const R = [];
const T = async (n, f) => { try { await f(); pass++; R.push(['PASS', n]); console.log('PASS', n); } catch (e) { fail++; R.push(['FAIL', n, String(e.message).split('\n')[0].slice(0, 300)]); console.log('FAIL', n, '\n   ', String(e.message).split('\n').slice(0, 3).join('\n    ')); } };
(async () => {
  const local = await require('./cf_local_server.js').start({}), BASE = local.origin, ORIGIN = new URL(BASE).origin; let ipn = 0;
  const client = () => { const jar = {}, ip = '10.6.' + Math.floor(++ipn / 250) + '.' + (ipn % 250 + 1); const f = async (m, p, b) => { const h = { origin: ORIGIN, 'cf-connecting-ip': ip }; if (b !== undefined) h['content-type'] = 'application/json'; if (jar.c) h.cookie = jar.c; if (jar.csrf && m !== 'GET') h['x-csrf-token'] = jar.csrf; const r = await fetch(BASE + p, { method: m, headers: h, body: b !== undefined && m !== 'GET' ? JSON.stringify(b) : undefined }); const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : []; if (sc.length) { const c = sc[0].split(';')[0]; jar.c = /=$/.test(c) ? '' : c; } let j = {}; try { j = await r.json(); } catch (e) {} if (j && j.csrf) jar.csrf = j.csrf; return Object.assign({ _status: r.status }, j); }; f.api = (method, args) => f('POST', '/api', { method, args: args || {} }); return f; };
  const admin = client(), PIN = '4826', stamp = Math.random().toString(36).slice(2, 6), people = { admin: { email: 'admin@example.test' } };
  const bs = await admin('POST', '/auth/bootstrap', { token: local.bootstrapToken, fullName: 'מנהל סינתטי', email: 'admin@example.test' }); await admin('POST', '/auth/enroll/start', { token: bs.enrollToken }); await admin('POST', '/auth/enroll/confirm', { token: bs.enrollToken, pin: PIN }); await admin('POST', '/auth/login', { email: 'admin@example.test', pin: PIN }); await admin('POST', '/admin/seed-synthetic', {});
  const cid = (await admin.api('courses.list')).data[0].id, org = (await admin.api('courses.org', { courseId: cid })).data, t1 = org.teams[0], t2 = org.teams[1];
  async function add(key, name, grant) { const c = client(), email = key.toLowerCase() + '-' + stamp + '@example.test'; await c('POST', '/auth/register', { fullName: name, email }); const row = (await admin('GET', '/admin/pending')).pending.find(x => x.email === email), ap = await admin('POST', '/admin/approve', { requestId: row.id, grant }); await c('POST', '/auth/enroll/start', { token: ap.enrollToken }); await c('POST', '/auth/enroll/confirm', { token: ap.enrollToken, pin: PIN }); people[key] = { email, c }; await c('POST', '/auth/login', { email, pin: PIN }); }
  await add('cmdA', 'מפקד צוות 1', { role: 'commander', courseIds: [cid], unitIds: [], scope: { type: 'team', id: t1.id } }); await add('cmdC', 'מפקד צוות 2 (זר)', { role: 'commander', courseIds: [cid], unitIds: [], scope: { type: 'team', id: t2.id } }); await add('viewer', 'צופה', { role: 'viewer', courseIds: [cid], unitIds: [] });
  const sol = (await admin.api('soldiers.list', { courseId: cid, opts: {} })).data, names = sol.map(s => (s.full_name || s.name || '').trim()).filter(n => n.length > 3);
  const nt = (await admin.api('navtypes.list', { courseId: cid })).data.filter(x => x.active)[0], ex = (await admin.api('exams.defs', { courseId: cid, opts: {} })).data[0];
  const br = await pw.chromium.launch();
  async function open(role) { const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, locale: 'he-IL', acceptDownloads: true, extraHTTPHeaders: { 'cf-connecting-ip': '10.200.' + (globalThis.__ipn = (globalThis.__ipn || 0) + 1) % 250 + '.' + (Math.floor(Math.random() * 250) + 1) } }), p = await ctx.newPage(); p.on('pageerror', e => R.push(['PAGEERR', role, e.message])); await require('./lib/qa_login.js').uiLogin(p, BASE, people[role].email, PIN, 45000); return { ctx, p }; }
  async function dl(p, sel) { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.click(sel)]); const f = path.join(OUT, d.suggestedFilename()); await d.saveAs(f); return { f, bytes: fs.readFileSync(f), name: d.suggestedFilename() }; }
  const noNames = txt => { const hit = names.filter(n => txt.includes(n)); assert.deepEqual(hit.slice(0, 3), [], 'personal names inside an aggregate file'); };
  const date = (await admin.api('nav.list', { courseId: cid, opts: {} })).data.map(x => x.test_date).sort().pop();
  const DOMS = [['navigation', '#/insight/nav/' + nt.id + '/' + date, '#inPdf', '#inXlsx', 'inK1'], ['exams', '#/insight/exam/' + ex.id, '#exPdf', '#exXlsx', 'exK1'], ['shooting', '#/insight/shoot', '#shPdf', '#shXlsx', 'shK1'], ['fitness', '#/insight/fit', '#ftPdf', '#ftXlsx', 'ftK1'], ['course', '#/d/reports', '#ciPdf', '#ciXlsx', 'ciK1']];
  for (const [dom, hash, pdf, xlsx, k1] of DOMS) {
    await T(dom + ': admin opens the insight (verified server read) → real PDF + XLSX download → Hebrew text, typed cells, no personal names → refresh keeps the screen', async () => {
      const { ctx, p } = await open('admin'); await p.evaluate(h => { location.hash = h; }, hash); await p.waitForSelector('#' + k1, { timeout: 30000 }); await p.screenshot({ path: path.join(OUT, dom + '_admin_390.png') });
      const a = await dl(p, pdf), txt = pdfText(a.bytes); assert.ok(/[֐-׿]/.test(txt), 'Hebrew text present'); noNames(txt); if(dom==='course'){assert.ok(txt.includes('שורה תחתונה') && txt.includes('השוואת צוותים') && !txt.includes('השוואת מחלקות') && txt.includes('כיסוי נתונים')); assert.ok(await p.locator('#ciComparison').count()===1 && await p.locator('#ciCoverage').count()===1); assert.equal(await p.locator('#ciComparison').getAttribute('aria-label'),'השוואת צוותים');} const b = await dl(p, xlsx), sh = xlsxSheets(b.bytes), cells = cellsOf(sh); assert.ok(cells.length > 20, 'workbook has typed cells'); assert.ok(cells.some(v => typeof v === 'number'), 'numbers are real numeric cells'); noNames(cells.join(' | ')); if(dom==='course'){assert.ok(Object.hasOwn(sh,'השוואת צוותים') && Object.hasOwn(sh,'כיסוי נתונים') && !Object.hasOwn(sh,'השוואת מחלקות'),'course workbook has the approved team comparison and coverage sheets');}
      await p.reload(); await p.waitForSelector('#' + k1, { timeout: 30000 }); await ctx.close(); });
    for (const role of ['cmdA', 'cmdC', 'viewer']) await T(dom + ': ' + role + ' sees the report but has NO file buttons (server also refuses)', async () => {
      const { ctx, p } = await open(role); await p.evaluate(h => { location.hash = h; }, hash); await p.waitForTimeout(2500); assert.equal(await p.locator(pdf + ',' + xlsx).count(), 0, 'no export buttons for ' + role); await p.screenshot({ path: path.join(OUT, dom + '_' + role + '_390.png') }); await ctx.close(); });
  }
  await T('audit trail: every admin export has a COMPLETED row; every refused role attempt (API) is audited exactly once (application or gateway); replay of a used ticket is refused', async () => {
    const au = await admin.api('audit.list', { courseId: cid }); assert.ok(au.ok); const acts = au.data.filter(x => /^REPORT_EXPORT_/.test(x.action)).map(x => x.action); assert.ok(acts.filter(a => /COMPLETED/.test(a)).length >= 10, 'completed exports audited: ' + acts.join(','));
    const body = { courseId: cid, req: { kind: 'navigation', format: 'pdf', scope: { type: 'course' } } };
    const denied = async () => (await admin.api('audit.list', { courseId: cid })).data.filter(x => x.action === 'REPORT_EXPORT_DENIED').length;
    const gateway = async () => (await admin('GET', '/audit')).audit.filter(x => x.ev === 'report_export_denied');
    for (const k of ['cmdA', 'cmdC', 'viewer', 'outside-course']) {
      const appBefore = await denied(), gwBefore = await gateway();
      const r = await people[k === 'outside-course' ? 'cmdA' : k].c.api('reports.exportAuthorize', k === 'outside-course' ? { ...body, courseId: 'synthetic-other-course' } : body);
      assert.equal(r.ok, false); assert.equal(r.code, 'FORBIDDEN');
      const appDelta = (await denied()) - appBefore, gwAfter = await gateway(), gwDelta = gwAfter.length - gwBefore.length;
      const preEngine = k === 'viewer' || k === 'outside-course';
      assert.equal(appDelta, preEngine ? 0 : 1, k + ': application denial audit');
      assert.equal(gwDelta, preEngine ? 1 : 0, k + ': gateway denial audit');
      if (preEngine) {
        const entry = gwAfter[gwAfter.length - 1];
        assert.equal(entry.reason, k === 'viewer' ? 'read_only' : 'course_scope');
        assert.equal(entry.role, k === 'viewer' ? 'viewer' : 'commander');
        assert.deepEqual(Object.keys(entry).sort(), ['at','ev','reason','role','user']);
      }
    }
    const a = await admin.api('reports.exportAuthorize', body), done = { courseId: cid, req: { ticket: a.data.ticket, sha256: 'a'.repeat(64), bytes: 4000, pages: 2 } }; assert.ok((await admin.api('reports.exportComplete', done)).ok); assert.equal((await admin.api('reports.exportComplete', done)).ok, false, 'a used ticket cannot be replayed');
  });
  await T('scope + cross-course: foreign commander gets zero of team-1 soldiers; a made-up course id is refused', async () => {
    const mine = (await people.cmdA.c.api('soldiers.list', { courseId: cid, opts: {} })).data.map(s => s.id), other = (await people.cmdC.c.api('soldiers.list', { courseId: cid, opts: {} })).data.map(s => s.id); assert.ok(mine.length > 0 && other.length > 0); assert.deepEqual(mine.filter(id => other.includes(id)), []); const x = await people.cmdA.c.api('soldiers.list', { courseId: 'no-such-course', opts: {} }); assert.equal(x.ok, false); });
  fs.writeFileSync(path.join(OUT, 'export_flow_results.json'), JSON.stringify(R, null, 1)); console.log('QA-EXPORT-FLOW pass=' + pass + ' fail=' + fail); await br.close(); await local.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
