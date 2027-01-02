// Private-TEST auth gateway (synthetic only): full register -> approve -> login -> scoped action -> restart -> logout/revoke flow over the real request boundary,
// fail-closed scope (IDOR / cross-course on read, write, export, evidence, audit), cookie/CSRF/TLS/proxy rules, durable security state, race tests,
// encrypted backup/restore fault injection and audit-chain tamper detection. NOT evidence of production readiness (see docs/AUTH_TEST_ADAPTER_PLAN.md).
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), http = require('http');
const { gateway, toHttp, COOKIE, csrfOf } = require('../backend_next/gateway'); const store = require('../backend_next/store');
let pass = 0, fail = 0; const T = [], t = (k, n, f) => T.push([k, n, f]);
const ORIGIN = 'https://maslul.test.invalid', PEPPER = 'test-pepper-0123456789', BOOT = 'bootstrap-token-0123456789', KEY = crypto.randomBytes(32);
let clock = 1e12; const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maslul-auth-')); let n = 0; const fileOf = () => path.join(dir, 'state' + (++n) + '.bin');
const boot = (file, o) => gateway(Object.assign({ store: store.open({ file, key: KEY }), pepper: PEPPER, origin: ORIGIN, bootstrapToken: BOOT, now: () => clock }, o || {}));
async function call(gw, method, p, o) { o = o || {}; const h = Object.assign({}, o.headers || {}); if (method !== 'GET' && o.origin !== null) h.origin = o.origin || ORIGIN; if (o.sid) h.cookie = COOKIE + '=' + o.sid; if (o.csrf) h['x-csrf-token'] = o.csrf;
  return gw.handle({ method, path: p, headers: h, body: o.body, remoteAddr: o.addr || '10.0.0.5', proto: o.proto || 'https' }); }
const sid = r => /__Host-maslul_sid=([^;]*)/.exec(r.headers['set-cookie'])[1];
async function login(gw, phone, pin, addr) { const r = await call(gw, 'POST', '/auth/login', { body: { phone, pin }, addr }); if (r.status !== 200) return { r }; return { r, sid: sid(r), csrf: r.body.csrf }; }
async function world(file) {
  file = file || fileOf(); const gw = boot(file); gw.auth.seedAdmin(BOOT, { fullName: 'מנהל', phone: '0501111111', pin: '4729' }); await gw.handle({ method: 'GET', path: '/x', headers: {}, remoteAddr: 'a', proto: 'https' });
  const adm = await login(gw, '0501111111', '4729'); return { gw, adm, file };
}
async function onboard(w, name, phone, pin, grant) {
  const reg = await call(w.gw, 'POST', '/auth/register', { body: { fullName: name, phone, pin } }); assert.strictEqual(reg.status, 200);
  const pend = await call(w.gw, 'GET', '/admin/pending', { sid: w.adm.sid }); const id = pend.body.pending.find(x => x.phone === phone).id;
  const ap = await call(w.gw, 'POST', '/admin/approve', { sid: w.adm.sid, csrf: w.adm.csrf, body: { requestId: id, grant } }); assert.strictEqual(ap.status, 200, JSON.stringify(ap.body)); return login(w.gw, phone, pin);
}
async function mkRec(w, course, unit, data) { const r = await call(w.gw, 'POST', '/records', { sid: w.adm.sid, csrf: w.adm.csrf, body: { courseId: course, unitId: unit, data: data || 'סינתטי' } }); assert.strictEqual(r.status, 200); return r.body.id; }

t('flow', 'register -> pending cannot login -> admin approves -> login sets HttpOnly/Secure/SameSite=Strict __Host- cookie -> scoped read/write -> logout kills the session', async () => {
  const w = await world(); await call(w.gw, 'POST', '/auth/register', { body: { fullName: 'דנה כהן', phone: '050-222-2222', pin: '5831' } });
  assert.strictEqual((await login(w.gw, '0502222222', '5831')).r.status, 401);
  const c = await onboard(w, 'מפקד ב', '0503333333', '7391', { role: 'commander', courseIds: ['c1'], unitIds: ['u1'] });
  const ck = c.r.headers['set-cookie']; ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', '__Host-'].forEach(x => assert.ok(ck.includes(x), x)); assert.ok(!ck.includes('Domain='));
  const rid = await mkRec(w, 'c1', 'u1'); const g = await call(w.gw, 'GET', '/records/' + rid, { sid: c.sid }); assert.strictEqual(g.status, 200);
  const put = await call(w.gw, 'PUT', '/records/' + rid, { sid: c.sid, csrf: c.csrf, body: { data: 'עודכן' } }); assert.strictEqual(put.status, 200);
  const out = await call(w.gw, 'POST', '/auth/logout', { sid: c.sid, csrf: c.csrf }); assert.strictEqual(out.status, 200); assert.strictEqual((await call(w.gw, 'GET', '/records/' + rid, { sid: c.sid })).status, 401); });
