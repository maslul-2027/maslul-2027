'use strict';
const fs = require('fs');
// Cloudflare Free shared-TEST: end-to-end through the REAL Worker code (fetch handler) with the REAL engine and a REAL SQL database.
//   default       : Worker called in-process, D1 = node:sqlite shim (tests/lib/d1_shim.js)           -> `node tests/cf_worker.js`
//   CF_BASE_URL=… : the same assertions over HTTP against `wrangler dev` (workerd + local D1), see .github/workflows/cloudflare-free-test.yml
// Two/three independent authenticated sessions (own cookie jars, own TOTP devices) read ONE database. SYNTHETIC DATA ONLY. No account, no network to Cloudflare.
const assert = require('assert/strict'), path = require('path'), { pathToFileURL } = require('url');
if (!process.env.CF_BASE_URL) require('child_process').spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'build_cf_worker.js')], { stdio: 'ignore' });   // generated engine + seed (gitignored build output) are always rebuilt from src/*.gs
const SRC = path.join(__dirname, '..', 'cloudflare', 'free-shared-test', 'src'), imp = f => import(pathToFileURL(path.join(SRC, f)).href);
const HTTP = process.env.CF_BASE_URL || '', BOOT = process.env.CF_BOOTSTRAP_TOKEN || 'test-bootstrap-token-0123456789abcdef', SECRET = 'test-app-secret-0123456789abcdef0123456789abcdef';
let pass = 0, fail = 0; const T = async (n, f) => { try { await f(); pass++; console.log('PASS', n); } catch (e) { fail++; console.log('FAIL', n, '\n   ', String(e.stack || e.message).split("\n").slice(0, 9).join('\n    ')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
function unb32(s) { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0, v = 0; const o = []; for (const ch of s) { v = (v << 5) | A.indexOf(ch); bits += 5; if (bits >= 8) { o.push((v >>> (bits - 8)) & 255); bits -= 8; } } return new Uint8Array(o); }
(async () => {
  const U = await imp('util.js'); let W, db, env, BASE, clock = Date.now(), stats = { maxStatements: 0, maxRowsRead: 0, maxRowsWritten: 0, perRoute: {} };
  const nowMs = () => HTTP ? Date.now() : clock;
  if (HTTP) { BASE = HTTP.replace(/\/$/, ''); } else {
    const { D1 } = require('./lib/d1_shim.js'); db = new D1(); env = { DB: db, APP_SECRET: SECRET, BOOTSTRAP_TOKEN: BOOT, INTAKE_SYNTHETIC_TEST: '1' }; W = await imp('worker.js'); BASE = 'https://maslul-test.example.workers.dev';
  }
  const ORIGIN = new URL(BASE).origin; let ipn = 0;
  const doFetch = async (m, p, headers, bodyStr, label) => {
    if (HTTP) { const r = await fetch(BASE + p, { method: m, headers, body: bodyStr, signal: AbortSignal.timeout(25000) }); return { status: r.status, headers: r.headers, text: await r.text() }; }
    db.resetInvocation(); const r = await W.handle(new Request(BASE + p, { method: m, headers, body: bodyStr }), env, nowMs), text = await r.text(), inv = db.resetInvocation();
    stats.maxStatements = Math.max(stats.maxStatements, inv.statements); stats.maxRowsRead = Math.max(stats.maxRowsRead, inv.rowsRead); stats.maxRowsWritten = Math.max(stats.maxRowsWritten, inv.rowsWritten);
    const k = label || (m + ' ' + p), o = stats.perRoute[k] || (stats.perRoute[k] = { n: 0, maxStatements: 0, maxRowsRead: 0, maxRowsWritten: 0 }); o.n++; o.maxStatements = Math.max(o.maxStatements, inv.statements); o.maxRowsRead = Math.max(o.maxRowsRead, inv.rowsRead); o.maxRowsWritten = Math.max(o.maxRowsWritten, inv.rowsWritten);
    return { status: r.status, headers: r.headers, text };
  };
  function client() {
    const jar = {}, ip = '10.1.' + Math.floor(++ipn / 250) + '.' + (ipn % 250 + 1);
    const f = async (m, p, b, extra) => { const h = Object.assign({ origin: ORIGIN, 'cf-connecting-ip': ip }, b !== undefined ? { 'content-type': 'application/json' } : {}); if (jar.c) h.cookie = jar.c; if (jar.csrf && m !== 'GET') h['x-csrf-token'] = jar.csrf; Object.assign(h, extra || {});
      const r = await doFetch(m, p, h, b !== undefined && m !== 'GET' ? JSON.stringify(b) : undefined, m === 'POST' && p === '/api' && b ? b.method : null); let j = {}; try { j = JSON.parse(r.text); } catch (e) { j = { raw: r.text.slice(0, 80) }; }
      const sc = r.headers.get('set-cookie'); if (sc) { const c = sc.split(';')[0]; jar.c = /=$/.test(c) ? '' : c; } if (j && j.csrf) jar.csrf = j.csrf; return Object.assign({ _status: r.status, _h: r.headers }, j); };
    f.jar = jar; f.api = (method, args) => f('POST', '/api', { method, args: args || {} }); return f;
  }
  /** TOTP device: picks the next unused 30-s step (login accepts a step once), waiting only when all three drift-window steps are used. */
  const device = () => ({ async code() { return ''; }, async wrong() { return ''; } });   // no authenticator any more (owner decision 25.11.2026: PIN only, synthetic pilot); inert stub
  const admin = client(), anon = client(), people = {};
  async function enroll(c, token, pin) { pin = pin || '4826'; const s = await c('POST', '/auth/enroll/start', { token }); if (!s.ok) return s; const dev = device(), cf = await c('POST', '/auth/enroll/confirm', { token, pin }); s.accessCode = pin; return Object.assign({ dev, start: s, confirm: cf }, cf); }
  async function login(c, p) { return c('POST', '/auth/login', { email: p.email, pin: p.accessCode, code: await p.dev.code() }); }
  async function addPerson(key, name, email, grant) { const c = client(); const r = await c('POST', '/auth/register', { fullName: name, email }); assert.ok(r.ok, JSON.stringify(r)); const pend = (await admin('GET', '/admin/pending')).pending, row = pend.find(x => x.email === email); assert.ok(row, 'pending request visible to admin'); const ap = await admin('POST', '/admin/approve', { requestId: row.id, grant }); assert.ok(ap.ok, JSON.stringify(ap));
    const e = await enroll(c, ap.enrollToken); assert.ok(e.ok, JSON.stringify(e.confirm || e)); const p = { c, email, accessCode: e.start.accessCode, dev: e.dev, id: row.id, name }; people[key] = p; const l = await login(c, p); assert.ok(l.ok, JSON.stringify(l)); return p; }
  let cid, org, t1, t2, A, B, C, V; const stamp = Math.random().toString(36).slice(2, 7);

  await T('S1 fresh database: needs setup; wrong bootstrap token refused; unauthenticated /api refused', async () => {
    assert.equal((await anon('GET', '/auth/status')).needsSetup, true); const bad = await anon('POST', '/auth/bootstrap', { token: 'wrong-wrong-wrong-wrong', fullName: 'מנהל סינתטי', email: 'admin@example.test' }); assert.equal(bad.ok, false); assert.equal(bad._status, 403);
    assert.equal((await anon.api('courses.list'))._status, 401); assert.equal((await anon('GET', '/auth/me'))._status, 401); assert.equal((await anon('GET', '/admin/users'))._status, 401); });
  let adminDev, adminAcc;
  await T('S2 first admin: bootstrap token + enrolment link + PIN; wrong deployment token refused', async () => {
    const b = await admin('POST', '/auth/bootstrap', { token: BOOT, fullName: 'מנהל סינתטי', email: 'admin@example.test' }); assert.ok(b.ok, JSON.stringify(b)); assert.ok(b.enrollToken.length >= 40);
    assert.equal((await anon('POST', '/auth/bootstrap', { token: 'y'.repeat(40), fullName: 'x y', email: 'other@example.test' }))._status, 403, 'wrong deployment token');
    assert.equal((await anon('POST', '/auth/enroll/start', { token: 'nope' }))._status, 400);
    const s = await admin('POST', '/auth/enroll/start', { token: b.enrollToken }); assert.ok(s.ok); assert.equal(s.accessCode, undefined, 'the server no longer generates an access code: the person chooses a 4-digit PIN'); s.accessCode = '4826'; assert.equal(s.totpSecret, undefined, 'no authenticator secret any more'); assert.equal(s.email, 'admin@example.test');
    assert.equal((await admin('POST', '/auth/enroll/confirm', { token: b.enrollToken }))._status, 400, 'no PIN -> the account is not activated');
    assert.equal((await admin('POST', '/auth/login', { email: 'admin@example.test', pin: s.accessCode, code: '123456' }))._status, 401, 'not active before confirmation');
    adminDev = device(); adminAcc = s.accessCode; const c = await admin('POST', '/auth/enroll/confirm', { token: b.enrollToken, pin: s.accessCode }); assert.ok(c.ok, JSON.stringify(c));
    assert.equal((await anon('POST', '/auth/enroll/confirm', { token: b.enrollToken, pin: '4826' }))._status, 400, 'enrolment link is single-use'); });
  await T('S3 login = e-mail + PIN; errors are generic and identical for unknown / wrong PIN; session cookie is __Host-, HttpOnly, Secure, SameSite=Strict', async () => {
    const em = 'admin@example.test', l1 = await admin('POST', '/auth/login', { email: em, pin: '9137', code: await adminDev.code() }); assert.equal(l1._status, 401);
    const l2 = await admin('POST', '/auth/login', { email: em, pin: '9138' }); assert.equal(l2._status, 401); assert.equal(l1.message, l2.message, 'same message for two wrong PINs');
    const l0 = await admin('POST', '/auth/login', { email: 'nobody@example.test', pin: adminAcc, code: '123456' }); assert.equal(l0.message, l1.message, 'unknown account looks the same');
    const code = await adminDev.code(), l3 = await admin('POST', '/auth/login', { email: em, pin: adminAcc, code }); assert.ok(l3.ok, JSON.stringify(l3)); assert.ok(l3.csrf && l3.role === 'admin');
    const sc = l3._h.get('set-cookie'); assert.match(sc, /^__Host-maslul_sid=/); assert.match(sc, /HttpOnly/); assert.match(sc, /Secure/); assert.match(sc, /SameSite=Strict/); assert.match(sc, /Path=\//);
    const again = await client()('POST', '/auth/login', { email: em, pin: adminAcc }); assert.ok(again.ok, 'returning login (second device/session) works with e-mail + PIN'); });
  await T('S4 session rules: CSRF header and exact Origin are required; role in the body is ignored; viewer/unknown/blocked routes denied', async () => {
    const me = await admin('GET', '/auth/me'); assert.equal(me.role, 'admin'); const noCsrf = await admin('POST', '/api', { method: 'courses.list', args: {} }, { 'x-csrf-token': 'x' }); assert.equal(noCsrf._status, 403);
    const badOrigin = await admin('POST', '/api', { method: 'courses.list', args: {} }, { origin: 'https://evil.example' }); assert.equal(badOrigin._status, 403);
    const noOrigin = await doFetch('POST', '/api', { 'content-type': 'application/json', cookie: admin.jar.c, 'x-csrf-token': admin.jar.csrf, 'cf-connecting-ip': '10.9.9.9' }, JSON.stringify({ method: 'courses.list', args: {} })); assert.equal(noOrigin.status, 403);
    assert.equal((await admin.api('nope.nothing'))._status, 403); assert.equal((await admin.api('migration.run'))._status, 403); assert.equal((await admin.api('dash.trends', { courseId: 'x' }))._status, 403); assert.equal((await admin.api('bad method!'))._status, 400); });
  await T('S5 admin loads the synthetic course once (second load refused); engine data is real', async () => {
    const s = await admin('POST', '/admin/seed-synthetic', {}); assert.ok(s.ok, JSON.stringify(s)); assert.equal((await admin('POST', '/admin/seed-synthetic', {}))._status, 409);
    const cl = await admin.api('courses.list'); assert.ok(cl.ok && cl.data.length === 1, JSON.stringify(cl).slice(0, 200)); cid = cl.data[0].id; org = (await admin.api('courses.org', { courseId: cid })).data; t1 = org.teams[0]; t2 = org.teams[1]; assert.ok(t1 && t2);
    const so = await admin.api('soldiers.list', { courseId: cid, opts: {} }); assert.ok(so.ok && so.data.length >= 40); });
  await T('S6 approvals: commander (team 1), second commander (team 1), foreign commander (team 2), viewer; each enrolls and logs in with their own device', async () => {
    A = await addPerson('A', 'מפקד צוות 1 (טלפון א)', 'a-' + stamp + '@example.test', { role: 'commander', courseIds: [cid], unitIds: [], scope: { type: 'team', id: t1.id } });
    B = await addPerson('B', 'מפקד צוות 1 (טלפון ב)', 'b-' + stamp + '@example.test', { role: 'commander', courseIds: [cid], unitIds: [], scope: { type: 'team', id: t1.id } });
    C = await addPerson('C', 'מפקד צוות 2 (זר)', 'c-' + stamp + '@example.test', { role: 'commander', courseIds: [cid], unitIds: [], scope: { type: 'team', id: t2.id } });
    V = await addPerson('V', 'צופה', 'v-' + stamp + '@example.test', { role: 'viewer', courseIds: [cid], unitIds: [] }); assert.notEqual(A.c.jar.c, B.c.jar.c);
    const who = await A.c.api('whoAmI'); assert.ok(who.ok, JSON.stringify(who)); assert.equal(who.data.role, 'commander'); });
  await T('S6b Cloudflare preflight: admin gets actual D1 and session checks, missing backup remains blocked, saved full result and no unauthorized access', async () => {
    assert.equal((await anon.api('preflight.last'))._status,401);
    for(const person of [A,B,C,V]) { assert.equal((await person.c.api('preflight.run'))._status,403); assert.equal((await person.c.api('preflight.last'))._status,403); }
    const prior=await admin.api('preflight.last'); assert.ok(prior.ok); assert.equal(prior.data,null);
    const run=await admin.api('preflight.run'); assert.ok(run.ok); assert.equal(run.data.overall,'INCOMPLETE');
    assert.deepEqual(run.data.counts,{PASS:4,FAIL:0,NOT_VERIFIED:2,BLOCKED:1});
    assert.equal(run.data.checks.find(c=>c.id==='cf.backup').status,'BLOCKED');
    assert.equal(run.data.checks.find(c=>c.id==='cf.recovery').status,'NOT_VERIFIED');
    assert.equal(run.data.checks.find(c=>c.id==='cf.db').status,'PASS');
    const other=client(); assert.ok((await other('POST','/auth/login',{email:'admin@example.test',pin:adminAcc})).ok);
    const last=await other.api('preflight.last'); assert.ok(last.ok); assert.deepEqual(last.data,run.data);
    const denied=await admin('POST','/api',{method:'preflight.run',args:{}},{'x-csrf-token':'wrong'});assert.equal(denied._status,403);
  });
  await T('S7 scope is server-side: team-1 commanders see only team-1 soldiers; the foreign team sees none of them; no count leaks', async () => {
    const all = (await admin.api('soldiers.list', { courseId: cid, opts: {} })).data, mine = all.filter(x => x.team_id === t1.id).map(x => x.id).sort(), other = all.filter(x => x.team_id === t2.id).map(x => x.id).sort();
    const a = await A.c.api('soldiers.list', { courseId: cid, opts: {} }), b = await B.c.api('soldiers.list', { courseId: cid, opts: {} }), c = await C.c.api('soldiers.list', { courseId: cid, opts: {} });
    assert.deepEqual(a.data.map(x => x.id).sort(), mine); assert.deepEqual(b.data.map(x => x.id).sort(), mine); assert.deepEqual(c.data.map(x => x.id).sort(), other); assert.ok(!c.data.some(x => mine.includes(x.id)));
    const card = await C.c.api('soldiers.card', { id: mine[0] }); assert.equal(card.ok, false); const fc = await C.c.api('soldiers.list', { courseId: 'other-course', opts: {} }); assert.equal(fc._status, 403); });

  await T('OWNER DIRECTORY: same-course read-only access prioritises assigned soldiers; no scope or private-data widening', async () => {
    const original=(await A.c.api('soldiers.list',{courseId:cid,opts:{}})).data, everyone=(await admin.api('soldiers.list',{courseId:cid,opts:{}})).data.filter(x=>x.active&&x.record_status!=='cancelled');
    const r=await A.c.api('soldiers.list',{courseId:cid,opts:{directory:true}});assert.ok(r.ok,JSON.stringify(r));assert.deepEqual(r.data.map(x=>x.id).sort(),everyone.map(x=>x.id).sort());
    assert.deepEqual(r.data.filter(x=>x.assigned_to_me).map(x=>x.id).sort(),original.map(x=>x.id).sort());assert.ok(r.data.slice(0,original.length).every(x=>x.assigned_to_me));
    const other=r.data.find(x=>!x.assigned_to_me);assert.ok(other);for(const k of ['personal_number','pakal','commander_note','sociometric_third','gender','enlistment_date'])assert.ok(!(k in other),k);
    const c=await A.c.api('soldiers.card',{id:other.id,directory:true});assert.ok(c.ok&&c.data.directory_read_only,JSON.stringify(c));assert.deepEqual(Object.keys(c.data).sort(),['directory_read_only','soldier','course','department_name','team_name','professional'].sort());
    assert.deepEqual(Object.keys(c.data.soldier).sort(),['id','course_id','full_name','department_id','team_id','active'].sort());assert.ok(Object.values(c.data.professional).every(x=>x===null||(Object.keys(x).sort().join(',')==='date,score')));
    assert.ok(!(await A.c.api('soldiers.card',{id:other.id})).ok);assert.ok(!(await A.c.api('soldiers.private',{courseId:cid,soldierId:other.id})).ok);assert.ok(!(await A.c.api('emergency.get',{courseId:cid,soldierId:other.id})).ok);
    assert.ok(!(await A.c.api('soldiers.update',{id:other.id,patch:{full_name:'אסור'},reason:'test'})).ok);assert.ok(!(await A.c.api('soldiers.list',{courseId:'foreign-course',opts:{directory:true}})).ok);
    assert.equal((await V.c.api('soldiers.list',{courseId:cid,opts:{directory:true}}))._status,403);
    assert.equal((await V.c.api('soldiers.card',{id:other.id,directory:true}))._status,403);
    assert.ok((await A.c.api('soldiers.card',{id:original[0].id,directory:true})).ok);
  });

  await T('PUBLIC WEATHER: limited public-city request, no user headers, validated source, caching, stale and unavailable handling',async()=>{
    const {publicWeather}=await imp('weather.js');let calls=0,when=1760000000000;
    const fake=async (url,options)=>{calls++;const u=new URL(url);assert.equal(u.hostname,'api.open-meteo.com');assert.deepEqual(Array.from(u.searchParams.keys()).sort(),['latitude','longitude','current','timezone','forecast_days'].sort());assert.equal(options.method,'GET');assert.equal(options.headers,undefined);assert.equal(options.redirect,'error');return {ok:true,json:async()=>({current_units:{temperature_2m:'°C'},current:{temperature_2m:21.6,weather_code:2,is_day:1,time:'2026-12-24T12:15'}})};};
    let a=await publicWeather('telaviv',fake,when);assert.equal(a.temperature,22);assert.equal(a.source,'Open-Meteo');assert.equal(a.stale,false);
    assert.equal((await publicWeather('telaviv',fake,when+1000)).temperature,22);assert.equal(calls,1);
    assert.ok((await publicWeather('private-location',fake,when)).invalid);assert.equal(calls,1);
    const broken=async()=>{throw Error('no network');};
    assert.equal((await publicWeather('telaviv',broken,when+16*60000)).stale,true);
    assert.equal((await publicWeather('telaviv',broken,when+61*60000)).available,false);
    assert.equal((await publicWeather('haifa',async()=>({ok:true,json:async()=>({current:{temperature_2m:'not a number'}})}),when)).available,false);
    assert.equal((await anon('GET','/api/weather?city=telaviv'))._status,401);
    const off=await admin('GET','/api/weather?city=telaviv');assert.ok(off.ok&&off.disabled&&!off.available);
  });

  await T('FIT-TEST owner-authorized synthetic transcription: calculation, scoped batch-equivalent writes, duplicate, persistence; default disabled and no approved mutation', async () => {
    const students = (await A.c.api('soldiers.list', { courseId: cid, opts: {} })).data;
    const outsiders = (await C.c.api('soldiers.list', { courseId: cid, opts: {} })).data;
    assert.ok(students.length >= 2 && outsiders.length);
    const type = (await A.c.api('fitness.types', { courseId: cid })).data.find(t => t.selectable && !t.is_opening);
    assert.ok(type);
    const raw = { pullups: 12, parallel_bars: 15, trap_bar: 8, run150x2: '00:50', run3km: '13:00' };
    const preview = (who, soldier_id, values = raw) => who.c.api('fitness.preview', { courseId: cid, data: { soldier_id, test_type_id: type.id, raw: values } });
    if (!HTTP) {
      assert.equal((await preview(A, students[0].id)).data.state, 'no_approved_table');
      env.FITNESS_SYNTHETIC_DRAFT = '1';
    }
    try {
      const reference = await A.c.api('fitness.reference', { courseId: cid });
      assert.equal(reference.data.status, 'TEST_UNVERIFIED');
      assert.equal((await preview(A, outsiders[0].id)).ok, false);
      const results = [];
      for (const [i, student] of students.slice(0, 2).entries()) {
        const pred = await preview(A, student.id);
        assert.equal(pred.data.state, 'ok'); assert.equal(pred.data.test_only, true); assert.ok(Number.isFinite(pred.data.weighted));
        const data = Object.assign({ request_id: 'fitness-test-' + stamp + i, soldier_id: student.id, test_type_id: type.id, test_date: '2099-04-03' }, raw);
        const saved = await A.c.api('fitness.create', { courseId: cid, data, idem_: 'fitness-' + stamp + i });
        assert.ok(saved.ok, JSON.stringify(saved).slice(0, 300));
        const again = await A.c.api('fitness.create', { courseId: cid, data, idem_: 'fitness-' + stamp + i });
        assert.ok(again.ok);
        results.push({ student, pred, data });
      }
      const list = (await B.c.api('fitness.list', { courseId: cid, opts: {} })).data;
      for (const { student, pred } of results) {
        const rows = list.filter(r => r.soldier_id === student.id && r.test_date === '2099-04-03');
        assert.equal(rows.length, 1); assert.equal(rows[0].weighted_score, pred.data.weighted); assert.equal(rows[0].test_only, true);
      }
      assert.ok(!(await C.c.api('fitness.list', { courseId: cid, opts: {} })).data.some(r => results.some(x => x.student.id === r.soldier_id)));
      assert.equal((await preview(A, students[0].id, { pullups: 12 })).data.weighted, null);
      assert.equal((await admin.api('fitness.versions', { courseId: cid })).data.length, 0);
    } finally { if (!HTTP) delete env.FITNESS_SYNTHETIC_DRAFT; }
    if (!HTTP) assert.equal((await preview(A, students[0].id)).data.state, 'no_approved_table');
  });
  await T('S7 manual Maslul fitness uses persisted independent records, scoped reads and idempotent writes',async()=>{
    const students=(await A.c.api('soldiers.list',{courseId:cid,opts:{}})).data, outsiders=(await C.c.api('soldiers.list',{courseId:cid,opts:{}})).data;
    assert.ok(students.length&&outsiders.length);
    const data={request_id:'maslul-manual-'+stamp,soldier_id:students[0].id,test_kind:'maslul_manual',test_date:'2099-04-05',duration:'12:30',score:87};
    const args={courseId:cid,data,idem_:'maslul-manual-'+stamp};
    const saved=await A.c.api('fitness.create',args);assert.ok(saved.ok,JSON.stringify(saved));assert.equal(saved.data.record.score,87);
    assert.ok((await A.c.api('fitness.create',args)).ok);
    const read=who=>who.c.api('fitness.list',{courseId:cid,opts:{test_kind:'maslul_manual'}});
    const r=await read(B);assert.ok(r.ok);const rows=r.data.filter(x=>x.id===saved.data.record.id);assert.equal(rows.length,1);assert.equal(rows[0].duration,'12:30');
    assert.ok(!(await read(C)).data.some(x=>x.id===saved.data.record.id));
    assert.ok(!(await B.c.api('fitness.list',{courseId:cid,opts:{}})).data.some(x=>x.id===saved.data.record.id));
    assert.equal((await V.c.api('fitness.create',{courseId:cid,data:{...data,request_id:'v-'+stamp}})).ok,false);
    assert.equal((await A.c.api('fitness.create',{courseId:cid,data:{...data,soldier_id:outsiders[0].id,request_id:'cross-'+stamp}})).ok,false);
    assert.equal((await A.c.api('fitness.create',{courseId:cid,data:{...data,score:101,request_id:'bad-'+stamp}})).ok,false);
    const edit=await admin.api('record.edit',{table:'MaslulFitnessTests',id:saved.data.record.id,patch:{score:91},reason:'synthetic correction'});assert.ok(edit.ok,JSON.stringify(edit));
    assert.equal((await read(B)).data.find(x=>x.id===saved.data.record.id).score,91);
  });
  let mid, tm;
  await T('S8 march: phone A saves a march with two missing; phone B (other session, same team) reads the SAME roster; foreign team and viewer-writes denied', async () => {
    const all = (await admin.api('soldiers.list', { courseId: cid, opts: {} })).data; tm = all.filter(x => x.team_id === t1.id).slice(0, 4).map(x => x.id);
    const r = await A.c.api('marches.create', { courseId: cid, data: { request_id: 'cf-1-' + stamp, march_date: '2026-12-12', location: 'מסע-A-B', km_no_stretcher: 5, km_stretcher: 0, scope_type: 'team', scope_id: t1.id, absent: tm.slice(0, 2).map(id => ({ soldier_id: id })) } }); assert.ok(r.ok, JSON.stringify(r)); mid = r.data.march.id;
    const roster = who => who.c.api('marches.list', { courseId: cid, opts: { marchId: mid, includeRoster: true } }).then(x => x.ok && x.data[0] ? x.data[0].roster : null);
    const ra = await roster(A), rb = await roster(B); assert.equal(ra.filter(x => !x.present).length, 2); assert.deepEqual(rb.map(x => x.id + x.present).sort(), ra.map(x => x.id + x.present).sort());
    assert.equal(await roster(C), null, 'foreign team cannot see the march'); assert.ok(!(await C.c.api('marches.list', { courseId: cid })).data.some(x => x.id === mid));
    for (const [m, a] of [['record.edit', { table: 'MarchAttendance', id: ra[0].id, patch: { present: true }, reason: 'צופה' }], ['marches.create', { courseId: cid, data: { request_id: 'v1-' + stamp, march_date: '2026-12-13', location: 'x' } }]]) { const x = await V.c.api(m, a); assert.equal(x.ok, false, m); assert.equal(x._status, 200 === x._status && x.ok === false ? x._status : 403); }
    const e = await C.c.api('record.edit', { table: 'MarchAttendance', id: ra[0].id, patch: { present: true }, reason: 'זר' }); assert.equal(e.ok, false); assert.equal((await roster(A)).filter(x => !x.present).length, 2, 'no write landed'); });
  await T('S9 B (second session) saves its OWN march; A sees it at once; B requests a correction, the admin approves, and A sees the new value (read-after-write across independent sessions)', async () => {
    const rs = (who, id) => who.c.api('marches.list', { courseId: cid, opts: { marchId: id, includeRoster: true } }).then(x => x.ok && x.data[0] ? x.data[0].roster : null);
    const mb = await B.c.api('marches.create', { courseId: cid, data: { request_id: 'cf-2-' + stamp, march_date: '2026-12-14', location: 'מסע-של-B', km_no_stretcher: 3, km_stretcher: 0, scope_type: 'team', scope_id: t1.id, absent: tm.slice(0, 2).map(id => ({ soldier_id: id })) } }); assert.ok(mb.ok, JSON.stringify(mb)); const bid = mb.data.march.id;
    const seen = await rs(A, bid); assert.ok(seen && seen.filter(x => !x.present).length === 2, 'A sees B\'s march and both missing'); const row = seen.find(x => !x.present);
    const deny = await A.c.api('correction.request', { table: 'MarchAttendance', id: row.id, changes: { present: true }, reason: 'לא שלי' }); assert.equal(deny.code, 'FORBIDDEN', 'only the entering user may request a correction');
    const rq = await B.c.api('correction.request', { table: 'MarchAttendance', id: row.id, changes: { present: true }, reason: 'בקשת B' }); assert.ok(rq.ok, JSON.stringify(rq)); assert.equal((await rs(A, bid)).filter(x => !x.present).length, 2, 'unchanged until approved');
    const p = (await admin.api('correction.list', { courseId: cid, status: 'pending' })).data.filter(x => x.reason === 'בקשת B'); assert.equal(p.length, 1); assert.ok((await admin.api('correction.review', { requestId: p[0].id, decision: 'approve', note: 'ok' })).ok);
    const fin = await rs(A, bid); assert.equal(fin.filter(x => !x.present).length, 1); assert.equal(fin.length, seen.length, 'no duplicate rows'); });
  await T('S10 meeting + tasks ("+"): saved by A, listed for B (same scope), invisible to the foreign team; status change persists', async () => {
    const asg = (await admin.api('meetings.options', { courseId: cid })); assert.ok(asg.ok, JSON.stringify(asg).slice(0, 200));
    const r = await A.c.api('meetings.save', { courseId: cid, data: { request_id: 'mt-' + stamp, subject: 'ישיבת תיאום (סינתטית)', meeting_at: '2026-12-15T09:30', participants: 'משתתפי דמה', summary: 'סיכום', decisions: 'החלטה', tasks: [{ client_key: 'k1', title: 'משימת בדיקה א', assignee_email: 'demo-cmd@x.com', due_date: '2026-12-20', due_time: '', priority: 'normal', notes: '' }] } });
    assert.ok(r.ok, JSON.stringify(r)); const lb = await B.c.api('meetings.list', { courseId: cid }); assert.ok(lb.ok && JSON.stringify(lb.data).includes('ישיבת תיאום'), JSON.stringify(lb).slice(0, 200)); const lc = await C.c.api('meetings.list', { courseId: cid });
    assert.ok(!JSON.stringify(lc.data || []).includes('ישיבת תיאום (סינתטית)'), 'foreign team must not see it'); const tl = await A.c.api('tasks.list', { courseId: cid }); assert.ok(tl.ok, JSON.stringify(tl).slice(0, 200)); });
  await T('S11 revocation: admin deactivates B -> B\'s very next request fails and login is refused; others unaffected; reactivation + fresh login works', async () => {
    assert.ok((await B.c.api('soldiers.list', { courseId: cid, opts: {} })).ok); assert.ok((await admin('POST', '/admin/set-active', { targetUserId: B.id, active: false })).ok);
    assert.equal((await B.c.api('soldiers.list', { courseId: cid, opts: {} }))._status, 401); assert.equal((await login(B.c, B))._status, 401); assert.ok((await A.c.api('soldiers.list', { courseId: cid, opts: {} })).ok);
    assert.ok((await admin('POST', '/admin/set-active', { targetUserId: B.id, active: true })).ok); assert.ok((await login(B.c, B)).ok); assert.ok((await B.c.api('soldiers.list', { courseId: cid, opts: {} })).ok);
    assert.equal((await admin('POST', '/admin/set-active', { targetUserId: (await admin('GET', '/auth/me')).userId, active: false }))._status, 400, 'admin cannot lock themselves out'); });
  await T('S12 scope change takes effect immediately (A moved to team 2: sees team-2 soldiers, no longer team-1)', async () => {
    const x = await admin('POST', '/admin/set-scope', { targetUserId: A.id, grant: { role: 'commander', courseIds: [cid], unitIds: [], scope: { type: 'team', id: t2.id } } }); assert.ok(x.ok, JSON.stringify(x));
    assert.equal((await A.c.api('soldiers.list', { courseId: cid, opts: {} }))._status, 401, 'sessions are revoked on a scope change'); assert.ok((await login(A.c, A)).ok);
    const all = (await admin.api('soldiers.list', { courseId: cid, opts: {} })).data, a = await A.c.api('soldiers.list', { courseId: cid, opts: {} }); assert.deepEqual(a.data.map(y => y.id).sort(), all.filter(y => y.team_id === t2.id).map(y => y.id).sort());
    const back = await admin('POST', '/admin/set-scope', { targetUserId: A.id, grant: { role: 'commander', courseIds: [cid], unitIds: [], scope: { type: 'team', id: t1.id } } }); assert.ok(back.ok); assert.ok((await login(A.c, A)).ok); });
await T('S24 PIN-only pilot login: exactly 4 digits; weak PINs refused WITHOUT consuming the link; wrong/missing PIN never logs in; locked after 5 wrong PINs (423, even with the right PIN); the PIN is chosen once and the person can return from another device', async () => {
      const em = 'pin.user@example.test', c = client(); await c('POST', '/auth/register', { fullName: 'בודק PIN', email: em }); const row = (await admin('GET', '/admin/pending')).pending.find(x => x.email === em); const ap = await admin('POST', '/admin/approve', { requestId: row.id, grant: { role: 'viewer', courseIds: [cid], unitIds: [] } }); assert.ok(ap.ok, JSON.stringify(ap));
      const st = await c('POST', '/auth/enroll/start', { token: ap.enrollToken }); assert.ok(st.ok); assert.equal(st.accessCode, undefined); assert.equal(st.totpSecret, undefined);
      for (const bad of ['', '123', '12345', 'abcd', '12a4', '0000', '1111', '1234', '4321', '2580']) { const r = await c('POST', '/auth/enroll/confirm', { token: ap.enrollToken, pin: bad }); assert.equal(r._status, 400, 'PIN "' + bad + '" must be refused'); }
      assert.equal((await c('POST', '/auth/enroll/confirm', { token: ap.enrollToken }))._status, 400, 'a missing PIN is refused');
      const ok = await c('POST', '/auth/enroll/confirm', { token: ap.enrollToken, pin: '7391' }); assert.ok(ok.ok, 'link still valid after refused PINs: ' + JSON.stringify(ok));
      assert.equal((await c('POST', '/auth/enroll/confirm', { token: ap.enrollToken, pin: '7391' }))._status, 400, 'the enrolment link is single-use');
      const L = b => client()('POST', '/auth/login', Object.assign({ email: em }, b));
      assert.equal((await L({}))._status, 401, 'no PIN'); assert.equal((await L({ pin: '7392' }))._status, 401, 'wrong PIN');
      const in1 = await L({ pin: '7391' }); assert.ok(in1.ok, JSON.stringify(in1)); const in2 = await L({ pin: '7391' }); assert.ok(in2.ok, 're-login on another device works');
      for (let i = 0; i < 5; i++) await L({ pin: '1357' }); const lk = await L({ pin: '7391' }); assert.equal(lk._status, 423, 'locked temporarily even with the right PIN'); });
  await T('S26 ADMIN RECOVERY: needs its own owner-set secret (not the set-up token); wrong/absent = 403; admin goes back to invited (sessions revoked, old PIN void), data untouched; owner picks a new PIN; a used recovery value cannot be replayed', async () => {
      const LS = require('../scripts/cf_local_server.js'), RT = 'owner-recovery-secret-0123456789abcdefXYZ', BT = 'local-bootstrap-token-0123456789', none = await LS.start({}), srv = await LS.start({ recoveryToken: RT });
      const mk = o => async (m, p0, body, jar) => { const r = await fetch(o.origin + p0, { method: m, headers: Object.assign({ 'content-type': 'application/json', origin: o.origin }, jar && jar.c ? { cookie: jar.c } : {}, jar && jar.csrf ? { 'x-csrf-token': jar.csrf } : {}), body: m === 'POST' ? JSON.stringify(body || {}) : undefined }); const j = await r.json().catch(() => ({})); j._status = r.status; const sc = r.headers.get('set-cookie'); if (sc && jar) jar.c = sc.split(';')[0]; if (j.csrf && jar) jar.csrf = j.csrf; return j; };
      try {
        const n = mk(none); assert.equal((await n('GET', '/auth/status')).recoveryEnabled, false); assert.equal((await n('POST', '/auth/recover', { token: RT }))._status, 403, 'no secret configured = refused');
        const c = mk(srv), jar = {}; assert.equal((await c('GET', '/auth/status')).recoveryEnabled, true);
        const b = await c('POST', '/auth/bootstrap', { token: BT, fullName: 'מנהל', email: 'owner@example.test' }); assert.ok((await c('POST', '/auth/enroll/confirm', { token: b.enrollToken, pin: '4826' })).ok);
        const li = await c('POST', '/auth/login', { email: 'owner@example.test', pin: '4826' }, jar); assert.ok(li.ok); assert.ok((await c('POST', '/api', { method: 'whoAmI', args: {} }, jar))._status !== 401, 'session works before recovery');
        assert.equal((await c('POST', '/auth/recover', { token: BT }))._status, 403, 'the SET-UP token cannot recover'); assert.equal((await c('POST', '/auth/recover', { token: 'z'.repeat(40) }))._status, 403, 'wrong random token denied');
        assert.equal((await c('POST', '/auth/recover', { token: RT, email: 'wrong@example.test' }))._status, 404, 'typo in supplied admin email MUST NOT silently recover a different admin');
        assert.equal((await c('GET', '/auth/status')).needsSetup, false, 'failed recovery targeting leaves the original admin active');
        const r = await c('POST', '/auth/recover', { token: RT }); assert.ok(r.ok && r.enrollToken, JSON.stringify(r));
        assert.equal((await c('POST', '/api', { method: 'whoAmI', args: {} }, jar))._status, 401, 'old session revoked'); assert.equal((await c('POST', '/auth/login', { email: 'owner@example.test', pin: '4826' }))._status, 401, 'old PIN void until re-enrolment');
        assert.equal((await c('GET', '/auth/status')).needsSetup, true, 'no active admin while waiting');
        assert.equal((await c('POST', '/auth/recover', { token: RT }))._status, 403, 'the same recovery value cannot be replayed');
        assert.equal((await c('POST', '/auth/enroll/confirm', { token: r.enrollToken, pin: '1111' }))._status, 400, 'weak PIN refused'); assert.ok((await c('POST', '/auth/enroll/confirm', { token: r.enrollToken, pin: '5938' })).ok);
        const again = await c('POST', '/auth/login', { email: 'owner@example.test', pin: '5938' }, {}); assert.ok(again.ok && again.role === 'admin', 'the SAME admin signs in with the new PIN');
        // Five recovery requests have been used; beyond that the per-IP rate limiter intentionally returns 429.
        assert.equal((await c('POST', '/auth/recover', { token: RT }))._status, 429); const aud = (await c('GET', '/audit', null, { c: undefined })); 
      } finally { await none.close(); await srv.close(); } });
  await T('S25 interrupted first-admin set-up can be RESUMED: same account, nothing deleted, fresh link, old link void; needs the deployment token; not possible once an admin is active', async () => {
      const LS = require('../scripts/cf_local_server.js'), srv = await LS.start({}); try {
        const call = async (m, p0, body) => { const r = await fetch(srv.origin + p0, { method: m, headers: { 'content-type': 'application/json', origin: srv.origin }, body: m === 'POST' ? JSON.stringify(body || {}) : undefined }); const j = await r.json().catch(() => ({})); j._status = r.status; return j; };
        const b1 = await call('POST', '/auth/bootstrap', { token: 'local-bootstrap-token-0123456789', fullName: 'מנהל ראשון', email: 'first@example.test' }); assert.ok(b1.ok && b1.enrollToken, JSON.stringify(b1));
        assert.equal((await call('GET', '/auth/status')).needsSetup, true); assert.ok((await call('POST', '/auth/enroll/start', { token: b1.enrollToken })).ok);   // the owner reached the last step and stopped
        assert.equal((await call('POST', '/auth/bootstrap', { token: 'x'.repeat(40), fullName: 'x y', email: 'first@example.test' }))._status, 403, 'resume still needs the deployment token');
        const b2 = await call('POST', '/auth/bootstrap', { token: 'local-bootstrap-token-0123456789', fullName: 'שם אחר', email: 'first@example.test' }); assert.ok(b2.ok && b2.resumed === true && b2.enrollToken && b2.enrollToken !== b1.enrollToken, JSON.stringify(b2));
        assert.equal((await call('POST', '/auth/enroll/confirm', { token: b1.enrollToken, pin: '8264' }))._status, 400, 'the old link is void');
        const done = await call('POST', '/auth/enroll/confirm', { token: b2.enrollToken, pin: '8264' }); assert.ok(done.ok, JSON.stringify(done));
        const li = await call('POST', '/auth/login', { email: 'first@example.test', pin: '8264' }); assert.ok(li.ok && li.role === 'admin', 'the SAME first-admin account signs in: ' + JSON.stringify(li));
        assert.equal((await call('GET', '/auth/status')).needsSetup, false); assert.equal((await call('POST', '/auth/bootstrap', { token: 'local-bootstrap-token-0123456789', fullName: 'x y', email: 'third@example.test' }))._status, 403, 'no resume / no new bootstrap once an admin is active');
      } finally { await srv.close(); } });
    await T('S13 lockout: 5 wrong authenticator codes lock the account (even a correct code is then refused); admin reset issues a new enrolment link and voids old credentials', async () => {
    const x = await addPerson('X', 'משתמש נעילה', 'x-' + stamp + '@example.test', { role: 'viewer', courseIds: [cid], unitIds: [] }); const cc = client();
    for (let i = 0; i < 5; i++) assert.equal((await cc('POST', '/auth/login', { email: x.email, pin: '9130' }))._status, 401);
    const locked = await cc('POST', '/auth/login', { email: x.email, pin: x.accessCode, code: await x.dev.code() }); assert.equal(locked._status, 423);
    const rs = await admin('POST', '/admin/reset', { targetUserId: x.id }); assert.ok(rs.ok && rs.enrollToken); assert.equal((await x.c.api('courses.list'))._status, 401, 'old session void'); const e = await enroll(cc, rs.enrollToken, '5937'); assert.ok(e.ok, JSON.stringify(e.confirm));
    assert.equal((await cc('POST', '/auth/login', { email: x.email, pin: x.accessCode, code: await x.dev.code() }))._status, 401, 'old access code/device no longer valid'); const np = { email: x.email, accessCode: e.start.accessCode, dev: e.dev }; assert.ok((await login(cc, np)).ok); });
  await T('S14 logout ends the session; password-less: a PIN field is meaningless; registration answers identically for known and new emails', async () => {
    const l = client(); assert.ok((await login(l, A)).ok); assert.ok((await l.api('courses.list')).ok); assert.ok((await l('POST', '/auth/logout', {})).ok); assert.equal((await l.api('courses.list'))._status, 401);
    const r1 = await anon('POST', '/auth/register', { fullName: 'אותו אדם', email: 'dup-' + stamp + '@example.test' }), r2 = await anon('POST', '/auth/register', { fullName: 'אותו אדם', email: 'dup-' + stamp + '@example.test' }), r3 = await anon('POST', '/auth/register', { fullName: 'אותו אדם', email: A.email }); assert.deepEqual([r1.ok, r1.status], [r2.ok, r2.status]); assert.deepEqual([r1.ok, r1.status], [r3.ok, r3.status]);
    assert.equal((await anon('POST', '/auth/register', { fullName: 'x', email: 'bad' }))._status, 400); });
  await T('S15 concurrent writers: 8 simultaneous march saves from two sessions all persist or answer BUSY cleanly (optimistic version guard, no lost update, no phantom)', async () => {
    const cnt = async () => (await admin.api('marches.list', { courseId: cid, opts: {} })).data.length, base = await cnt();
    const rs = await Promise.all(Array.from({ length: 8 }, (_, i) => (i % 2 ? B : A).c.api('marches.create', { courseId: cid, data: { request_id: 'cc-' + stamp + '-' + i, march_date: '2026-12-2' + (i % 8), location: 'מקביל ' + i, km_no_stretcher: 2, km_stretcher: 0, scope_type: 'team', scope_id: t1.id, absent: [{ soldier_id: tm[i % 4] }] } })));
    const okc = rs.filter(r => r.ok).length; assert.ok(okc >= 1, JSON.stringify(rs.map(r => r.code || r.message).slice(0, 3))); for (const r of rs) assert.ok(r.ok || r.code === 'BUSY', 'every write is acknowledged or cleanly BUSY, got ' + JSON.stringify(r).slice(0, 120));
    assert.equal((await cnt()) - base, okc, 'rows added == writes acknowledged'); console.log('     concurrent: ' + okc + '/8 acknowledged, ' + (8 - okc) + ' BUSY'); });
  await T('S15c idempotency key: a keyed write on a not-yet-existing table is PERSISTED (regression: the engine memory cache replayed a pass without writing); the same key replays the original, a new key creates a second one', async () => {
    const mk = (rid, idem) => A.c.api('marches.create', { courseId: cid, idem_: idem, data: { request_id: rid, march_date: '2026-12-20', location: 'מסע-מפתח', km_no_stretcher: 2, km_stretcher: 0, scope_type: 'team', scope_id: t1.id, absent: [] } });
    const k1 = 'idem' + stamp + 'aaaa', k2 = 'idem' + stamp + 'bbbb', count = async () => (await admin.api('marches.list', { courseId: cid })).data.filter(x => x.location === 'מסע-מפתח').length;
    const a = await mk('idem-r1-' + stamp, k1); assert.ok(a.ok, JSON.stringify(a)); assert.equal(await count(), 1, 'the keyed write was persisted');
    const b = await mk('idem-r1-' + stamp, k1); assert.ok(b.ok); assert.equal(b.data.march.id, a.data.march.id, 'same key = original result'); assert.equal(await count(), 1, 'replay did not write again');
    const c = await mk('idem-r2-' + stamp, k2); assert.ok(c.ok); assert.notEqual(c.data.march.id, a.data.march.id); assert.equal(await count(), 2); });
  await T('S15b analytics cache: a repeat is served from the cache (no engine run), a write to a table it read invalidates it at once, and results are never shared between users', async () => {
    const q = who => who.api('dash.home', { courseId: cid }), a1 = await q(A.c), a2 = await q(A.c); assert.ok(a1.ok && a2.ok); assert.equal(a2._h.get('x-maslul-cache'), 'hit'); assert.equal(JSON.stringify(a1.data), JSON.stringify(a2.data));
    const before = (await A.c.api('marches.list', { courseId: cid, opts: {} })).data.length; const r = await A.c.api('marches.create', { courseId: cid, data: { request_id: 'cache-' + stamp, march_date: '2026-12-27', location: 'מסע-מטמון', km_no_stretcher: 4, km_stretcher: 0, scope_type: 'team', scope_id: t1.id, absent: [] } }); assert.ok(r.ok, JSON.stringify(r));
    const a3 = await q(A.c); assert.notEqual(a3._h.get('x-maslul-cache'), 'hit', 'a write to a table the dashboard read must invalidate the cache'); assert.equal((await A.c.api('marches.list', { courseId: cid, opts: {} })).data.length, before + 1);
    const c1 = await q(C.c); assert.notEqual(c1._h.get('x-maslul-cache'), 'hit', 'another user never gets A\'s cached result'); const v1 = await q(V.c); assert.ok(v1.ok); });
  await T('VISUAL PROFILE API: exact requested group-only attendance shape, ordinary dashboard unchanged', async () => {
    const plain=await admin.api('dash.overview',{courseId:cid,opts:{}});assert.ok(plain.ok);assert.equal(plain.data.attendance_domains,undefined);
    const r=await admin.api('dash.overview',{courseId:cid,opts:{includeAttendanceProfile:true}});assert.ok(r.ok,JSON.stringify(r));
    assert.deepEqual(Object.keys(r.data.attendance_domains).sort(),['exams','fitness','lessons','marches','navigation','shooting']);
    Object.values(r.data.attendance_domains).forEach(v=>assert.ok(v===null||typeof v==='number'&&v>=0&&v<=100));
  });
  await T('S16 data survives a fresh Worker instance (state lives in the database, not the isolate)', async () => {
    const before = JSON.stringify((await B.c.api('marches.list', { courseId: cid, opts: { marchId: mid, includeRoster: true } })).data[0].roster.map(x => [x.id, x.present]).sort());
    if (!HTTP) { (await imp('schema.js')).resetSchemaCache(); } const fresh = client(); assert.ok((await login(fresh, B)).ok); const after = JSON.stringify((await fresh.api('marches.list', { courseId: cid, opts: { marchId: mid, includeRoster: true } })).data[0].roster.map(x => [x.id, x.present]).sort()); assert.equal(after, before); });
  await T('S17 unsupported features answer NOT_CONNECTED honestly (never a fake success): report file, document upload, backup file', async () => {
    const dl = await admin('GET', '/api/download/report/abcdef12'); assert.equal(dl._status, 501); assert.equal(dl.code, 'NOT_CONNECTED');
    for (const [m, a] of [['docs.upload', { courseId: cid, data: { file_name: 'x.pdf', mime_type: 'application/pdf', content_base64: 'JVBERi0=', title: 't' } }], ['backup.create', { kind: 'manual' }], ['reports.generate', { courseId: cid, data: { kind: 'course', format: 'pdf' } }]]) { const r = await admin.api(m, a); assert.equal(r.ok, false, m + ' must not claim success: ' + JSON.stringify(r).slice(0, 160)); }
    // file-backed routes: HTTP 501 + ok:false + NOT_CONNECTED (a 200 would look like success to any client that checks only the status)
    for (const [m, a] of [['backup.create', { kind: 'manual' }], ['backup.restore', { id: 'x' }], ['reports.fullExport', { courseId: cid }]]) { const r = await admin.api(m, a); assert.equal(r._status, 501, m + ' status'); assert.equal(r.ok, false); assert.equal(r.code, 'NOT_CONNECTED', m); }
    const nonAdmin = await A.c.api('backup.create', { kind: 'manual' }); assert.equal(nonAdmin._status, 403, 'a commander is refused before anything else'); });
  await T('S17b report-file gate on the real Worker + D1: commander/foreign/anonymous are refused by the SERVER (403/401, no ticket) and the refusal is audited; the admin gets a single-use ticket whose completion (size + SHA-256) is stored in D1 and readable via audit.list; reuse, wrong actor and bad hashes are refused', async () => {
    const body = { courseId: cid, req: { kind: 'course', format: 'pdf', scope: 'all' } }, SHA = 'b'.repeat(64);
    for (const who of [A, B, C]) { const r = await who.c.api('reports.exportAuthorize', body); assert.equal(r.ok, false, JSON.stringify(r)); assert.equal(r.code, 'FORBIDDEN'); assert.equal(r.data, undefined); }
    assert.equal((await anon.api('reports.exportAuthorize', body))._status, 401);
    const a = await admin.api('reports.exportAuthorize', body); assert.ok(a.ok, JSON.stringify(a)); const t = a.data.ticket;
    { const r = await A.c.api('reports.exportComplete', { courseId: cid, req: { ticket: t, sha256: SHA, bytes: 4000, pages: 2 } }); assert.equal(r.ok, false); assert.equal(r.code, 'FORBIDDEN', 'a commander cannot complete the admin ticket'); }
    assert.equal((await admin.api('reports.exportComplete', { courseId: cid, req: { ticket: t, sha256: 'zz', bytes: 4000, pages: 2 } })).ok, false, 'bad hash');
    const c = await admin.api('reports.exportComplete', { courseId: cid, req: { ticket: t, sha256: SHA, bytes: 4000, pages: 2 } }); assert.ok(c.ok, JSON.stringify(c));
    assert.equal((await admin.api('reports.exportComplete', { courseId: cid, req: { ticket: t, sha256: SHA, bytes: 4000, pages: 2 } })).ok, false, 'single use');
    const au = await admin.api('audit.list', { courseId: cid }); assert.ok(au.ok); const acts = au.data.filter(x => /^REPORT_EXPORT_/.test(x.action)); const kinds = acts.map(x => x.action);
    assert.ok(kinds.includes('REPORT_EXPORT_DENIED') && kinds.includes('REPORT_EXPORT_AUTHORIZED') && kinds.includes('REPORT_EXPORT_COMPLETED'), kinds.join());
    const done = acts.filter(x => x.action === 'REPORT_EXPORT_COMPLETED').map(x => JSON.parse(x.after_json)); assert.ok(done.some(x => x.sha256 === SHA && x.bytes === 4000), 'sha + size stored');
    { const r = await A.c.api('audit.list', { courseId: cid }); assert.equal(r.ok, false); assert.equal(r.code, 'FORBIDDEN', 'a commander cannot read the audit'); } });
  await T('S17c report-file ticket under CONCURRENCY on the shared Worker + D1: 8 parallel authorizes ⇒ 8 distinct tickets; 8 simultaneous completes of ONE ticket ⇒ exactly one wins and exactly one COMPLETED audit row; a failed completion consumes nothing; foreign course, other actor and revocation (also racing) are refused; every audit id is unique', async () => {
    const req = { kind: 'navigation', format: 'xlsx', scope: 'concurrency' }, SHA = 'c'.repeat(64), ok = r => r && r.ok === true;
    const course2 = await admin.api('courses.create', { name: 'קורס זר סינתטי ' + stamp, start_date: '2026-12-01' }); assert.ok(course2.ok, JSON.stringify(course2)); const cid2 = course2.data.id;
    const auths = await Promise.all(Array.from({ length: 8 }, () => admin.api('reports.exportAuthorize', { courseId: cid, req }))); assert.ok(auths.every(ok), JSON.stringify(auths.filter(x => !ok(x)))); assert.equal(new Set(auths.map(x => x.data.ticket)).size, 8, 'tickets are unique');
    const tk = auths.map(x => x.data.ticket), body = t => ({ courseId: cid, req: { ticket: t, sha256: SHA, bytes: 3000, pages: 0 } });
    const race = await Promise.all(Array.from({ length: 8 }, () => admin.api('reports.exportComplete', body(tk[0])))); const wins = race.filter(ok); assert.equal(wins.length, 1, 'exactly one winner: ' + JSON.stringify(race.map(r => r.ok ? 'ok' : r.code)));
    race.filter(r => !ok(r)).forEach(r => { assert.ok(['CONFLICT', 'BUSY'].includes(r.code), 'losers are refused cleanly, never a 5xx: ' + JSON.stringify(r)); });
    // the invalid completion does not consume the ticket (rollback), the valid one then succeeds exactly once
    assert.equal((await admin.api('reports.exportComplete', { courseId: cid, req: { ticket: tk[1], sha256: 'nothex', bytes: 3000, pages: 0 } })).ok, false); assert.ok(ok(await admin.api('reports.exportComplete', body(tk[1]))), 'ticket survives a rejected completion'); assert.equal((await admin.api('reports.exportComplete', body(tk[1]))).ok, false);
    // foreign course: a ticket of course 1 cannot be completed against course 2, and is still usable on its own course afterwards
    assert.equal((await admin.api('reports.exportComplete', { courseId: cid2, req: body(tk[2]).req })).ok, false); assert.ok(ok(await admin.api('reports.exportComplete', body(tk[2]))));
    // commanders in parallel: all refused by the server
    const den = await Promise.all([A, B, C, V, A, B].map(u => u.c.api('reports.exportAuthorize', { courseId: cid, req }))); den.forEach(r => { assert.equal(r.ok, false); assert.equal(r.code, 'FORBIDDEN'); assert.equal(r.data, undefined); });
    // second admin: cannot complete the first admin's ticket; revocation between the steps blocks the completion; a racing revocation never yields a 5xx or a double row
    const ad2 = await addPerson('ADM2', 'מנהל שני סינתטי', 'adm2-' + stamp + '@example.test', { role: 'admin', courseIds: [], unitIds: [] }); const mine = await ad2.c.api('reports.exportAuthorize', { courseId: cid, req }); assert.ok(ok(mine), JSON.stringify(mine));
    assert.equal((await ad2.c.api('reports.exportComplete', body(tk[3]))).ok, false, 'other actor'); assert.equal((await admin.api('reports.exportComplete', body(mine.data.ticket))).ok, false, 'the first admin cannot use the second admin ticket');
    assert.ok((await admin('POST', '/admin/set-active', { targetUserId: ad2.id, active: false })).ok); assert.equal((await ad2.c.api('reports.exportComplete', body(mine.data.ticket)))._status, 401, 'revoked between authorize and complete');
    assert.ok((await admin('POST', '/admin/set-active', { targetUserId: ad2.id, active: true })).ok); assert.ok((await login(ad2.c, ad2)).ok); const m2 = await ad2.c.api('reports.exportAuthorize', { courseId: cid, req }); assert.ok(ok(m2));
    const [rv, cm] = await Promise.all([admin('POST', '/admin/set-active', { targetUserId: ad2.id, active: false }), ad2.c.api('reports.exportComplete', body(m2.data.ticket))]); assert.ok(rv.ok); assert.ok(cm._status === 401 || ok(cm) || ['CONFLICT', 'BUSY'].includes(cm.code), 'race outcome is a clean accept/refuse: ' + JSON.stringify(cm).slice(0, 160));
    assert.ok((await admin('POST', '/admin/set-active', { targetUserId: ad2.id, active: true })).ok);
    const au = await admin.api('audit.list', { courseId: cid }); assert.ok(au.ok); const ev = au.data.filter(x => /^REPORT_EXPORT_/.test(x.action)); assert.equal(new Set(ev.map(x => x.id)).size, ev.length, 'audit ids are unique');
    const done = ev.filter(x => x.action === 'REPORT_EXPORT_COMPLETED'); assert.equal(new Set(done.map(x => x.record_id)).size, done.length, 'at most one COMPLETED per ticket'); [tk[0], tk[1], tk[2]].forEach(t => assert.equal(done.filter(x => x.record_id === t).length, 1, 'ticket ' + t + ' completed exactly once'));
    assert.ok(ev.filter(x => x.action === 'REPORT_EXPORT_DENIED').length >= 6, 'every refusal is audited'); const au2 = await admin.api('audit.list', { courseId: cid2 }); assert.ok(!au2.data.some(x => x.action === 'REPORT_EXPORT_COMPLETED'), 'nothing completed in the foreign course'); });
  await T('INTAKE: owner-only issue; anonymous token check; exact origin, invalid fields and scope spoof refused; no record before review', async()=>{
    const issue={courseId:cid,departmentId:t1.department_id,teamId:t1.id,days:1}, send=(c,p,b,extra)=>c('POST','/admin/intake/'+p,b,extra);
    for(const c of [anon,A.c,V.c]){const r=await send(c,'create',issue);assert.equal(r.ok,false);assert.ok([401,403].includes(r._status));}
    assert.equal((await send(admin,'create',{...issue,teamId:'wrong-team'}))._status,409);
    assert.equal((await send(admin,'create',issue,{'x-csrf-token':'wrong'}))._status,403);
    const a=await send(admin,'create',issue);assert.ok(a.ok,JSON.stringify(a));assert.equal(a.token.length,43);
    const check=(c,t)=>c('POST','/intake/check',{token:t});
    const f=client();assert.ok((await check(f,a.token)).ok);assert.equal((await check(f,'bad')).code,'BAD_TOKEN');
    const payload={full_name:'חניך קליטה סינתטי',personal_number:'991234567891',gender:'M',enlistment_date:'2026-09-01',pakal:'בדיקה',contact:{name:'איש קשר מומצא',relation:'קרוב',phone:'0000000000'}};
    const submit=(data,extra)=>f('POST','/intake/submit',{token:a.token,synthetic:true,data},extra);
    assert.equal((await submit(payload,{origin:'https://evil.example'}))._status,403);
    assert.equal((await submit({...payload,department_id:t2.department_id}))._status,400);
    assert.equal((await submit({...payload,enlistment_date:'2026-02-30'}))._status,400);
    assert.equal((await submit({...payload,contact:{name:'חסר',relation:'',phone:'123'}}))._status,400);
    assert.equal((await f('POST','/intake/submit',{token:a.token,synthetic:false,data:payload}))._status,400);
    const pre=(await admin.api('soldiers.list',{courseId:cid})).data.length;
    const s=await submit(payload);assert.ok(s.ok&&s.submitted,JSON.stringify(s));assert.deepEqual(Object.keys(s).filter(k=>!k.startsWith('_')).sort(),['ok','submitted']);
    assert.equal((await admin.api('soldiers.list',{courseId:cid})).data.length,pre);
    assert.equal((await check(f,a.token)).code,'BAD_TOKEN');assert.ok((await submit(payload)).ok,'same exact retry only');
    assert.equal((await submit({...payload,full_name:'אסור לשנות'})).code,'BAD_TOKEN');
    const l=await admin('GET','/admin/intake/list?courseId='+cid);assert.ok(l.ok);const x=l.items.find(x=>x.id===a.id);assert.equal(x.name,payload.full_name);assert.equal(x.data,undefined);assert.equal(x.token,undefined);
    const detail='/admin/intake/detail?courseId='+cid+'&id='+a.id;
    for(const c of [anon,A.c,V.c])assert.equal((await c('GET',detail)).ok,false);
    assert.equal((await admin('GET',detail.replace(cid,'foreign')))._status,404);assert.deepEqual((await admin('GET',detail)).item.data,payload);
    if(!HTTP){const row=await db.prepare('SELECT * FROM intake WHERE id=?1').bind(a.id).first();assert.notEqual(row.token_hash,a.token);assert.ok(!JSON.stringify(row).includes(payload.full_name));assert.ok(!JSON.stringify(row).includes(payload.contact.phone));}
    const no=await send(A.c,'approve',{courseId:cid,id:a.id});assert.equal(no._status,403);
    assert.equal((await send(admin,'approve',{courseId:'foreign',id:a.id}))._status,404);
    const ap=await send(admin,'approve',{courseId:cid,id:a.id});assert.ok(ap.ok&&ap.soldierId,JSON.stringify(ap));
    const again=await send(admin,'approve',{courseId:cid,id:a.id});assert.equal(again.soldierId,ap.soldierId);
    const all=(await admin.api('soldiers.list',{courseId:cid})).data;assert.equal(all.length,pre+1);const saved=all.find(x=>x.id===ap.soldierId);assert.equal(saved.full_name,payload.full_name);assert.equal(saved.personal_number,payload.personal_number);assert.equal(saved.team_id,t1.id);
    const read=await admin.api('emergency.get',{courseId:cid,soldierId:ap.soldierId});assert.ok(read.ok,JSON.stringify(read));assert.equal(read.data.phone,payload.contact.phone);
    assert.equal((await A.c.api('emergency.get',{courseId:cid,soldierId:ap.soldierId})).ok,false);
    const another=client();assert.ok((await another('POST','/auth/login',{email:'admin@example.test',pin:adminAcc})).ok);assert.equal((await another.api('soldiers.card',{id:ap.soldierId})).ok,true);
    assert.equal((await C.c.api('soldiers.card',{id:ap.soldierId})).ok,false);
    assert.equal((await f.api('soldiers.list',{courseId:cid}))._status,401);
    assert.equal((await submit(payload)).code,'BAD_TOKEN');
    if(!HTTP){const row=await db.prepare('SELECT * FROM intake WHERE id=?1').bind(a.id).first();assert.equal(row.payload_box,null);assert.equal(row.receipt_hash,null);const audit=(await db.prepare("SELECT data FROM audit WHERE ev LIKE 'intake_%'").all()).results;assert.ok(!JSON.stringify(audit).includes(a.token)&&!JSON.stringify(audit).includes(payload.contact.phone));}
  });
  await T('INTAKE: revoked link, duplicate personal number, rejection and single-use concurrent submit/approval',async()=>{
    const issue={courseId:cid,departmentId:t1.department_id,teamId:t1.id,days:1}, post=(p,b)=>admin('POST','/admin/intake/'+p,b), f=client();
    const a=await post('create',issue);assert.ok(a.ok);assert.ok((await post('revoke',{id:a.id,courseId:cid})).ok);assert.equal((await f('POST','/intake/check',{token:a.token})).code,'BAD_TOKEN');
    const duplicate=(await admin.api('soldiers.list',{courseId:cid})).data[0].personal_number, b=await post('create',issue);assert.ok(b.ok);
    const data={full_name:'בקשת כפילות סינתטית',personal_number:String(duplicate),gender:'F'};
    assert.ok((await f('POST','/intake/submit',{token:b.token,synthetic:true,data})).ok);
    const before=(await admin.api('soldiers.list',{courseId:cid})).data.length;
    const denied=await post('approve',{id:b.id,courseId:cid});assert.equal(denied.ok,false);assert.equal(denied.code,'DUPLICATE');assert.equal((await admin.api('soldiers.list',{courseId:cid})).data.length,before);
    assert.ok((await post('reject',{id:b.id,courseId:cid})).ok);assert.equal((await post('approve',{id:b.id,courseId:cid}))._status,409);
    const c=await post('create',issue);assert.ok(c.ok);const d1={full_name:'מקביל א סינתטי',personal_number:'991234567892',gender:'F'},d2={...d1,full_name:'מקביל ב סינתטי'};
    const race=await Promise.all([client()('POST','/intake/submit',{token:c.token,synthetic:true,data:d1}),client()('POST','/intake/submit',{token:c.token,synthetic:true,data:d2})]);
    assert.equal(race.filter(x=>x.ok).length,1,JSON.stringify(race.map(x=>x.code||'ok')));
    const ap=await Promise.all([post('approve',{id:c.id,courseId:cid}),post('approve',{id:c.id,courseId:cid})]);assert.ok(ap.some(x=>x.ok),JSON.stringify(ap));assert.equal(new Set(ap.filter(x=>x.ok).map(x=>x.soldierId)).size,1);
    assert.equal((await admin.api('soldiers.list',{courseId:cid})).data.length,before+1);
    if(!HTTP){assert.equal((await db.prepare("SELECT count(*) AS n FROM audit WHERE ev='intake_approved' AND json_extract(data,'$.request')=?1").bind(c.id).first()).n,1);}
  });
  await T('GROUP INTAKE: one link, distinct pending submissions, duplicate and concurrent retry, no overwrite, admin approval and complete field readback',async()=>{
    const issue={courseId:cid,departmentId:t1.department_id,teamId:t1.id,days:1,mode:'group'}, post=(p,b)=>admin('POST','/admin/intake/'+p,b);
    const f1=client(), f2=client(), f3=client(), a=await post('create',issue);
    assert.ok(a.ok,JSON.stringify(a));assert.equal(a.kind,'group');
    assert.equal((await A.c('POST','/admin/intake/create',issue))._status,403);
    const check=f=>f('POST','/intake/check',{token:a.token});
    const send=(f,data,extra)=>f('POST','/intake/submit',{token:a.token,synthetic:true,data},extra);
    const p1={full_name:'חניך קבוצתי סינתטי א',personal_number:'991234567893',gender:'M',enlistment_date:'2026-09-01',pakal:'בדיקה א',contact:{name:'איש קשר דוגמה',phone:'0000000000',profile:{birth_date:'2000-01-01',national_id:'000000001',phone:'0000000002',address:'כתובת דוגמה סינתטית',uniform_size:'M',shirt_size:'L',civil_license:'יש'}}};
    const p2={full_name:'חניך קבוצתי סינתטי ב',personal_number:'991234567894',gender:'F',enlistment_date:'2026-09-02',pakal:'בדיקה ב',contact:{name:'איש קשר נוסף מומצא',relation:'לא צוין',phone:'0000000001'}};
    const p3={...p2,full_name:'בקשה לדחייה סינתטית',personal_number:'991234567895'};
    assert.ok((await check(f1)).ok);
    for(let i=0;i<31;i++) assert.ok((await check(f1)).ok,'valid group link supports shared-network bursts without legacy 30-request limit');
    assert.equal((await send(f1,{...p1,team_id:t2.id}))._status,400);
    assert.equal((await send(f1,{...p1,contact:null}))._status,400);
    for(const [key,value] of [['shirt_size','invalid'],['uniform_size','invalid'],['civil_license','invalid']])assert.equal((await send(f1,{...p1,contact:{...p1.contact,profile:{...p1.contact.profile,[key]:value}}}))._status,400,key);
    assert.equal((await send(f1,{...p1,contact:{name:'בדיקה',phone:'123'}}))._status,400);
    assert.equal((await send(f1,p1,{origin:'https://evil.example'}))._status,403);
    const pre=(await admin.api('soldiers.list',{courseId:cid})).data.length;
    const race=await Promise.all([send(f1,p1),send(f2,p1),send(f3,p2)]);
    assert.ok(race.every(r=>r.ok&&r.submitted),JSON.stringify(race.map(r=>r.code||'ok')));
    assert.ok((await check(f2)).ok,'group token remains valid after first submit');
    assert.ok((await send(f1,{...p1,full_name:'ניסיון כפילות ללא דריסה'})).ok);
    assert.ok((await send(f3,p3)).ok);
    assert.equal((await admin.api('soldiers.list',{courseId:cid})).data.length,pre);
    const list=await admin('GET','/admin/intake/list?courseId='+cid);assert.ok(list.ok);
    const group=list.items.find(x=>x.id===a.id);assert.ok(group&&group.kind==='group'&&group.state==='open'&&!group.token);
    const rows=list.items.filter(x=>[p1.full_name,p2.full_name,p3.full_name].includes(x.name));
    assert.equal(rows.length,3,'three distinct pending requests, never a duplicate');
    assert.equal(new Set(rows.map(x=>x.id)).size,3);assert.ok(rows.every(x=>x.id!==a.id));
    const pending=rows.find(x=>x.name===p1.full_name), second=rows.find(x=>x.name===p2.full_name), rejected=rows.find(x=>x.name===p3.full_name);
    const details=x=>'/admin/intake/detail?courseId='+cid+'&id='+x.id;
    assert.deepEqual((await admin('GET',details(pending))).item.data,{...p1,contact:{...p1.contact,relation:'לא צוין'}});
    assert.deepEqual((await admin('GET',details(second))).item.data,p2);
    for(const f of [f1,A.c,V.c])assert.ok(!(await f('GET',details(pending))).ok);
    if(!HTTP){const claims=(await db.prepare('SELECT * FROM intake_group_claims WHERE group_id=?1').bind(a.id).all()).results;assert.equal(claims.length,3);assert.ok(!JSON.stringify(claims).includes(p1.personal_number));}
    assert.equal((await post('approve',{id:a.id,courseId:cid}))._status,404);
    assert.ok((await post('revoke',{id:a.id,courseId:cid})).ok);
    assert.equal((await check(f1)).code,'BAD_TOKEN');
    assert.equal((await send(f1,{...p1,personal_number:'991234567896'})).code,'BAD_TOKEN');
    assert.ok((await post('reject',{id:rejected.id,courseId:cid})).ok);
    const approved=await post('approve',{id:pending.id,courseId:cid}), approved2=await post('approve',{id:second.id,courseId:cid});
    assert.ok(approved.ok&&approved2.ok,JSON.stringify([approved.code,approved2.code]));
    assert.equal((await post('approve',{id:pending.id,courseId:cid})).soldierId,approved.soldierId);
    const fresh=client();assert.ok((await fresh('POST','/auth/login',{email:'admin@example.test',pin:adminAcc})).ok);
    const all=(await fresh.api('soldiers.list',{courseId:cid})).data;assert.equal(all.length,pre+2);
    for(const [ap,expected] of [[approved,p1],[approved2,p2]]){
      const c=await fresh.api('soldiers.card',{id:ap.soldierId});assert.ok(c.ok);
      const row=c.data.soldier;for(const k of ['full_name','personal_number','gender','enlistment_date','pakal'])assert.equal(row[k],expected[k],k);
      assert.equal(row.team_id,t1.id);assert.equal(row.department_id,t1.department_id);
      assert.equal((await C.c.api('soldiers.card',{id:ap.soldierId})).ok,false);
    }
    assert.ok(!all.some(x=>x.personal_number===p3.personal_number));
    const contact=await fresh.api('emergency.get',{courseId:cid,soldierId:approved.soldierId});assert.ok(contact.ok);assert.equal(contact.data.phone,p1.contact.phone);assert.deepEqual(contact.data.profile,p1.contact.profile);assert.equal(contact.data.relation,'לא צוין');
    assert.ok(!JSON.stringify(all).includes(p1.contact.profile.address),'private profile not present in roster');
    const scoped=await A.c.api('soldiers.card',{id:approved.soldierId});assert.ok(!JSON.stringify(scoped).includes(p1.contact.profile.address),'profile never in commander card');
    assert.equal((await A.c.api('emergency.set',{courseId:cid,soldierId:approved.soldierId,contact:{name:'Synthetic denied',phone:'0000000000',profile:{uniform_size:'L'}}})).ok,false);
    const edit=await fresh.api('emergency.set',{courseId:cid,soldierId:approved.soldierId,contact:{name:p1.contact.name,phone:p1.contact.phone,profile:{uniform_size:'L',shirt_size:'XL'}}});assert.ok(edit.ok,JSON.stringify(edit));
    const updated=await fresh.api('emergency.get',{courseId:cid,soldierId:approved.soldierId});assert.deepEqual(updated.data.profile,{...p1.contact.profile,uniform_size:'L',shirt_size:'XL'});
    assert.equal((await fresh.api('emergency.set',{courseId:cid,soldierId:approved.soldierId,contact:{name:p1.contact.name,phone:p1.contact.phone,profile:{birth_date:'2026-02-30'}}})).ok,false);
    assert.equal((await A.c.api('emergency.get',{courseId:cid,soldierId:approved.soldierId})).ok,false);
  });
  await T('DEPARTMENT GROUP INTAKE: one department, assignment at review, both commander scopes isolated',async()=>{
    const post=(p,b)=>admin('POST','/admin/intake/'+p,b);
    const g=await post('create',{courseId:cid,departmentId:t1.department_id,days:1,mode:'group'});
    assert.ok(g.ok,JSON.stringify(g));assert.equal(t1.department_id,t2.department_id);
    const f=client(), p1={full_name:'שיוך מחלקתי א סינתטי',personal_number:'991234567897',gender:'M',contact:{name:'איש קשר סינתטי',phone:'0000000000'}},p2={...p1,full_name:'שיוך מחלקתי ב סינתטי',personal_number:'991234567898'};
    for(const data of [p1,p2])assert.ok((await f('POST','/intake/submit',{token:g.token,synthetic:true,data})).ok);
    const list=await admin('GET','/admin/intake/list?courseId='+cid);
    const x=list.items.find(v=>v.name===p1.full_name), y=list.items.find(v=>v.name===p2.full_name);
    assert.ok(x&&y);assert.equal(x.teamId,'');assert.equal(y.teamId,'');
    const args={id:x.id,courseId:cid};assert.equal((await post('approve',args))._status,400);
    const foreign=org.teams.find(t=>t.department_id!==t1.department_id);
    assert.ok(foreign);assert.ok(!(await post('approve',{...args,teamId:foreign.id})).ok);
    const x1=await post('approve',{...args,teamId:t1.id}), y1=await post('approve',{id:y.id,courseId:cid,teamId:t2.id});
    assert.ok(x1.ok&&y1.ok,JSON.stringify([x1.code,y1.code]));
    assert.ok((await A.c.api('soldiers.card',{id:x1.soldierId})).ok);assert.ok(!(await C.c.api('soldiers.card',{id:x1.soldierId})).ok);
    assert.ok((await C.c.api('soldiers.card',{id:y1.soldierId})).ok);assert.ok(!(await A.c.api('soldiers.card',{id:y1.soldierId})).ok);
    assert.equal((await admin.api('soldiers.card',{id:y1.soldierId})).data.soldier.team_id,t2.id);
    assert.ok((await post('revoke',{id:g.id,courseId:cid})).ok);
  });
  await T('ENTRY DRAFT: encrypted per-user draft, scope, CAS, no canonical writes and explicit clear',async()=>{
    const post=(f,mode,b)=>f('POST','/api/draft/'+mode,b);
    const base={courseId:cid,domain:'nav'}, list=(await admin.api('soldiers.list',{courseId:cid})).data;
    const own=list.find(s=>s.team_id===t1.id), other=list.find(s=>s.team_id===t2.id);
    const draft={shared:{test_date:'2026-12-01',navigation_type_id:'synthetic'},reason:'',rows:[{id:own.id,base:'',vals:{plan_score:'4'}}]};
    assert.equal((await post(client(),'load',base))._status,401);
    assert.equal((await post(V.c,'load',base))._status,403);
    assert.equal((await post(A.c,'save',{...base,revision:'',draft:{...draft,rows:[{...draft.rows[0],id:other.id}]}}))._status,403);
    assert.equal((await post(A.c,'load',{...base,courseId:'foreign'}))._status,403);
    assert.equal((await A.c('POST','/api/draft/save',{...base,revision:'',draft},{origin:'https://evil.example'}))._status,403);
    assert.ok((await post(A.c,'save',{...base,revision:'',draft})).ok);
    const saved=await post(A.c,'load',base);assert.ok(saved.ok&&saved.revision);assert.deepEqual(saved.draft,draft);
    assert.equal((await post(B.c,'load',base)).draft,null,'different user, same scope');
    assert.equal((await post(admin,'load',base)).draft,null,'admin has separate personal draft');
    const reload=client();assert.ok((await login(reload,A)).ok);assert.deepEqual((await post(reload,'load',base)).draft,draft);
    if(!HTTP){const row=await db.prepare('SELECT box FROM entry_drafts WHERE user_id=?1').bind(A.id).first();assert.ok(row&&row.box&&!row.box.includes('plan_score')&&!row.box.includes(own.id));}
    const revised={...draft,rows:[{...draft.rows[0],vals:{plan_score:'5'}}]};
    const race=await Promise.all([post(A.c,'save',{...base,revision:saved.revision,draft:revised}),post(reload,'save',{...base,revision:saved.revision,draft})]);
    assert.equal(race.filter(x=>x.ok).length,1);assert.equal(race.filter(x=>x.code==='CONFLICT').length,1);
    assert.equal((await post(A.c,'clear',{...base,revision:saved.revision})).code,'CONFLICT');
    const current=await post(A.c,'load',base);assert.ok((await post(A.c,'clear',{...base,revision:current.revision})).ok);
    assert.equal((await post(A.c,'load',base)).draft,null);
    const result=await A.c.api('nav.list',{courseId:cid,from:'2026-12-01',to:'2026-12-01',typeId:'synthetic'});assert.ok(result.ok&&result.data.length===0);
  });
  await T('EVENT DRAFT: independent encrypted drafts for authorized marksmanship events; no canonical results before confirmation',async()=>{
    const draft=(f,mode,b)=>f('POST','/api/draft/'+mode,b);
    const create=async(f,n)=>{const r=await f.api('mk.create',{courseId:cid,mode:'event',data:{request_id:'draft-event-'+n,name:'Synthetic draft event '+n,event_date:'2026-12-31',notes:''}});assert.ok(r.ok,JSON.stringify(r));return r.data.record.id;};
    const e1=await create(A.c,'one'), e2=await create(A.c,'two'), foreign=await create(admin,'foreign');
    const roster=(await admin.api('soldiers.list',{courseId:cid})).data,own=roster.find(s=>s.team_id===t1.id),other=roster.find(s=>s.team_id===t2.id);
    const base=e=>({courseId:cid,domain:'mk/'+e}), body=(e,id,v)=>({shared:{event_id:e},reason:'',rows:[{id,base:'',vals:{examiner_score:v}}]});
    assert.equal((await draft(V.c,'load',base(e1)))._status,403);
    assert.equal((await draft(B.c,'load',base(e1)))._status,403,'non-owner cannot load event draft');
    assert.equal((await draft(A.c,'load',base(foreign)))._status,403,'foreign event cannot be used as a draft key');
    assert.equal((await draft(A.c,'save',{...base(e1),revision:'',draft:body(e2,own.id,'70')}))._status,400,'payload must bind to the selected event');
    assert.equal((await draft(A.c,'save',{...base(e1),revision:'',draft:body(e1,other.id,'70')}))._status,403);
    const d1=body(e1,own.id,'70'),d2=body(e2,own.id,'80');
    const r1=await draft(A.c,'save',{...base(e1),revision:'',draft:d1}),r2=await draft(A.c,'save',{...base(e2),revision:'',draft:d2});
    assert.ok(r1.ok&&r2.ok,JSON.stringify([r1,r2]));
    assert.deepEqual((await draft(A.c,'load',base(e1))).draft,d1);assert.deepEqual((await draft(A.c,'load',base(e2))).draft,d2);
    assert.equal((await draft(admin,'load',base(e1))).draft,null,'admin cannot read another account draft');
    const results=await A.c.api('mk.list',{courseId:cid,opts:{eventId:e1}});assert.ok(results.ok&&results.data.length===0,'draft creates no final record');
    assert.ok((await draft(A.c,'clear',{...base(e1),revision:r1.revision})).ok);
    assert.equal((await draft(A.c,'load',base(e1))).draft,null);assert.deepEqual((await draft(A.c,'load',base(e2))).draft,d2);
    assert.ok((await draft(A.c,'clear',{...base(e2),revision:r2.revision})).ok);
  });
  await T('NEW EVENT DRAFT: default-present whole scoped roster, stable request identity, independent forms and no canonical event until final confirmation',async()=>{
    const post=(f,m,b)=>f('POST','/api/draft/'+m,b), all=(await admin.api('soldiers.list',{courseId:cid})).data;
    const roster=all.filter(s=>s.active&&s.team_id===t1.id), other=all.find(s=>s.active&&s.team_id===t2.id);assert.ok(roster.length&&other);
    const rows=roster.map((s,i)=>({id:s.id,base:'',vals:{absent:i===0?'1':'0'}})),common={request_id:'rsynthetic-event-123',scope_type:'team',scope_id:t1.id,confirmed:'0'}, base=d=>({courseId:cid,domain:d});
    const attendance={shared:{...common,event_date:'2090-01-05',activity_type_id:''},reason:'',rows},march={shared:{...common,request_id:'rsynthetic-event-456',march_date:'2090-01-06',location:'Synthetic example',km_no_stretcher:'',km_stretcher:''},reason:'',rows};
    const a=base('attendance/new'),m=base('marches/new');
    assert.equal((await post(V.c,'load',a))._status,403);assert.equal((await post(A.c,'save',{...a,revision:'',draft:{...attendance,rows:rows.slice(1)}}))._status,403,'missing roster member rejected');
    assert.equal((await post(A.c,'save',{...a,revision:'',draft:{...attendance,shared:{...attendance.shared,scope_type:'course',scope_id:cid}}}))._status,403,'commander cannot draft entire course');
    assert.equal((await post(A.c,'save',{...a,revision:'',draft:{...attendance,rows:[...rows,{id:other.id,base:'',vals:{absent:'1'}}]}}))._status,403);
    const aa=await post(A.c,'save',{...a,revision:'',draft:attendance}),mm=await post(A.c,'save',{...m,revision:'',draft:march});assert.ok(aa.ok&&mm.ok,JSON.stringify([aa,mm]));
    assert.deepEqual((await post(A.c,'load',a)).draft,attendance);assert.deepEqual((await post(A.c,'load',m)).draft,march);assert.equal((await post(admin,'load',a)).draft,null);
    const events=await A.c.api('attendance.events',{courseId:cid});assert.ok(events.ok&&!events.data.some(e=>e.event_date==='2090-01-05'));
    const marches=await A.c.api('marches.list',{courseId:cid});assert.ok(marches.ok&&!marches.data.some(e=>e.march_date==='2090-01-06'));
    const data={request_id:march.shared.request_id,march_date:march.shared.march_date,location:march.shared.location,scope_type:'team',scope_id:t1.id,km_no_stretcher:1,km_stretcher:0,absent:[{soldier_id:roster[0].id}]};
    const rejected=await A.c.api('marches.create',{courseId:cid,data,expectedRoster:roster.slice(1).map(s=>s.id)});assert.equal(rejected.code,'CONFLICT','final confirmation cannot silently change the reviewed roster');
    const arg={courseId:cid,data,expectedRoster:roster.map(s=>s.id)}, first=await A.c.api('marches.create',arg),retry=await A.c.api('marches.create',arg);assert.ok(first.ok&&retry.ok&&retry.data.duplicate,JSON.stringify([first,retry]));assert.equal(first.data.march.id,retry.data.march.id);
    const fin=await A.c.api('marches.list',{courseId:cid,opts:{marchId:first.data.march.id,includeRoster:true}});assert.ok(fin.ok&&fin.data.length===1);assert.equal(fin.data[0].roster.length,roster.length);assert.equal(fin.data[0].roster.filter(r=>!r.present).length,1);
    assert.ok((await post(A.c,'clear',{...a,revision:aa.revision})).ok);assert.deepEqual((await post(A.c,'load',m)).draft,march);assert.ok((await post(A.c,'clear',{...m,revision:mm.revision})).ok);
  });
  await T('QUALIFICATION DRAFT: separate definitions, assignment/role scope, stale final guard and exact canonical history',async()=>{
    const post=(f,m,b)=>f('POST','/api/draft/'+m,b), roster=(await admin.api('soldiers.list',{courseId:cid})).data,own=roster.find(s=>s.active&&s.team_id===t1.id),other=roster.find(s=>s.active&&s.team_id===t2.id);
    const define=async(name,ids)=>{const r=await admin.api('qual.define',{courseId:cid,data:{name:'Synthetic qualification '+name+stamp,completion_terms:'Synthetic test only',scope_type:'individual',soldier_ids:ids}});assert.ok(r.ok,JSON.stringify(r));return r.data.qualification.id;};
    const q1=await define('one',[own.id,other.id]),q2=await define('two',[own.id]);
    const list=async(f,q)=>(await f.api('qual.assignments',{courseId:cid,opts:{qualificationId:q}})).data;
    const a=(await list(A.c,q1))[0], b=(await list(A.c,q2))[0], foreign=(await list(admin,q1)).find(x=>x.soldier_id===other.id);assert.equal(a.soldier_id,own.id);
    const base=q=>({courseId:cid,domain:'qual/'+q}), row=x=>({id:x.soldier_id,base:String(x.updated_at),vals:{assignment_id:x.id,prior_status:x.status,prior_date:x.completion_date||''}}), make=(q,x)=>({shared:{qualification_id:q,status:'completed',completion_date:'2090-02-10',confirmed:'0'},reason:'Synthetic',rows:[row(x)]});
    const d1=make(q1,a),d2=make(q2,b);
    assert.equal((await post(V.c,'load',base(q1)))._status,403);
    assert.equal((await post(A.c,'load',base('missing')))._status,403);
    assert.equal((await post(A.c,'save',{...base(q1),draft:make(q1,foreign),revision:''}))._status,403);
    assert.equal((await post(A.c,'save',{...base(q1),draft:d2,revision:''}))._status,403);
    assert.equal((await post(A.c,'save',{...base(q1),draft:make(q1,b),revision:''}))._status,403);
    const s1=await post(A.c,'save',{...base(q1),draft:d1,revision:''}),s2=await post(A.c,'save',{...base(q2),draft:d2,revision:''});assert.ok(s1.ok&&s2.ok,JSON.stringify([s1,s2]));
    assert.deepEqual((await post(A.c,'load',base(q1))).draft,d1);assert.deepEqual((await post(A.c,'load',base(q2))).draft,d2);assert.equal((await post(admin,'load',base(q1))).draft,null);assert.equal((await post(B.c,'load',base(q1))).draft,null);
    assert.deepEqual((await list(A.c,q1))[0],a,'draft cannot write canonical assignment or history');
    const patch={status:'completed',completion_date:'2090-02-10'},arg={courseId:cid,id:a.id,patch,expected_updated_at:a.updated_at,reason:'Synthetic',expectedQualification:{qualificationId:q1,soldierId:own.id}};
    assert.equal((await A.c.api('qual.update',{...arg,expectedQualification:{qualificationId:q2,soldierId:own.id}})).code,'CONFLICT');
    assert.ok(!(await C.c.api('qual.update',arg)).ok);
    const confirmed={...d1,shared:{...d1.shared,confirmed:'1'}},c=await post(A.c,'save',{...base(q1),draft:confirmed,revision:s1.revision});assert.ok(c.ok);
    const update=await A.c.api('qual.update',arg);assert.ok(update.ok,JSON.stringify(update));const final=(await list(A.c,q1))[0];assert.equal(final.status,'completed');assert.equal(final.completion_date,patch.completion_date);assert.equal(final.history.length,a.history.length+1);
    assert.deepEqual((await post(A.c,'load',base(q1))).draft,confirmed,'stable base is retained across confirmation/reload');
    const stale=await A.c.api('qual.update',{...arg,patch:{status:'in_progress'}});assert.equal(stale.code,'CONFLICT');assert.deepEqual((await list(A.c,q1))[0],final);
    assert.ok((await post(A.c,'clear',{...base(q1),revision:c.revision})).ok);assert.deepEqual((await post(A.c,'load',base(q2))).draft,d2);
    assert.ok((await admin.api('qual.setActive',{id:q2,active:false,reason:'Synthetic'})).ok);
    assert.equal((await post(A.c,'load',base(q2)))._status,403);
    assert.equal((await A.c.api('qual.update',{...arg,id:b.id,expected_updated_at:b.updated_at,expectedQualification:{qualificationId:q2,soldierId:own.id}})).code,'CONFLICT');
  });
  await T('PERSONAL DRAFT: four isolated domains, exact scoped soldier, frozen request and canonical idempotent result',async()=>{
    const post=(f,m,b)=>f('POST','/api/draft/'+m,b), all=(await admin.api('soldiers.list',{courseId:cid})).data,own=all.find(s=>s.active&&s.team_id===t1.id),other=all.find(s=>s.active&&s.team_id===t2.id);
    const exam=await admin.api('exams.defCreate',{courseId:cid,data:{name:'Synthetic personal draft '+stamp}});assert.ok(exam.ok,JSON.stringify(exam));
    const base=k=>({courseId:cid,domain:k+'/personal'}), mk=(k,vals,id=own.id)=>({shared:{request_id:'rsynthetic-personal-'+k+'-'+stamp,confirmed:'0'},reason:'',rows:[{id,base:'',vals}]}), draft={
      exams:mk('exams',{exam_id:exam.data.id,attempt:'A',attempt_date:'2090-03-01',score:'73'}),
      fitness:mk('fitness',{test_date:'2090-03-02',notes:'x'.repeat(1000)}),
      nav:mk('nav',{test_date:'2090-03-03'}),
      readiness:mk('readiness',{status:'fit_with_restrictions',restrictions:'Synthetic test only',start_date:'2090-03-04',next_review_date:''})
    };
    assert.equal((await post(V.c,'load',base('exams')))._status,403);
    assert.equal((await post(A.c,'save',{...base('exams'),revision:'',draft:{...draft.exams,rows:[{...draft.exams.rows[0],id:other.id}]}}))._status,403);
    assert.equal((await post(A.c,'save',{...base('exams'),revision:'',draft:{...draft.exams,rows:[]}}))._status,400);
    assert.equal((await post(A.c,'save',{...base('exams'),revision:'',draft:{...draft.exams,rows:[{...draft.exams.rows[0],vals:{score:'73',private_note:'invalid'}}]}}))._status,400);
    assert.equal((await post(A.c,'save',{...base('fitness'),revision:'',draft:mk('fitness',{notes:'x'.repeat(1001)})}))._status,400);
    const revs={};for(const k of Object.keys(draft)){const r=await post(A.c,'save',{...base(k),revision:'',draft:draft[k]});assert.ok(r.ok,JSON.stringify(r));revs[k]=r.revision;assert.deepEqual((await post(A.c,'load',base(k))).draft,draft[k]);assert.equal((await post(B.c,'load',base(k))).draft,null);}
    const records=async()=>{const r=await A.c.api('exams.attempts',{courseId:cid,opts:{}});assert.ok(r.ok);return r.data.filter(x=>x.exam_id===exam.data.id&&x.soldier_id===own.id);};assert.equal((await records()).length,0);
    const confirmed={...draft.exams,shared:{...draft.exams.shared,confirmed:'1'}},conf=await post(A.c,'save',{...base('exams'),revision:revs.exams,draft:confirmed});assert.ok(conf.ok);assert.deepEqual((await post(A.c,'load',base('exams'))).draft,confirmed);
    const args={courseId:cid,data:{...confirmed.rows[0].vals,soldier_id:own.id,request_id:confirmed.shared.request_id,score:73}},a=await A.c.api('exams.attempt',args),b=await A.c.api('exams.attempt',args);assert.ok(a.ok&&b.ok&&b.data.duplicate,JSON.stringify([a,b]));assert.equal(a.data.record.id,b.data.record.id);
    const final=await records();assert.equal(final.length,1);assert.equal(final[0].score,73);assert.equal(final[0].attempt,'A');
    assert.ok((await post(A.c,'clear',{...base('exams'),revision:conf.revision})).ok);assert.equal((await post(A.c,'load',base('exams'))).draft,null);
    for(const k of ['fitness','nav','readiness']){assert.deepEqual((await post(A.c,'load',base(k))).draft,draft[k]);assert.ok((await post(A.c,'clear',{...base(k),revision:revs[k]})).ok);}
  });
  await T('PERIOD REPORT: exact date window, domain data, team comparison and no private record rows',async()=>{
    const args={courseId:cid,spec:{periodic:true,by:'team',from:'2090-01-01',to:'2090-01-31'}};
    const r=await admin.api('reports.preview',args);assert.ok(r.ok,JSON.stringify(r).slice(0,200));const d=r.data.data;
    assert.equal(d.filters.from,args.spec.from);assert.equal(d.filters.to,args.spec.to);
    assert.ok(d.kpis.filter(x=>x.key!=='soldiers').every(x=>x.value===null));
    assert.ok(d.trends.every(t=>t.points.length===0&&!t.available));
    assert.ok(d.bars.every(b=>b.items.length===0&&!b.available));assert.ok(d.bars.every(b=>b.title.includes('צוות')));
    assert.ok(!d.insights.some(x=>x.kind==='trend'||x.kind==='group_gap'));assert.equal(d.achievements.length,0);assert.equal(d.scatter.points.length,0);assert.equal(d.radar.length,0);
    const rev=await admin.api('reports.preview',{courseId:cid,spec:{periodic:true,from:'2090-02-01',to:'2090-01-01'}});assert.equal(rev.ok,false);
    const scoped=await A.c.api('reports.preview',{courseId:cid,spec:{periodic:true,by:'team',from:'2026-01-01',to:'2026-12-31'}});
    assert.ok(scoped.ok);assert.ok(scoped.data.data.bars.every(b=>b.items.every(v=>v.label===t1.name)));
    const fromAll=await admin.api('reports.preview',{courseId:cid,spec:{periodic:true,from:'2026-01-01',to:'2026-12-31'}});
    assert.ok(fromAll.ok);assert.ok(fromAll.data.data.trends.some(t=>t.points.length>0),'real synthetic dates yield data');
    const vm=require('vm'), root=path.join(__dirname,'..'), assets=path.join(root,'backend_next','assets'), ctx=vm.createContext({window:{},TextEncoder,atob,Uint8Array,DataView,console});
    ctx.RK_FONTS={metrics:JSON.parse(fs.readFileSync(path.join(assets,'font_metrics.json'),'utf8')),regular:fs.readFileSync(path.join(assets,'report_font_regular.ttf')).toString('base64'),bold:fs.readFileSync(path.join(assets,'report_font_bold.ttf')).toString('base64')};
    vm.runInContext(fs.readFileSync(path.join(root,'native','reportkit.js'),'utf8')+'\n'+fs.readFileSync(path.join(root,'native','insight.js'),'utf8'),ctx);
    const model=ctx.window.__insight.periodModel(fromAll.data.data,{from:'2026-01-01',to:'2026-12-31',by:'department'},['navigation','fitness','attendance','exams','marksmanship','marches'],'קורס סינתטי');
    assert.equal(model.kpis.length,7);assert.ok(model.trends.length);const pdf=Buffer.from(ctx.window.__insight.periodPdf(model));
    assert.equal(pdf.subarray(0,5).toString(),'%PDF-');assert.match(pdf.subarray(-16).toString(),/%%EOF/);assert.ok(pdf.length>10000);
    if(process.env.MASLUL_PERIOD_PDF)fs.writeFileSync(process.env.MASLUL_PERIOD_PDF,pdf);

  });
  await T('COMPLETION QUEUE: attendance roll status, exact scoped absence, complementary suppression',async()=>{
    const rows=(await admin.api('soldiers.list',{courseId:cid,opts:{active:true}})).data, own=rows.filter(s=>s.team_id===t1.id), foreign=rows.find(s=>s.team_id===t2.id);
    assert.ok(own.length>=2&&foreign);
    const type=(await admin.api('acttypes.list',{courseId:cid})).data.find(t=>t.active).id;
    const created=await admin.api('attendance.create',{courseId:cid,data:{request_id:'cq-att-'+stamp,event_date:'2091-11-14',activity_type_id:type,scope_type:'course',scope_id:cid,absent:[{soldier_id:own[0].id},{soldier_id:own[1].id},{soldier_id:foreign.id}]}});
    assert.ok(created.ok,JSON.stringify(created));const eventId=created.data.event.id;
    const roll=async(who)=>(await who.api('attendance.roll',{courseId:cid,eventId})).data;
    const r=(await roll(admin)).find(x=>x.soldier_id===own[1].id);assert.equal(r.record_status,'active');assert.equal(r.present,false);
    assert.ok((await admin.api('record.cancel',{table:'AttendanceRecords',id:r.id,reason:'Synthetic regression'})).ok);
    assert.equal((await roll(admin)).find(x=>x.id===r.id).record_status,'cancelled');
    assert.deepEqual((await roll(A.c)).filter(x=>x.present===false).map(x=>x.soldier_id),[own[0].id]);
    assert.ok((await roll(A.c)).every(x=>x.record_status==='active'&&own.some(s=>s.id===x.soldier_id)));
    const vm=require('vm'),ctx=vm.createContext({window:{}});vm.runInContext(fs.readFileSync(path.join(__dirname,'../native/entry.js'),'utf8'),ctx);
    const proj=c=>JSON.parse(JSON.stringify(ctx.completionGroupCounts(c)));
    assert.deepEqual(proj({soldiers:4,complete:0,incomplete:4}),{total:'—',complete:'—',incomplete:'—'});
    assert.deepEqual(proj({soldiers:10,complete:9,incomplete:1}),{total:10,complete:'—',incomplete:'—'});
    assert.deepEqual(proj({soldiers:10,complete:5,incomplete:5}),{total:10,complete:5,incomplete:5});
    assert.deepEqual(proj({soldiers:5,complete:0,incomplete:5}),{total:5,complete:0,incomplete:5});
  });
  await T('PERIOD PARTICIPATION: exact attendance/march results, missing month, small/foreign groups and complementary suppression',async()=>{
    const roster=(await admin.api('soldiers.list',{courseId:cid})).data.filter(x=>x.active&&x.record_status!=='cancelled'),mine=roster.filter(x=>x.team_id===t1.id),types=await admin.api('acttypes.list',{courseId:cid});assert.ok(types.ok&&mine.length>=5&&roster.length>=10);const type=types.data.find(t=>t.active).id, unitCounts=new Map();
    roster.forEach(s=>{if(s.team_id)unitCounts.set(s.team_id,(unitCounts.get(s.team_id)||0)+1);});assert.ok([...unitCounts.values()].every(n=>n>=5)&&unitCounts.size>=3,'synthetic baseline has three or more eligible teams');
    for(const [month,abs] of [['01',[]],['02',[{soldier_id:mine[0].id}]],['03',[]]]){
      const shared={scope_type:'course',scope_id:cid,absent:abs};
      const att=await admin.api('attendance.create',{courseId:cid,data:{...shared,request_id:'period-att-'+month+'-'+stamp,event_date:'2092-'+month+'-05',activity_type_id:type}});assert.ok(att.ok,JSON.stringify(att));
      const march=await admin.api('marches.create',{courseId:cid,data:{...shared,request_id:'period-march-'+month+'-'+stamp,march_date:'2092-'+month+'-06',location:'Synthetic',km_no_stretcher:1,km_stretcher:0}});assert.ok(march.ok,JSON.stringify(march));
    }
    const report=async(who,from,to,by='team')=>{const r=await who.api('reports.preview',{courseId:cid,spec:{periodic:true,from,to,by}});assert.ok(r.ok,JSON.stringify(r));return r.data.data;};
    const all=await report(admin,'2092-01-01','2092-03-31'),feb=await report(admin,'2092-02-01','2092-02-29'),jan=await report(admin,'2092-01-01','2092-01-31'),own=await report(A.c,'2092-02-01','2092-02-29'),other=await report(C.c,'2092-01-01','2092-01-31'),dept=await report(admin,'2092-01-01','2092-01-31','department');
    for(const k of ['attendance','marches']){
      const t=all.trends.find(x=>x.key===k);assert.equal(t.available,true);assert.deepEqual(t.points.map(x=>[x.period,x.mean,x.n,x.soldiers]),[['2092-01',100,roster.length,roster.length],['2092-03',100,roster.length,roster.length]]);
      assert.deepEqual(feb.trends.find(x=>x.key===k).points,[],'single absence month suppressed, no value/count');assert.equal(feb.kpis.find(x=>x.key===k).value,null);
      const j=jan.bars.find(x=>x.key===k);assert.equal(j.metric,'participation');assert.equal(j.items.length,unitCounts.size);assert.ok(j.items.every(x=>x.value===100&&x.n>=5));
      const f=feb.bars.find(x=>x.key===k);assert.equal(f.items.length,unitCounts.size-2,'complementary suppression hides second team');assert.ok(!f.items.some(x=>x.label===t1.name));assert.ok(f.items.every(x=>x.value===100&&x.n>=5));assert.ok(f.hidden_note);
      assert.deepEqual(own.bars.find(x=>x.key===k).items,[]);assert.deepEqual(own.trends.find(x=>x.key===k).points,[]);
      assert.deepEqual(other.bars.find(x=>x.key===k).items,[{n:roster.filter(s=>s.team_id===t2.id).length,label:t2.name,value:100}]);
      assert.ok(dept.bars.find(x=>x.key===k).items.every(x=>x.value===100&&x.n>=5));
    }
    for(const s of roster){assert.ok(!JSON.stringify(all).includes(s.id),'no individual id');assert.ok(!JSON.stringify(all).includes(s.full_name),'no individual name');}
    const vm=require('vm'),root=path.join(__dirname,'..'),assets=path.join(root,'backend_next','assets'),ctx=vm.createContext({window:{},TextEncoder,atob,Uint8Array,DataView,console});
    ctx.RK_FONTS={metrics:JSON.parse(fs.readFileSync(path.join(assets,'font_metrics.json'),'utf8')),regular:fs.readFileSync(path.join(assets,'report_font_regular.ttf')).toString('base64'),bold:fs.readFileSync(path.join(assets,'report_font_bold.ttf')).toString('base64')};
    vm.runInContext(fs.readFileSync(path.join(root,'native','reportkit.js'),'utf8')+'\n'+fs.readFileSync(path.join(root,'native','insight.js'),'utf8'),ctx);
    const ui=ctx.window.__insight,model=ui.periodModel(all,{from:'2092-01-01',to:'2092-03-31',by:'team'},['attendance','marches'],'קורס סינתטי');assert.deepEqual(Array.from(model.trends,x=>x.key),['attendance','marches']);
    for(const t of model.trends){const v=ui.periodSeries(t);assert.equal(v.gap,true);assert.equal(v.points.length,2);assert.deepEqual(Array.from(v.chunks[0],x=>x.mean),[100,null,100]);}
    const pdf=Buffer.from(ui.periodPdf(model));assert.equal(pdf.subarray(0,5).toString(),'%PDF-');assert.match(pdf.subarray(-16).toString(),/%%EOF/);if(process.env.MASLUL_PERIOD_PARTICIPATION_PDF)fs.writeFileSync(process.env.MASLUL_PERIOD_PARTICIPATION_PDF,pdf);
  });
  await T('OWNER structure: new course one department, four assignment cohorts, existing course untouched',async()=>{
    const before=await admin.api('courses.org',{courseId:cid}), c=await admin.api('courses.create',{name:'מחלקה אחת סינתטית '+stamp,start_date:'2027-03-01',structure:'one_department_four'});assert.ok(c.ok);
    const o=await admin.api('courses.org',{courseId:c.data.id});assert.ok(o.ok);assert.equal(o.data.departments.length,1);assert.equal(o.data.teams.length,4);assert.ok(o.data.teams.every(t=>t.department_id===o.data.departments[0].id));assert.deepEqual((await admin.api('courses.org',{courseId:cid})).data,before.data);
  });
  await T('OWNER ACCEPTANCE API: shared intake, four real scoped accounts, canonical results, scoped aggregate and audited actual PDF',async()=>{
    const c=await admin.api('courses.create',{name:'Synthetic acceptance four '+stamp,start_date:'2027-03-01',structure:'one_department_four'});assert.ok(c.ok);const id=c.data.id,o=(await admin.api('courses.org',{courseId:id})).data,dep=o.departments[0].id,teams=o.teams;assert.equal(teams.length,4);
    const g=await admin('POST','/admin/intake/create',{courseId:id,departmentId:dep,days:1,mode:'group'});assert.ok(g.ok,JSON.stringify(g));const groups=[], users=[];
    // Exactly four fictional applicants on the SAME invitation; remaining synthetic records are entered via the existing manual card path.
    for(let i=0;i<4;i++){const data={full_name:'Synthetic acceptance applicant '+i,personal_number:'99001000000'+i,gender:'M',contact:{name:'Synthetic contact',phone:'0000000000'}}, f=client();assert.ok((await f('POST','/intake/submit',{token:g.token,synthetic:true,data})).ok);groups.push({data,ids:[]});}
    const pending=await admin('GET','/admin/intake/list?courseId='+id);assert.equal(pending.items.filter(x=>groups.some(z=>z.data.full_name===x.name)).length,4);assert.deepEqual((await admin.api('soldiers.list',{courseId:id})).data,[],'pending intake is not a canonical card');
    for(let i=0;i<4;i++){const t=teams[i],z=groups[i],row=pending.items.find(x=>x.name===z.data.full_name),a=await admin('POST','/admin/intake/approve',{id:row.id,courseId:id,teamId:t.id});assert.ok(a.ok,JSON.stringify(a));z.ids.push(a.soldierId);
      for(let j=1;j<=4;j++){const r=await admin.api('soldiers.create',{courseId:id,data:{full_name:'Synthetic acceptance '+i+' '+j,personal_number:'9900200000'+i+j,gender:'F',department_id:dep,team_id:t.id}});assert.ok(r.ok,JSON.stringify(r));z.ids.push(r.data.id);}
      users.push(await addPerson('owner4-'+i,'Synthetic commander '+i,'owner4-'+i+'-'+stamp+'@example.test',{role:'commander',courseIds:[id],unitIds:[],scope:{type:'team',id:t.id}}));
    }
    const roster=(await admin.api('soldiers.list',{courseId:id})).data;assert.equal(roster.length,20);assert.equal(new Set(users.map(u=>u.c.jar.c)).size,4);
    const def=await admin.api('exams.defCreate',{courseId:id,data:{name:'Synthetic acceptance exam'}});assert.ok(def.ok,JSON.stringify(def));const eid=def.data.id, date='2094-04-03', preview={courseId:id,spec:{periodic:true,by:'team',from:'2094-04-01',to:'2094-04-30'}}, gate={courseId:id,req:{kind:'course',format:'pdf',scope:'period synthetic'}};
    for(let i=0;i<4;i++){
      const u=users[i],own=groups[i],foreign=groups[(i+1)%4];assert.deepEqual((await u.c.api('soldiers.list',{courseId:id})).data.map(s=>s.id).sort(),own.ids.slice().sort());
      assert.ok((await u.c.api('soldiers.card',{id:own.ids[0]})).ok);assert.equal((await u.c.api('soldiers.card',{id:foreign.ids[0]})).ok,false);
      const dir=(await u.c.api('soldiers.list',{courseId:id,opts:{directory:true}})).data;assert.equal(dir.length,20);assert.ok(dir.slice(0,5).every(x=>x.assigned_to_me));assert.ok(dir.slice(5).every(x=>!x.assigned_to_me&&!('personal_number' in x)));
      const arg=sid=>({courseId:id,data:{request_id:'owner4-'+i+'-'+sid,exam_id:eid,soldier_id:sid,attempt:'A',attempt_date:date,score:70+i}});
      assert.equal((await u.c.api('exams.attempt',arg(foreign.ids[0]))).ok,false,'foreign entry denied');assert.equal((await u.c.api('reports.preview',{...preview,courseId:cid})).ok,false,'cross-course report denied');assert.equal((await u.c.api('reports.exportAuthorize',gate)).ok,false,'full export remains admin-only');
      for(const sid of own.ids){const r=await u.c.api('exams.attempt',arg(sid));assert.ok(r.ok,JSON.stringify(r));}const repeat=await u.c.api('exams.attempt',arg(own.ids[0]));assert.ok(repeat.ok&&repeat.data.duplicate);
      assert.ok((await login(u.c,u)).ok,'fresh sign-in');const attempts=(await u.c.api('exams.attempts',{courseId:id,opts:{}})).data;assert.equal(attempts.length,5);assert.ok(attempts.every(x=>own.ids.includes(x.soldier_id)&&x.score===70+i));
      const r=await u.c.api('reports.preview',preview);assert.ok(r.ok,JSON.stringify(r));const m=r.data.data;assert.equal(m.kpis.find(x=>x.key==='exams').value,70+i);assert.deepEqual(m.bars.find(x=>x.key==='exams').items,[{label:teams[i].name,value:70+i,n:5}]);assert.ok(m.trends.find(x=>x.key==='exams').points.every(x=>x.mean===70+i));
      for(const s of roster)assert.ok(!JSON.stringify(m).includes(s.id)&&!JSON.stringify(m).includes(s.full_name),'aggregate excludes personal identity');
    }
    const r=await admin.api('reports.preview',preview);assert.ok(r.ok);assert.equal(r.data.data.kpis.find(x=>x.key==='exams').value,(70+71+72+73)/4);assert.equal(r.data.data.bars.find(x=>x.key==='exams').items.length,4);
    const vm=require('vm'),root=path.join(__dirname,'..'),assets=path.join(root,'backend_next','assets'),ctx=vm.createContext({window:{},TextEncoder,atob,Uint8Array,DataView,console});ctx.RK_FONTS={metrics:JSON.parse(fs.readFileSync(path.join(assets,'font_metrics.json'),'utf8')),regular:fs.readFileSync(path.join(assets,'report_font_regular.ttf')).toString('base64'),bold:fs.readFileSync(path.join(assets,'report_font_bold.ttf')).toString('base64')};vm.runInContext(fs.readFileSync(path.join(root,'native','reportkit.js'),'utf8')+'\n'+fs.readFileSync(path.join(root,'native','insight.js'),'utf8'),ctx);const u=ctx.window.__insight,bytes=Buffer.from(u.periodPdf(u.periodModel(r.data.data,preview.spec,['exams'],'Synthetic acceptance'))),pages=(bytes.toString('latin1').match(/\/Type\s*\/Page[^s]/g)||[]).length,sha256=require('crypto').createHash('sha256').update(bytes).digest('hex');assert.ok(pages>0&&bytes.subarray(0,5).toString()==='%PDF-');
    const auth=await admin.api('reports.exportAuthorize',gate);assert.ok(auth.ok,JSON.stringify(auth));const complete=await admin.api('reports.exportComplete',{courseId:id,req:{ticket:auth.data.ticket,sha256,bytes:bytes.length,pages}});assert.ok(complete.ok,JSON.stringify(complete));const audit=await admin.api('audit.list',{courseId:id});assert.ok(audit.ok&&audit.data.some(x=>x.action==='REPORT_EXPORT_COMPLETED'&&JSON.parse(x.after_json).sha256===sha256));
    assert.ok((await admin('POST','/admin/intake/revoke',{id:g.id,courseId:id})).ok);
  });
  if(!HTTP) await T('INTAKE: version-one D1 upgrade retains rows; feature disabled fails closed; expired token denied',async()=>{
    const sch=await imp('schema.js'),{D1}=require('./lib/d1_shim.js'), old=new D1();
    for(const sql of sch.SCHEMA.filter(s=>!s.includes('intake')&&!s.includes('entry_drafts')&&!s.startsWith('UPDATE schema_version'))) await old.prepare(sql.replace('VALUES (1, 4)','VALUES (1, 1)')).run();
    await old.prepare("INSERT INTO meta(tbl,ver) VALUES ('preserved',17)").run();await sch.ensureSchema(old);assert.equal((await old.prepare('SELECT v FROM schema_version').first()).v,4);assert.equal((await old.prepare("SELECT ver FROM meta WHERE tbl='preserved'").first()).ver,17);assert.equal((await old.prepare('SELECT count(*) AS n FROM intake').first()).n,0);assert.equal((await old.prepare('SELECT count(*) AS n FROM intake_groups').first()).n,0);assert.equal((await old.prepare('SELECT count(*) AS n FROM intake_group_claims').first()).n,0);
    const old2=new D1();for(const sql of sch.SCHEMA.filter(s=>!s.includes('intake_groups')&&!s.includes('intake_group_claims')&&!s.includes('entry_drafts')&&!s.startsWith('UPDATE schema_version')))await old2.prepare(sql.replace('VALUES (1, 4)','VALUES (1, 2)')).run();
    await old2.prepare("INSERT INTO intake(id,token_hash,course_id,department_id,team_id,state,expires_at,created_at,created_by) VALUES ('preserved','fakehash','test','d','t','open',1000,0,'synthetic')").run();
    await sch.ensureSchema(old2);assert.equal((await old2.prepare("SELECT state FROM intake WHERE id='preserved'").first()).state,'open');assert.equal((await old2.prepare('SELECT v FROM schema_version').first()).v,4);
    env.INTAKE_SYNTHETIC_TEST='0';try{assert.equal((await client()('POST','/intake/check',{token:'a'.repeat(43)}))._status,403);}finally{env.INTAKE_SYNTHETIC_TEST='1';}
    const a=await admin('POST','/admin/intake/create',{courseId:cid,departmentId:t1.department_id,teamId:t1.id,days:1});assert.ok(a.ok);const hash=await U.sha256Hex('intake-v1|'+a.token);
    await db.prepare('UPDATE intake SET expires_at=?1 WHERE token_hash=?2').bind(clock-1,hash).run();assert.equal((await client()('POST','/intake/check',{token:a.token})).code,'BAD_TOKEN');
    const g=await admin('POST','/admin/intake/create',{courseId:cid,departmentId:t1.department_id,teamId:t1.id,days:1,mode:'group'});assert.ok(g.ok);await db.prepare('UPDATE intake_groups SET expires_at=?1 WHERE id=?2').bind(clock-1,g.id).run();assert.equal((await client()('POST','/intake/check',{token:g.token})).code,'BAD_TOKEN');
  });

  await T('S18 security headers on API responses', async () => { const r = await admin('GET', '/auth/me'); for (const [k, v] of [['x-content-type-options', 'nosniff'], ['x-frame-options', 'DENY'], ['referrer-policy', 'no-referrer']]) assert.equal(r._h.get(k), v); assert.match(r._h.get('content-security-policy'), /default-src 'self'/); assert.match(r._h.get('strict-transport-security'), /max-age/); assert.equal(r._h.get('cache-control'), 'no-store'); });
  if (!HTTP) {
    await T('S19 Free-plan query budget: every request stays far below 50 D1 statements per invocation; row counts recorded', async () => {
      assert.ok(stats.maxStatements <= 25, 'max statements in one request = ' + stats.maxStatements); const top = Object.entries(stats.perRoute).sort((a, b) => b[1].maxRowsRead - a[1].maxRowsRead).slice(0, 6); console.log('     budget: max statements/request =', stats.maxStatements, ' max rows read =', stats.maxRowsRead, ' max rows written =', stats.maxRowsWritten); top.forEach(([k, v]) => console.log('     ', k.padEnd(28), JSON.stringify(v))); });
    await T('S20 expiry: idle (60 min) and absolute (12 h) session limits are enforced on the server', async () => {
      const l = client(); assert.ok((await login(l, B)).ok); assert.ok((await l.api('courses.list')).ok); clock += 61 * 60e3; assert.equal((await l.api('courses.list'))._status, 401, 'idle timeout'); assert.ok((await login(l, B)).ok); const t0 = clock; let denied = false; for (let i = 0; i < 20 && !denied; i++) { clock += 50 * 60e3; denied = (await l.api('courses.list'))._status === 401; if (!denied) assert.ok(clock - t0 < 12 * 3600e3, 'still valid past 12 h'); } assert.ok(denied && clock - t0 >= 12 * 3600e3 - 1, 'absolute 12 h limit enforced (elapsed ' + Math.round((clock - t0) / 60e3) + ' min)'); });
    await T('S21 recovery drill: snapshot a real SQLite database, write after snapshot, open restored copy, invalidate old credentials and prove scoped read-back', async () => {
      const os=require('os'), {D1}=require('./lib/d1_shim.js'), dir=fs.mkdtempSync(path.join(os.tmpdir(),'maslul-synthetic-restore-')), snapshot=path.join(dir,'snapshot.sqlite'), original=db;
      let restored;
      try {
        const l=client(); assert.ok((await login(l,B)).ok); assert.ok((await l.api('courses.list')).ok);
        assert.ok((await admin('POST','/auth/login',{email:'admin@example.test',pin:adminAcc})).ok);
        const restoreInvite=await admin('POST','/admin/intake/create',{courseId:cid,departmentId:t1.department_id,teamId:t1.id,days:1});assert.ok(restoreInvite.ok);
        const restoreGroup=await admin('POST','/admin/intake/create',{courseId:cid,departmentId:t1.department_id,teamId:t1.id,days:1,mode:'group'});assert.ok(restoreGroup.ok);
        const restoreUser=client(),restoreEmail='restore.invited@example.test';
        assert.ok((await restoreUser('POST','/auth/register',{fullName:'בדיקת שחזור סינתטית',email:restoreEmail})).ok);
        const restorePending=(await admin('GET','/admin/pending')).pending.find(x=>x.email===restoreEmail);assert.ok(restorePending);
        const restoreEnroll=await admin('POST','/admin/approve',{requestId:restorePending.id,grant:{role:'viewer',courseIds:[cid],unitIds:[]}});assert.ok(restoreEnroll.ok);
        assert.ok((await restoreUser('POST','/auth/enroll/start',{token:restoreEnroll.enrollToken})).ok);
        const ids = async (c) => {const r=await c.api('soldiers.list',{courseId:cid,opts:{}});assert.ok(r.ok);return r.data.map(x=>x.id).sort();};
        const marchIds=async c=>{const r=await c.api('marches.list',{courseId:cid,opts:{}});assert.ok(r.ok);return r.data.map(x=>x.id).sort();};
        const beforeAdmin=await ids(admin),beforeTeam=await ids(l),beforeMarches=await marchIds(admin);
        assert.ok(beforeTeam.length>0&&beforeTeam.length<beforeAdmin.length&&beforeMarches.length>0);
        const known=await admin.api('marches.list',{courseId:cid,opts:{marchId:mid,includeRoster:true}});assert.ok(known.ok&&known.data[0].roster.length);
        const rosterBefore=known.data[0].roster.map(x=>[x.id,x.present]).sort();
        original.db.prepare('VACUUM INTO ?').run(snapshot); // SQLite-native consistent copy; no Cloudflare connection
        assert.ok(fs.statSync(snapshot).size>0);
        const late=await admin.api('marches.create',{courseId:cid,data:{request_id:'post-snapshot-'+stamp,march_date:'2093-01-02',location:'Synthetic after snapshot',km_no_stretcher:1,km_stretcher:0,scope_type:'team',scope_id:t1.id,absent:[]}});
        assert.ok(late.ok,JSON.stringify(late));assert.ok((await marchIds(admin)).includes(late.data.march.id));
        restored=new D1(snapshot);assert.equal(restored.db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
        db=restored;env.DB=restored;(await imp('schema.js')).resetSchemaCache();
        const sql=fs.readFileSync(path.join(__dirname,'..','cloudflare','free-shared-test','ops','post_restore.sql'),'utf8').split('\n').filter(x=>!/^\s*--/.test(x)).join('\n').split(';').map(x=>x.trim()).filter(Boolean);
        assert.ok(sql.length>=4);await restored.batch(sql.map(st=>restored.prepare(st)));
        assert.equal((await l.api('courses.list'))._status,401,'old commander session must not survive restored copy');
        assert.equal((await admin.api('courses.list'))._status,401,'old admin session must not survive restored copy');
        const again=client(),adminAgain=client();
        assert.ok((await login(again,B)).ok);assert.ok((await adminAgain('POST','/auth/login',{email:'admin@example.test',pin:adminAcc})).ok);
        assert.deepEqual(await ids(again),beforeTeam,'same scoped roster after restore');assert.deepEqual(await ids(adminAgain),beforeAdmin,'same complete roster after restore');
        assert.equal((await again('GET','/admin/users'))._status,403,'restored commander remains scoped');
        assert.deepEqual(await marchIds(adminAgain),beforeMarches,'post-snapshot write absent, original records preserved');
        const restoredMarch=await adminAgain.api('marches.list',{courseId:cid,opts:{marchId:mid,includeRoster:true}});assert.ok(restoredMarch.ok);assert.deepEqual(restoredMarch.data[0].roster.map(x=>[x.id,x.present]).sort(),rosterBefore);
        assert.equal((await client()('POST','/intake/check',{token:restoreInvite.token})).code,'BAD_TOKEN');
        assert.equal((await client()('POST','/intake/check',{token:restoreGroup.token})).code,'BAD_TOKEN');
        assert.equal((await restoreUser('POST','/auth/enroll/start',{token:restoreEnroll.enrollToken})).code,'BAD_TOKEN');
        assert.equal((await restoreUser('POST','/auth/enroll/confirm',{token:restoreEnroll.enrollToken,pin:'7391'})).code,'BAD_TOKEN');
        assert.equal(await restored.prepare('SELECT count(*) n FROM enroll WHERE used=0').first('n'),0);
        assert.equal(await restored.prepare("SELECT count(*) n FROM audit WHERE ev = 'operator_post_restore'").first('n'),1);
      } finally {
        db=original;env.DB=original;(await imp('schema.js')).resetSchemaCache();
        if(restored)restored.db.close();
        fs.rmSync(dir,{recursive:true,force:true}); // only this test's synthetic scratch copy
      }
    });
    await T('S22 first deploy BEFORE the Worker secrets exist: /auth/status answers (configured:false), every other door fails closed (503), the deploy smoke test reports NOT READY (not "finished"); with the secrets it reports READY; an open data route makes it fail', async () => {
      const L = require('../scripts/cf_local_server.js'), cp = require('child_process'), smoke = u => new Promise(res => { cp.execFile(process.execPath, [path.join(__dirname, '..', 'scripts', 'cf_ci_smoke.js'), u], { encoding: 'utf8', env: Object.assign({}, process.env, { SMOKE_RETRIES: '2', SMOKE_WAIT_MS: '50' }) }, (err, stdout) => res({ status: err ? err.code : 0, stdout })); });
      const none = await L.start({ appSecret: '', bootstrapToken: '' }); try {
        const st = await (await fetch(none.origin + '/auth/status')).json(); assert.equal(st.ok, true); assert.equal(st.configured, false); assert.deepEqual(st.missing.sort(), ['APP_SECRET', 'BOOTSTRAP_TOKEN']);
        for (const [p0, m0] of [['/api', 'POST'], ['/auth/login', 'POST'], ['/auth/bootstrap', 'POST'], ['/auth/me', 'GET']]) { const r = await fetch(none.origin + p0, { method: m0, headers: { 'content-type': 'application/json', origin: none.origin }, body: m0 === 'POST' ? '{"token":"x","method":"courses.list","args":{}}' : undefined }); assert.equal(r.status, 503, p0 + ' must fail closed while unconfigured'); }
        const r1 = await smoke(none.origin); assert.equal(r1.status, 0, r1.stdout); assert.match(r1.stdout, /STAGE 1.*NOT CONFIGURED.*NOT READY/); assert.match(r1.stdout, /RESULT=NOT_READY_EXPECTED/); assert.doesNotMatch(r1.stdout, /RESULT=READY/);
      } finally { await none.close(); }
      const half = await L.start({ bootstrapToken: '' }); try { const st = await (await fetch(half.origin + '/auth/status')).json(); assert.equal(st.configured, false); assert.deepEqual(st.missing, ['BOOTSTRAP_TOKEN']); } finally { await half.close(); }
      const shortToken = '0123456789abcdef', short = await L.start({ bootstrapToken: shortToken }); try {
        const st = await (await fetch(short.origin + '/auth/status')).json(); assert.equal(st.configured, false, '16-char bootstrap token cannot mark production ready');
        const denied = await fetch(short.origin + '/auth/bootstrap', { method: 'POST', headers: { 'content-type': 'application/json', origin: short.origin }, body: JSON.stringify({ token: shortToken, email: 'test@example.invalid', fullName: 'Synthetic Test Admin' }) });
        assert.equal(denied.status, 403, '16-char bootstrap token must not create an admin');
      } finally { await short.close(); }
      const full = await L.start({}); try { const r2 = await smoke(full.origin); assert.equal(r2.status, 0, r2.stdout); assert.match(r2.stdout, /STAGE 2/); assert.match(r2.stdout, /RESULT=READY/); } finally { await full.close(); }
      const http = require('http'), open = http.createServer((q, s) => { s.setHeader('content-type', 'application/json'); s.end(q.url === '/auth/status' ? '{"ok":true,"configured":true,"needsSetup":false,"recoveryEnabled":true}' : '{"ok":true,"data":[]}'); }); await new Promise(r => open.listen(0, '127.0.0.1', r));
      try { const r3 = await smoke('http://127.0.0.1:' + open.address().port); assert.equal(r3.status, 1, 'an open data route must fail the smoke test'); assert.match(r3.stdout, /RESULT=FAIL/); } finally { open.close(); } });
    await T('S23 smoke is fail-closed: 404 / 503 / fake-200 / HTML-200 on /auth/status, an open "/" without the app, or a 200 on the unauthenticated /api never end green (the live false-green of 25.11.2026)', async () => {
      const http = require('http'), cp = require('child_process'), run = u => new Promise(res => cp.execFile(process.execPath, [path.join(__dirname, '..', 'scripts', 'cf_ci_smoke.js'), u], { encoding: 'utf8', env: Object.assign({}, process.env, { SMOKE_RETRIES: '2', SMOKE_WAIT_MS: '50' }) }, (err, stdout) => res({ status: err ? err.code : 0, stdout })));
      const cases = { 'all 404 (route not active / asset layer swallowed /auth)': () => [404, 'text/plain', 'Not found'], 'status 503': () => [503, 'application/json', '{"ok":false}'], 'fake 200 html': () => [200, 'text/html', '<html>hi</html>'], 'fake 200 json without configured': () => [200, 'application/json', '{"ok":true}'] };
      for (const [name, fn] of Object.entries(cases)) { const srv = http.createServer((q, s) => { const [c, t, b] = fn(q); s.statusCode = c; s.setHeader('content-type', t); s.end(b); }); await new Promise(r => srv.listen(0, '127.0.0.1', r)); try { const r = await run('http://127.0.0.1:' + srv.address().port); assert.equal(r.status, 1, name + ' must FAIL: ' + r.stdout); assert.match(r.stdout, /RESULT=FAIL/, name); assert.doesNotMatch(r.stdout, /RESULT=(READY|NOT_READY)/, name); } finally { srv.close(); } }
      const oldv = http.createServer((q, s) => { s.setHeader('content-type', 'application/json'); s.end(q.url === '/auth/status' ? '{"ok":true,"needsSetup":false,"configured":true,"missing":[]}' : '{"ok":false}'); }); await new Promise(r => oldv.listen(0, '127.0.0.1', r)); try { const r = await run('http://127.0.0.1:' + oldv.address().port); assert.equal(r.status, 1, 'a status without recoveryEnabled (previous version still served) must not be READY'); assert.match(r.stdout, /recoveryEnabled/); } finally { oldv.close(); }
      const srv2 = http.createServer((q, s) => { s.setHeader('content-type', 'application/json'); if (q.url === '/auth/status') return s.end('{"ok":true,"configured":true,"needsSetup":false,"recoveryEnabled":true}'); s.statusCode = q.url === '/api' ? 200 : 401; s.end('{"ok":true}'); }); await new Promise(r => srv2.listen(0, '127.0.0.1', r)); try { const r = await run('http://127.0.0.1:' + srv2.address().port); assert.equal(r.status, 1, 'open /api must FAIL'); } finally { srv2.close(); } });
  }
  console.log('CLOUDFLARE FREE SHARED-TEST (' + (HTTP ? 'wrangler dev over HTTP' : 'in-process Worker + SQLite D1 shim') + ') TOTAL pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(2); });
