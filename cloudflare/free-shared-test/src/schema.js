// Schema applied idempotently by the Worker on first use (so the owner never runs a migration command) and mirrored to migrations/0001_init.sql by scripts/build_cf_worker.js.
export const SCHEMA_VERSION = 4;
export const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS rows (ord INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, UNIQUE (tbl, id))',
  'CREATE TABLE IF NOT EXISTS meta (tbl TEXT PRIMARY KEY, ver INTEGER NOT NULL DEFAULT 0)',
  "CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email_h TEXT NOT NULL UNIQUE, email TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'commander', grant_json TEXT NOT NULL DEFAULT '{}', status TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, access_h TEXT, totp_box TEXT, totp_last INTEGER NOT NULL DEFAULT 0, fails INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0, lock_count INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, approved_by TEXT)",
  'CREATE TABLE IF NOT EXISTS sessions (h TEXT PRIMARY KEY, user_id TEXT NOT NULL, csrf TEXT NOT NULL, created INTEGER NOT NULL, last INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0)',
  'CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id)',
  'CREATE TABLE IF NOT EXISTS enroll (h TEXT PRIMARY KEY, user_id TEXT NOT NULL, exp INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0, totp_box TEXT, access_h TEXT)',
  'CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, ev TEXT NOT NULL, data TEXT)',
  'CREATE TABLE IF NOT EXISTS rate (k TEXT PRIMARY KEY, n INTEGER NOT NULL, win INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS cache (k TEXT PRIMARY KEY, vers TEXT NOT NULL, body TEXT NOT NULL, exp INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS cache_exp ON cache (exp)',
  'CREATE TABLE IF NOT EXISTS schema_version (id INTEGER PRIMARY KEY CHECK (id = 1), v INTEGER NOT NULL)',
  "CREATE TABLE IF NOT EXISTS intake (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, course_id TEXT NOT NULL, department_id TEXT NOT NULL, team_id TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('open','pending','approved','revoked','rejected')), expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL, created_by TEXT NOT NULL, submitted_at INTEGER, reviewed_at INTEGER, reviewed_by TEXT, payload_box TEXT, receipt_hash TEXT, soldier_id TEXT)",
  'CREATE INDEX IF NOT EXISTS intake_course_state ON intake (course_id, state, expires_at)',
  "CREATE TABLE IF NOT EXISTS intake_groups (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, course_id TEXT NOT NULL, department_id TEXT NOT NULL, team_id TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('open','revoked')), expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL, created_by TEXT NOT NULL, reviewed_at INTEGER, reviewed_by TEXT)",
  'CREATE INDEX IF NOT EXISTS intake_groups_course_state ON intake_groups (course_id, state, expires_at)',
  'CREATE TABLE IF NOT EXISTS intake_group_claims (group_id TEXT NOT NULL, identity_hash TEXT NOT NULL, request_id TEXT NOT NULL UNIQUE, PRIMARY KEY (group_id, identity_hash))',
  'CREATE TABLE IF NOT EXISTS entry_drafts (user_id TEXT NOT NULL, course_id TEXT NOT NULL, domain TEXT NOT NULL, revision TEXT NOT NULL, box TEXT NOT NULL, expires_at INTEGER NOT NULL, PRIMARY KEY(user_id,course_id,domain))',
  'CREATE INDEX IF NOT EXISTS entry_drafts_exp ON entry_drafts (expires_at)',
  'INSERT OR IGNORE INTO schema_version (id, v) VALUES (1, ' + SCHEMA_VERSION + ')',
  'UPDATE schema_version SET v = ' + SCHEMA_VERSION + ' WHERE id = 1 AND v < ' + SCHEMA_VERSION,
];
let ready = new WeakSet();
export async function ensureSchema(db) {
  if (ready.has(db)) return;   // per database binding (one in production; several in local tests)
  let v = 0; try { const r = await db.prepare('SELECT v FROM schema_version WHERE id = 1').first(); v = r ? r.v : 0; } catch (e) { v = 0; }
  if (v < SCHEMA_VERSION) await db.batch(SCHEMA.map(s => db.prepare(s)));
  ready.add(db);
}
export const resetSchemaCache = () => { ready = new WeakSet(); };