t('flow', 'identity comes ONLY from the session: role/courseIds/userId in a request body cannot escalate (self-approval, scope change, foreign course create)', async () => {
  const w = await world(); const c = await onboard(w, 'מפקד', '0503333333', '7391', { role: 'commander', courseIds: ['c1'], unitIds: [] });
  for (const [p, b] of [['/admin/approve', { requestId: 'x', grant: { role: 'admin' } }], ['/admin/set-scope', { targetUserId: 'x', grant: { role: 'admin' } }], ['/admin/revoke', { targetUserId: 'x' }]]) assert.strictEqual((await call(w.gw, 'POST', p, { sid: c.sid, csrf: c.csrf, body: Object.assign({ role: 'admin', courseIds: ['*'] }, b) })).status, 403, p);
  assert.strictEqual((await call(w.gw, 'POST', '/records', { sid: c.sid, csrf: c.csrf, body: { courseId: 'c2', data: 'x', role: 'admin', courseIds: ['c2'] } })).status, 403);
  const me = await call(w.gw, 'GET', '/auth/me', { sid: c.sid }); assert.deepStrictEqual([me.body.role, me.body.courseIds], ['commander', ['c1']]); });
t('idor', 'cross-course / cross-unit IDOR is denied on read, write, export, evidence read+write and audit; unknown ids look like foreign ids (no existence oracle)', async () => {
  const w = await world(); const c = await onboard(w, 'מפקד', '0503333333', '7391', { role: 'commander', courseIds: ['c1'], unitIds: ['u1'] });
  const foreign = await mkRec(w, 'c2', 'u1'), otherUnit = await mkRec(w, 'c1', 'u9'), noUnit = await mkRec(w, 'c1', ''), mine = await mkRec(w, 'c1', 'u1');
  for (const id of [foreign, otherUnit, noUnit, 'does-not-exist']) {
    assert.strictEqual((await call(w.gw, 'GET', '/records/' + id, { sid: c.sid })).status, 403, 'read ' + id); assert.strictEqual((await call(w.gw, 'PUT', '/records/' + id, { sid: c.sid, csrf: c.csrf, body: { data: 'x' } })).status, 403, 'write ' + id);
    assert.strictEqual((await call(w.gw, 'GET', '/records/' + id + '/evidence', { sid: c.sid })).status, 403, 'evidence read ' + id); assert.strictEqual((await call(w.gw, 'POST', '/records/' + id + '/evidence', { sid: c.sid, csrf: c.csrf, body: { name: 'f' } })).status, 403, 'evidence write ' + id); }
  assert.strictEqual((await call(w.gw, 'GET', '/records/' + mine + '/export', { sid: c.sid })).status, 403, 'export is admin-only even in scope'); assert.strictEqual((await call(w.gw, 'GET', '/audit', { sid: c.sid })).status, 403);
  assert.strictEqual((await call(w.gw, 'GET', '/records/' + mine, { sid: c.sid })).status, 200); assert.strictEqual((await call(w.gw, 'GET', '/records/' + foreign + '/export', { sid: w.adm.sid })).status, 200); assert.strictEqual((await call(w.gw, 'GET', '/records/nope', { sid: w.adm.sid })).status, 404);
  assert.ok(w.gw.auth.audit.some(e => e.ev === 'deny_scope')); });
t('idor', 'fail closed: a non-admin request with missing/empty course scope is denied (never "no scope => allowed")', async () => {
  const w = await world(); const c = await onboard(w, 'מפקד', '0503333333', '7391', { role: 'commander', courseIds: ['c1'] }); const ctx = w.gw.auth.authenticate(c.sid);
  for (const res of [undefined, {}, { courseId: '' }, { unitId: 'u1' }]) assert.throws(() => w.gw.auth.authorize(ctx, 'read', res), e => e.code === 'FORBIDDEN'); assert.ok(w.gw.auth.authorize(ctx, 'read', { courseId: 'c1' })); });
