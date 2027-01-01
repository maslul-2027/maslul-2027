// Owner data safety across upgrade AND rollback (synthetic, public demo build).
// The owner's demo state lives in the browser (localStorage, origin-scoped). This proves that serving the candidate build instead of the live baseline (and then rolling back) keeps that state:
//   baseline (default 7a81b07, the live demo) → owner enters data → server switches to the candidate build → data still there and editable → server switches back to the baseline → data still there.
// Usage: node scripts/e2e_upgrade_rollback_data.js [baselineRef=7a81b07] [candidateDir=preview]
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), assert = require('assert/strict'); const { chromium } = require('playwright');
const ref = process.argv[2] || '7a81b07', cand = path.resolve(process.argv[3] || 'preview'), M = { '.html': 'text/html;charset=utf-8', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-')); const arch = cp.spawnSync('sh', ['-c', 'git archive ' + ref + ' preview | tar -x -C ' + tmp], { encoding: 'utf8' }); if (arch.status !== 0) { console.log('FAIL cannot read baseline ' + ref + ' (need full history: fetch-depth 0): ' + arch.stderr.slice(0, 200)); process.exit(1); }
const base = path.join(tmp, 'preview'); let dir = base;
const srv = http.createServer((q, r) => { const u = q.url.split('?')[0], f = path.join(dir, u === '/' ? 'index.html' : u); if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(''); } r.setHeader('content-type', M[path.extname(f)] || 'application/octet-stream'); r.setHeader('cache-control', 'no-store'); r.end(fs.readFileSync(f)); });
let pass = 0, fail = 0; const t = async (n, f) => { try { await f(); pass++; console.log('PASS', n); } catch (e) { fail++; console.log('FAIL', n, String(e.message).split('\n').slice(0, 3).join(' | ')); } };
(async () => {
  await new Promise(r => srv.listen(0, r)); const url = 'http://127.0.0.1:' + srv.address().port + '/', b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 390, height: 780 } }), p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  const ready = () => p.waitForFunction(() => window.__app && window.__app.state && window.__app.state.course), API = (m, a) => p.evaluate(([m, a]) => window.__app.api(m, a), [m, a]), load = async d => { dir = d; await p.goto(url); await p.reload(); await ready(); };
  let cid, mid;
  await t('baseline ' + ref + ' served: owner enters data (a march with its roster)', async () => { await load(base); cid = await p.evaluate(() => window.__app.state.course.id); const r = await API('marches.create', { courseId: cid, data: { request_id: 'rb-1', march_date: '2026-12-11', location: 'מסע-שחזור', km_no_stretcher: 4, km_stretcher: 0 } }); assert.ok(r.ok, JSON.stringify(r)); mid = r.data.march.id; const ro = (await API('marches.list', { courseId: cid, opts: { marchId: mid, includeRoster: true } })).data[0].roster; assert.ok(ro.length > 2); });
  await t('same storage key and explicitly reviewed additive v3→v5 schema only (no removal, rename or unrelated column changes)', async () => {
    const key = f => (/var KEY='([^']+)'/.exec(fs.readFileSync(f, 'utf8')) || [])[1];
    assert.ok(key(path.join(base, 'engine.js')), 'baseline storage key must be present');
    assert.equal(key(path.join(base, 'engine.js')), key(path.join(cand, 'engine.js')));
    const schema = f => {
      const t = fs.readFileSync(f, 'utf8'), i = t.indexOf('const TABLES = {'), j = t.indexOf('\\n};', i), v = /SCHEMA_VERSION:\s*(\d+)/.exec(t);
      assert.ok(i > 0 && j > i && v, 'cannot read the data schema from ' + f);
      return { version: Number(v[1]), lines: t.slice(i, j).split('\\n') };
    };
    const prev = schema(path.join(base, 'engine.js')), next = schema(path.join(cand, 'engine.js'));
    // Exact allow-list: the original table declarations must be unchanged after reversing only the reviewed marksmanship and manual fitness additions.
    assert.deepEqual([prev.version, next.version], [3, 5]);
    const eventLine = "  MarksmanshipEvents: { store: 'main', kind: 'entity', cols: ['id', 'course_id', 'name', 'event_date', 'notes', 'request_id', 'created_at', 'created_by'], textCols: ['event_date'] },";
    assert.equal(next.lines.filter(x => x === eventLine).length, 1);
    const fitnessLine = "  MaslulFitnessTests: { store: 'main', kind: 'result', cols: ['id','course_id','soldier_id','test_date','duration','score','notes','created_at','created_by'].concat(C_RESULT), textCols:['test_date','duration'] },";
    assert.equal(next.lines.filter(x => x === fitnessLine).length, 1);
    const scoreLine = next.lines.find(x => x.startsWith('  MarksmanshipTests:'));
    assert.ok(scoreLine && scoreLine.includes("'test_date', 'event_id', 'event_name', 'weapon_type'"));
    assert.deepEqual(next.lines.filter(x => x !== eventLine && x !== fitnessLine).map(x => x === scoreLine ? x.replace("'event_id', 'event_name', ", '') : x), prev.lines);
    console.log('INFO reviewed additive schema: one event table, two score references, and one manual fitness result table; all existing declarations identical');
  });
  await t('UPGRADE: candidate build served on the same origin → the owner data is still there, readable and editable', async () => { await load(cand); assert.equal((await API('marches.list', { courseId: cid })).data.filter(x => x.location === 'מסע-שחזור').length, 1); const row = (await API('marches.list', { courseId: cid, opts: { marchId: mid, includeRoster: true } })).data[0].roster.find(x => x.present); const w = await API('record.edit', { table: 'MarchAttendance', id: row.id, patch: { present: false }, reason: 'עריכה אחרי שדרוג' }); assert.equal(w.ok, true, JSON.stringify(w)); assert.equal((await API('marches.list', { courseId: cid, opts: { marchId: mid, includeRoster: true } })).data[0].roster.filter(x => !x.present).length, 1); await p.evaluate(() => { location.hash = '#/d/marches'; }); await p.waitForSelector('#view button.card:has-text("מסע-שחזור")'); });
  await t('ROLLBACK: baseline served again → the march AND the edit made on the candidate are still there and readable', async () => { await load(base); assert.equal((await API('marches.list', { courseId: cid })).data.filter(x => x.location === 'מסע-שחזור').length, 1); assert.equal((await API('marches.list', { courseId: cid, opts: { marchId: mid, includeRoster: true } })).data[0].roster.filter(x => !x.present).length, 1); await p.evaluate(() => { location.hash = '#/d/marches'; }); await p.waitForSelector('#view button.card:has-text("מסע-שחזור")'); });
  await t('FORWARD+BACKWARD data compatibility of the NEW feature: on the candidate the owner runs a gated export (new audit rows); the baseline engine, served on the same data, still lists those rows as plain audit data, reads every core table without error, and only the new routes are unknown to it; the candidate reads the baseline-era audit rows too', async () => {
    await load(cand); const e = await p.evaluate(async (c) => { const a = await window.__app.api('reports.exportAuthorize', { courseId: c, req: { kind: 'navigation', format: 'pdf', scope: 'compat' } }); const d = await window.__app.api('reports.exportComplete', { courseId: c, req: { ticket: a.data.ticket, sha256: 'd'.repeat(64), bytes: 2048, pages: 1 } }); const l = await window.__app.api('audit.list', { courseId: c }); return { a: a.ok, d: d.ok, rows: l.ok ? l.data.filter(x => /^REPORT_EXPORT_/.test(x.action)).length : -1, total: l.ok ? l.data.length : -1 }; }, cid);
    assert.deepEqual([e.a, e.d, e.rows >= 2], [true, true, true], JSON.stringify(e));
    await load(base); const r = await p.evaluate(async (c) => { const out = {}; for (const [m, a] of [['soldiers.list', { courseId: c, opts: {} }], ['nav.list', { courseId: c }], ['exams.attempts', { courseId: c, opts: {} }], ['marches.list', { courseId: c }], ['audit.list', { courseId: c }]]) { const x = await window.__app.api(m, a); out[m] = x.ok; if (m === 'audit.list' && x.ok) out.exportRows = x.data.filter(y => /^REPORT_EXPORT_/.test(y.action)).length; } const nx = await window.__app.api('reports.exportAuthorize', { courseId: c, req: { kind: 'navigation', format: 'pdf', scope: 'x' } }); out.newRouteOnBaseline = nx.ok; return out; }, cid);
    assert.ok(r['soldiers.list'] && r['nav.list'] && r['exams.attempts'] && r['marches.list'] && r['audit.list'], JSON.stringify(r)); assert.ok(r.exportRows >= 2, 'the baseline still lists the new audit rows: ' + JSON.stringify(r)); assert.equal(r.newRouteOnBaseline, false, 'the new routes do not exist on the baseline (feature, not data, is what rollback removes)');
    await load(cand); const f = await p.evaluate(async (c) => { const x = await window.__app.api('audit.list', { courseId: c }); return x.ok && x.data.length > 0; }, cid); assert.equal(f, true); });
  await t('marksmanship event and zero score survive candidate → baseline → candidate, with baseline-era data still writable', async () => {
    await load(cand);
    const soldiers = await API('soldiers.list', { courseId: cid, opts: {} }); assert.ok(soldiers.ok && soldiers.data.length);
    const sid = soldiers.data[0].id, eventDate = '2030-01-02', name = 'אירוע בדיקת תאימות';
    const ev = await API('mk.create', { courseId: cid, mode: 'event', data: { request_id: 'rb-mk-event', name, event_date: eventDate, notes: 'synthetic rollback check' } });
    assert.ok(ev.ok, JSON.stringify(ev)); const eid = ev.data.record.id;
    const sc = await API('mk.create', { courseId: cid, data: { request_id: 'rb-mk-score', event_id: eid, soldier_id: sid, examiner_score: 0 } });
    assert.ok(sc.ok, JSON.stringify(sc)); const rid = sc.data.record.id;
    const checkCandidate = async () => {
      const events = await API('mk.list', { courseId: cid, opts: { events: true } });
      assert.ok(events.ok); assert.deepEqual(events.data.filter(e => e.id === eid).map(e => [e.name, e.event_date, e.notes]), [[name, eventDate, 'synthetic rollback check']]);
      const scores = await API('mk.list', { courseId: cid, opts: { eventId: eid } });
      assert.ok(scores.ok); assert.deepEqual(scores.data.map(r => [r.id, r.soldier_id, r.event_id, r.event_name, r.test_date, r.examiner_score]), [[rid, sid, eid, name, eventDate, 0]]);
      const card = await API('soldiers.card', { id: sid }); assert.ok(card.ok); assert.equal(card.data.marksmanship.last_range_date, eventDate);
    };
    await checkCandidate();
    await load(base);
    const oldScores = await API('mk.list', { courseId: cid, opts: { soldierId: sid } });
    assert.ok(oldScores.ok); assert.deepEqual(oldScores.data.filter(r => r.id === rid).map(r => [r.test_date, r.examiner_score]), [[eventDate, 0]]);
    const roster = (await API('marches.list', { courseId: cid, opts: { marchId: mid, includeRoster: true } })).data[0].roster;
    const oldRow = roster.find(r => !r.present); assert.ok(oldRow);
    const edit = await API('record.edit', { table: 'MarchAttendance', id: oldRow.id, patch: { present: true }, reason: 'בדיקת כתיבה לאחר שחזור' });
    assert.ok(edit.ok, JSON.stringify(edit));
    await load(cand); await checkCandidate();
    assert.equal((await API('marches.list', { courseId: cid, opts: { marchId: mid, includeRoster: true } })).data[0].roster.filter(r => !r.present).length, 0);
  });
  await t('manual fitness result survives candidate → baseline write → candidate (including zero score)', async () => {
    await load(cand);
    const soldiers = await API('soldiers.list', { courseId: cid, opts: {} }); assert.ok(soldiers.ok && soldiers.data.length);
    const sid = soldiers.data[0].id, testDate = '2030-01-03';
    const created = await API('fitness.create', { courseId: cid, data: { request_id: 'rb-manual-fitness', test_kind: 'maslul_manual', soldier_id: sid, test_date: testDate, duration: '8:35', score: 0 } });
    assert.ok(created.ok, JSON.stringify(created));
    const check = async () => {
      const records = await API('fitness.list', { courseId: cid, opts: { test_kind: 'maslul_manual' } }); assert.ok(records.ok);
      assert.deepEqual(records.data.filter(r => r.soldier_id === sid && r.test_date === testDate).map(r => [r.duration, r.score]), [['8:35', 0]]);
    };
    await check(); await load(base);
    const march = await API('marches.list', { courseId: cid, opts: { marchId: mid, includeRoster: true } }); assert.ok(march.ok);
    const row = march.data[0].roster.find(r => r.present); assert.ok(row);
    const edit = await API('record.edit', { table: 'MarchAttendance', id: row.id, patch: { present: false }, reason: 'בדיקת כתיבה לאחר שחזור כושר' }); assert.ok(edit.ok, JSON.stringify(edit));
    await load(cand); await check();
    const restored = await API('marches.list', { courseId: cid, opts: { marchId: mid, includeRoster: true } }); assert.ok(restored.ok); assert.equal(restored.data[0].roster.find(r => r.id === row.id).present, false);
  });
  await t('no page errors', async () => assert.deepEqual(errs, []));
  console.log('UPGRADE/ROLLBACK DATA E2E pass=' + pass + ' fail=' + fail + ' (baseline ' + ref + ')'); await b.close(); srv.close(); process.exit(fail ? 1 : 0);
})();
