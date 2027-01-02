-- RUN THIS IMMEDIATELY AFTER ANY D1 Time Travel restore (operator only, Cloudflare dashboard -> D1 -> Console, or `wrangler d1 execute DB --remote --file ops/post_restore.sql`).
-- A restore rewinds EVERY table, including users and sessions, to the chosen minute:
--   * a session that was revoked after that minute would be valid again  -> revoke ALL sessions now (everyone logs in again);
--   * the result cache may hold answers computed after that minute        -> clear it;
--   * a user removed after that minute may be active again               -> the admin must re-check the user list (docs/CLOUDFLARE_FREE_TEST.md, runbook step 6).
-- Revoke any unsubmitted intake invitation that could be resurrected by restoration.
-- The table is created idempotently if restoring a pre-intake schema; Worker migration will add the index/version.
CREATE TABLE IF NOT EXISTS intake (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, course_id TEXT NOT NULL, department_id TEXT NOT NULL, team_id TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('open','pending','approved','revoked','rejected')), expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL, created_by TEXT NOT NULL, submitted_at INTEGER, reviewed_at INTEGER, reviewed_by TEXT, payload_box TEXT, receipt_hash TEXT, soldier_id TEXT);
UPDATE intake SET state='revoked',reviewed_at=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE state='open';
CREATE TABLE IF NOT EXISTS intake_groups (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, course_id TEXT NOT NULL, department_id TEXT NOT NULL, team_id TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('open','revoked')), expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL, created_by TEXT NOT NULL, reviewed_at INTEGER, reviewed_by TEXT);
UPDATE intake_groups SET state='revoked',reviewed_at=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE state='open';
-- Unconfirmed work must not be resurrected by rollback.
CREATE TABLE IF NOT EXISTS entry_drafts (user_id TEXT NOT NULL, course_id TEXT NOT NULL, domain TEXT NOT NULL, revision TEXT NOT NULL, box TEXT NOT NULL, expires_at INTEGER NOT NULL, PRIMARY KEY(user_id,course_id,domain));
DELETE FROM entry_drafts;
-- Enrollment links are single-use too; never resurrect previously used/revoked invitations.
UPDATE enroll SET used = 1 WHERE used = 0;
UPDATE sessions SET revoked = 1;
DELETE FROM cache;
DELETE FROM rate;
INSERT INTO audit (at, ev, data) VALUES (CAST(strftime('%s','now') AS INTEGER) * 1000, 'operator_post_restore', '{"sessions":"all revoked","cache":"cleared"}');