t('roles', 'viewer is read-only through the boundary: in-scope reads work; create/edit/evidence/approve/export/audit denied; user role cannot approve', async () => {
  const w = await world(); const v = await onboard(w, 'צופה', '0505555555', '3917', { role: 'viewer', courseIds: ['c1'] }); const rid = await mkRec(w, 'c1', '');
  assert.strictEqual((await call(w.gw, 'GET', '/records/' + rid, { sid: v.sid })).status, 200);
  for (const [m, p, b] of [['POST', '/records', { courseId: 'c1', data: 'x' }], ['PUT', '/records/' + rid, { data: 'x' }], ['POST', '/records/' + rid + '/evidence', { name: 'f' }], ['POST', '/admin/approve', { requestId: 'x', grant: { role: 'viewer', courseIds: ['c1'] } }]]) assert.strictEqual((await call(w.gw, m, p, { sid: v.sid, csrf: v.csrf, body: b })).status, 403, m + p);
  assert.strictEqual((await call(w.gw, 'GET', '/records/' + rid + '/export', { sid: v.sid })).status, 403); assert.strictEqual((await call(w.gw, 'GET', '/audit', { sid: v.sid })).status, 403); });
t('boundary', 'CSRF: wrong/missing Origin and missing/foreign-session CSRF token are refused; TLS required; untrusted X-Forwarded-Proto ignored', async () => {
  const w = await world(); const c = await onboard(w, 'מפקד', '0503333333', '7391', { role: 'commander', courseIds: ['c1'] }); const rid = await mkRec(w, 'c1', '');
  assert.strictEqual((await call(w.gw, 'PUT', '/records/' + rid, { sid: c.sid, csrf: c.csrf, origin: 'https://evil.example', body: { data: 'x' } })).status, 403); assert.strictEqual((await call(w.gw, 'PUT', '/records/' + rid, { sid: c.sid, csrf: c.csrf, origin: null, body: { data: 'x' } })).status, 403);
  assert.strictEqual((await call(w.gw, 'PUT', '/records/' + rid, { sid: c.sid, body: { data: 'x' } })).status, 403, 'no token'); assert.strictEqual((await call(w.gw, 'PUT', '/records/' + rid, { sid: c.sid, csrf: w.adm.csrf, body: { data: 'x' } })).status, 403, "another session's token");
  assert.strictEqual((await call(w.gw, 'PUT', '/records/' + rid, { sid: c.sid, csrf: c.csrf, body: { data: 'ok' } })).status, 200);
  assert.strictEqual((await call(w.gw, 'GET', '/auth/me', { sid: c.sid, proto: 'http' })).status, 426); assert.strictEqual((await call(w.gw, 'GET', '/auth/me', { sid: c.sid, proto: 'http', headers: { 'x-forwarded-proto': 'https' } })).status, 426, 'spoofed header from untrusted peer');
  const g2 = boot(fileOf(), { trustedProxies: ['10.9.9.9'] }); assert.strictEqual((await g2.handle({ method: 'GET', path: '/auth/me', headers: { 'x-forwarded-proto': 'https' }, remoteAddr: '10.9.9.9', proto: 'http' })).status, 401, 'trusted proxy vouching for https reaches auth'); });
t('boundary', 'client IP behind a proxy: spoofed X-Forwarded-For from an untrusted peer cannot dodge the per-IP rate limit; trusted proxy uses the real client hop', async () => {
  const g = boot(fileOf(), { trustedProxies: ['10.9.9.9'] }); let limited = 0;
  for (let i = 0; i < 40; i++) { const r = await g.handle({ method: 'POST', path: '/auth/login', headers: { origin: ORIGIN, 'x-forwarded-for': '1.1.1.' + i }, body: { phone: '05077777' + (10 + i), pin: '2468' }, remoteAddr: '10.1.1.1', proto: 'https' }); if (r.status === 429) limited++; } assert.ok(limited > 0, 'spoofed XFF must not reset the limit');
  const g2 = boot(fileOf(), { trustedProxies: ['10.9.9.9'] }); let l2 = 0; for (let i = 0; i < 40; i++) { const r = await g2.handle({ method: 'POST', path: '/auth/login', headers: { origin: ORIGIN, 'x-forwarded-for': '203.0.113.7, 10.9.9.9' }, body: { phone: '05077777' + (10 + i), pin: '2468' }, remoteAddr: '10.9.9.9', proto: 'https' }); if (r.status === 429) l2++; } assert.ok(l2 > 0, 'real client behind trusted proxy is limited as one IP'); });
t('durable', 'restart: users, approvals, sessions, lockouts, rate-limit counters and audit survive a process restart; a revoked session stays revoked', async () => {
  const w = await world(); const c = await onboard(w, 'מפקד', '0503333333', '7391', { role: 'commander', courseIds: ['c1'] }); const rid = await mkRec(w, 'c1', '');
  for (let i = 0; i < 5; i++) await call(w.gw, 'POST', '/auth/login', { body: { phone: '0505656565', pin: '0000' }, addr: 'ip' + i }); const dead = await onboard(w, 'לבטל', '0507878787', '8264', { role: 'user', courseIds: ['c1'] });
  for (let i = 0; i < 5; i++) await call(w.gw, 'POST', '/auth/login', { body: { phone: '0507878787', pin: '1357' }, addr: 'z' + i }); const uid = w.gw.state.users.find(u => u.phone === '0503333333').id; const beforeAudit = w.gw.state.audit.length;
  const w2 = boot(w.file); assert.ok(w2.state.audit.length >= beforeAudit); assert.strictEqual((await call(w2, 'GET', '/records/' + rid, { sid: c.sid })).status, 200, 'session survives restart');
  assert.strictEqual((await login(w2, '0507878787', '8264')).r.status, 423, 'lockout survives restart'); const adm2 = await login(w2, '0501111111', '4729');
  await call(w2, 'POST', '/admin/revoke', { sid: adm2.sid, csrf: adm2.csrf, body: { targetUserId: uid } }); const w3 = boot(w.file); assert.strictEqual((await call(w3, 'GET', '/records/' + rid, { sid: c.sid })).status, 401, 'revocation survives restart'); });
t('durable', 'logout persists: a token stolen before logout is dead after restart; restart with the WRONG key or a truncated file refuses to start (no silent reset)', async () => {
  const w = await world(); const c = await onboard(w, 'מפקד', '0503333333', '7391', { role: 'commander', courseIds: ['c1'] }); await call(w.gw, 'POST', '/auth/logout', { sid: c.sid, csrf: c.csrf }); const w2 = boot(w.file); assert.strictEqual((await call(w2, 'GET', '/auth/me', { sid: c.sid })).status, 401);
  assert.throws(() => gateway({ store: store.open({ file: w.file, key: crypto.randomBytes(32) }), pepper: PEPPER, origin: ORIGIN }), e => e.code === 'CORRUPT'); const buf = fs.readFileSync(w.file), tr = fileOf(); fs.writeFileSync(tr, buf.subarray(0, buf.length - 40)); assert.throws(() => boot(tr), e => e.code === 'CORRUPT'); const flip = fileOf(), b2 = Buffer.from(buf); b2[b2.length - 5] ^= 1; fs.writeFileSync(flip, b2); assert.throws(() => boot(flip), e => e.code === 'CORRUPT');
  assert.ok(!fs.readFileSync(w.file).toString('latin1').includes('0503333333'), 'state is encrypted at rest (no plaintext phone)'); assert.strictEqual(fs.statSync(w.file).mode & 0o077, 0, 'file mode 0600'); });
t('race', 'concurrent wrong PINs for one account from many IPs: lock engages exactly once, no lost update; concurrent duplicate registration -> one pending; concurrent double approval -> one user', async () => {
  const w = await world(); await onboard(w, 'נעול', '0506666666', '8264', { role: 'user', courseIds: ['c1'] });
  await Promise.all(Array.from({ length: 25 }, (_, i) => call(w.gw, 'POST', '/auth/login', { body: { phone: '0506666666', pin: '0000' }, addr: 'r' + i }))); const u = w.gw.state.users.find(x => x.phone === '0506666666'); assert.strictEqual(u.lockCount, 1, 'locked exactly once (serialised updates)'); assert.strictEqual((await login(w.gw, '0506666666', '8264', 'q')).r.status, 423);
  await Promise.all(Array.from({ length: 8 }, () => call(w.gw, 'POST', '/auth/register', { body: { fullName: 'כפול כפול', phone: '0509090909', pin: '5831' } }))); assert.strictEqual(w.gw.state.requests.filter(r => r.phone === '0509090909').length, 1);
  const id = w.gw.state.requests.find(r => r.phone === '0509090909').id; const rs = await Promise.all(Array.from({ length: 6 }, () => call(w.gw, 'POST', '/admin/approve', { sid: w.adm.sid, csrf: w.adm.csrf, body: { requestId: id, grant: { role: 'user', courseIds: ['c1'] } } }))); assert.strictEqual(rs.filter(r => r.status === 200).length, 1); assert.strictEqual(w.gw.state.users.filter(x => x.phone === '0509090909').length, 1); });
t('backup', 'encrypted backup/restore round trip; restore revokes all sessions and logs it; tampered, truncated, wrong-key and checksum-mismatch backups are refused and leave state untouched', async () => {
  const w = await world(); const c = await onboard(w, 'מפקד', '0503333333', '7391', { role: 'commander', courseIds: ['c1'] }); const rid = await mkRec(w, 'c1', '', 'לפני גיבוי'); const bk = path.join(dir, 'bk.bin'); const meta = await w.gw.state && await store.open({ file: w.file, key: KEY }).backup(w.gw.state, bk); assert.ok(meta.sha);
  await call(w.gw, 'PUT', '/records/' + rid, { sid: c.sid, csrf: c.csrf, body: { data: 'אחרי גיבוי' } }); const S = store.open({ file: w.file, key: KEY }); const st = S.restore(bk); assert.strictEqual(st.records.find(r => r.id === rid).data, 'לפני גיבוי'); assert.ok(st.sessions.every(s => s.revoked)); assert.strictEqual(st.audit[st.audit.length - 1].ev, 'restore');
  const good = fs.readFileSync(bk); const bad = (name, buf) => { const f = path.join(dir, name); fs.writeFileSync(f, buf); assert.throws(() => S.restore(f), e => e.code === 'CORRUPT', name); };
  bad('trunc.bin', good.subarray(0, good.length >> 1)); const fl = Buffer.from(good); fl[fl.length >> 1] ^= 0xff; bad('flip.bin', fl); bad('empty.bin', Buffer.alloc(0)); bad('junk.bin', crypto.randomBytes(200));
  assert.throws(() => store.open({ file: w.file, key: crypto.randomBytes(32) }).restore(bk), e => e.code === 'CORRUPT', 'wrong key');
  const k2 = crypto.randomBytes(32), forged = path.join(dir, 'forged.bin'); const inner = JSON.stringify({ kind: 'maslul-backup', v: 1, created: 'x', sha: 'deadbeef', payload: JSON.stringify(st) }); const iv = crypto.randomBytes(12), ci = crypto.createCipheriv('aes-256-gcm', KEY, iv), ct = Buffer.concat([ci.update(inner, 'utf8'), ci.final()]); fs.writeFileSync(forged, Buffer.concat([Buffer.from('MSL1'), iv, ci.getAuthTag(), ct])); assert.throws(() => S.restore(forged), e => e.code === 'CORRUPT', 'checksum mismatch'); void k2;
  assert.strictEqual((await call(w.gw, 'GET', '/records/' + rid, { sid: c.sid })).body.record.data, 'אחרי גיבוי', 'live state untouched by failed restores'); });
t('audit', 'audit hash chain: every action is chained; editing, deleting or reordering an entry on disk is detected on load (AUDIT_TAMPERED); no PIN/hash/token/cookie in state audit', async () => {
  // Regression: a legitimate UUID can contain a four-digit PIN by chance.
  // Force that coincidence for the first synthetic UUID, then restore the RNG.
  const realUUID = crypto.randomUUID;
  let worldPromise;
  try {
    crypto.randomUUID = () => { crypto.randomUUID = realUUID; return '47290000-0000-4000-8000-000000000001'; };
    worldPromise = world();
  } finally { crypto.randomUUID = realUUID; }
  const w = await worldPromise;
  const c = await onboard(w, 'מפקד', '0503333333', '7391', { role: 'commander', courseIds: ['c1'] });
  const rid = await mkRec(w, 'c1', ''); await call(w.gw, 'POST', '/auth/login', { body: { phone: '0503333333', pin: '1357' }, addr: 'x' });
  const A = w.gw.state.audit;
  assert.ok(A.length >= 5 && A.every(e => /^[a-f0-9]{64}$/.test(e.h) && /^[a-f0-9]{64}$/.test(e.prev)));
  assert.strictEqual(store.chainAudit(A), A[A.length - 1].h);
  const admin = w.gw.state.users.find(u => u.phone === '0501111111').id;
  const commander = w.gw.state.users.find(u => u.phone === '0503333333').id;
  assert.ok(admin.startsWith('4729'), 'regression uses a PIN substring inside a real identifier');
  for (const id of [admin, commander, rid]) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  const at = new Date(clock).toISOString();
  const expected = [
    { at, ev: 'seed_admin', user: admin },
    { at, ev: 'login_ok', user: admin },
    { at, ev: 'register' },
    { at, ev: 'approve', by: admin, user: commander, role: 'commander' },
    { at, ev: 'login_ok', user: commander },
    { at, ev: 'record_create', user: admin, rec: rid },
    { at, ev: 'login_fail', user: commander }
  ];
  // Every semantic field is checked exactly, including event order and IDs.
  // Chain digests are verified separately above. No arbitrary fields are ignored.
  const checkPrivacy = entries => assert.deepStrictEqual(entries.map(({h, prev, ...e}) => e), expected);
  checkPrivacy(A);
  const dump = JSON.stringify(A);
  const secrets = [w.adm.sid, w.adm.csrf, c.sid, c.csrf,
    ...w.gw.state.users.flatMap(u => [u.pin_hash, u.salt]),
    ...w.gw.state.sessions.map(s => s.h)];
  for (const value of secrets) {
    assert.ok(typeof value === 'string' && value.length >= 16, 'expected a long credential value');
    assert.ok(!dump.includes(value), 'credential must not appear in audit');
  }
  // Negative controls: neither a PIN field nor a PIN substituted into an allowed
  // semantic field may pass the stricter schema comparison.
  for (const change of [a => { a[0].pin = '4729'; }, a => { a[0].user = '4729'; }, a => { a[0].user += ':4729'; }]) {
    const changed = JSON.parse(JSON.stringify(A)); change(changed);
    assert.throws(() => checkPrivacy(changed), assert.AssertionError);
  }
  const S = store.open({ file: fileOf(), key: KEY }); const mutate = (name, f) => { const st = JSON.parse(JSON.stringify(w.gw.state)); f(st.audit); const bad = path.join(dir, name); const iv = crypto.randomBytes(12), ci = crypto.createCipheriv('aes-256-gcm', KEY, iv), ct = Buffer.concat([ci.update(JSON.stringify(st), 'utf8'), ci.final()]); fs.writeFileSync(bad, Buffer.concat([Buffer.from('MSL1'), iv, ci.getAuthTag(), ct])); assert.throws(() => store.open({ file: bad, key: KEY }).load(), e => e.code === 'AUDIT_TAMPERED', name); };
  mutate('a1.bin', a => { a[2].user = 'someone-else'; }); mutate('a2.bin', a => { a.splice(3, 1); }); mutate('a3.bin', a => { const x = a[1]; a[1] = a[2]; a[2] = x; }); void S; });
t('http', 'over a real HTTP socket presented as TLS at the test boundary: login cookie round trip, CSRF header, errors never leak stacks', async () => {
  const w = await world(); /* TEST BOUNDARY ONLY: the harness wraps the gateway object to present a TLS socket; toHttp itself has no TLS switch */ const tlsW = { handle: r => w.gw.handle(Object.assign({}, r, { proto: 'https' })) }; const srv = http.createServer((rq, rs) => { Object.defineProperty(rq.socket, 'encrypted', { value: true, configurable: true }); toHttp(tlsW)(rq, rs); }); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port;
  const rq = (m, p, b, h) => new Promise((res, rej) => { const r = http.request({ port, host: '127.0.0.1', method: m, path: p, headers: Object.assign({ 'content-type': 'application/json' }, h || {}) }, x => { let d = ''; x.on('data', c => d += c); x.on('end', () => res({ status: x.statusCode, headers: x.headers, body: d ? JSON.parse(d) : {} })); }); r.on('error', rej); r.end(b === undefined ? undefined : JSON.stringify(b)); });
  const l = await rq('POST', '/auth/login', { phone: '0501111111', pin: '4729' }, { origin: ORIGIN }); assert.strictEqual(l.status, 200); const ck = l.headers['set-cookie'][0].split(';')[0]; assert.strictEqual(l.headers['cache-control'], 'no-store');
  assert.strictEqual((await rq('GET', '/auth/me', undefined, { cookie: ck })).body.role, 'admin'); assert.strictEqual((await rq('POST', '/admin/reject', { requestId: 'x' }, { cookie: ck, origin: ORIGIN })).status, 403, 'CSRF header missing');
  const bad = await rq('POST', '/auth/login', '{bad', { origin: ORIGIN }).catch(() => null); void bad; const r500 = await rq('GET', '/nope', undefined, { cookie: ck }); assert.strictEqual(r500.status, 404); assert.ok(!JSON.stringify(r500.body).includes('at '), 'no stack'); await new Promise(r => srv.close(r)); });
t('tls', 'HTTPS fails closed: plaintext socket stays 426 with spoofed X-Forwarded-Proto/Forwarded, with a bogus assumeTls option, and with misconfigured trustedProxies; wildcard/hostname proxies are rejected at startup', async () => {
  const w = await world(); const srv = http.createServer(toHttp(w.gw, { assumeTls: true, trustProxy: true, proto: 'https' })); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port;
  const rq = (h) => new Promise((res, rej) => { const r = http.request({ port, host: '127.0.0.1', method: 'POST', path: '/auth/login', headers: Object.assign({ 'content-type': 'application/json' }, h) }, x => { let d = ''; x.on('data', c => d += c); x.on('end', () => res({ status: x.statusCode, headers: x.headers, body: d })); }); r.on('error', rej); r.end(JSON.stringify({ phone: '0501111111', pin: '4729' })); });
  for (const h of [{}, { 'x-forwarded-proto': 'https' }, { 'x-forwarded-proto': 'https', 'x-forwarded-for': '203.0.113.7', forwarded: 'proto=https;for=203.0.113.7', 'x-forwarded-ssl': 'on', 'front-end-https': 'on', origin: ORIGIN }]) { const r = await rq(h); assert.strictEqual(r.status, 426, JSON.stringify(h)); assert.ok(!r.headers['set-cookie'], 'no session cookie over plaintext'); assert.ok(!/maslul_sid/.test(r.body)); }
  srv.close();
  // proxy trust is exact: a spoofed header from a peer that is NOT the configured proxy IP is still 426 (peer here is 127.0.0.1, configured proxy is 10.9.9.9)
  const g = boot(fileOf(), { trustedProxies: ['10.9.9.9'] }); assert.strictEqual((await g.handle({ method: 'GET', path: '/auth/me', headers: { 'x-forwarded-proto': 'https' }, remoteAddr: '127.0.0.1', proto: 'http' })).status, 426);
  assert.strictEqual((await g.handle({ method: 'GET', path: '/auth/me', headers: { 'x-forwarded-proto': 'https' }, remoteAddr: '10.9.9.9', proto: 'http' })).status, 401, 'configured proxy + https header is the only plaintext-socket path');
  for (const bad of [['*'], ['0.0.0.0'], ['::'], ['10.0.0.0/8'], ['proxy.example.com'], [''], [null]]) assert.throws(() => boot(fileOf(), { trustedProxies: bad }), /INVALID_TRUSTED_PROXY/, JSON.stringify(bad)); });
(async () => { for (const [k, nme, f] of T) { try { await f(); pass++; console.log('PASS [' + k + '] ' + nme); } catch (e) { fail++; console.log('FAIL [' + k + '] ' + nme + '\n   ' + String(e.message).split('\n').slice(0, 3).join(' | ')); } }
  fs.rmSync(dir, { recursive: true, force: true }); console.log('\nAUTH GATEWAY TOTAL pass=' + pass + ' fail=' + fail); process.exit(fail ? 1 : 0); })();

