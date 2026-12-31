# Independent backup — offline rehearsal only

2026-12-31: local isolated synthetic exercise, no live Cloudflare data, no network, no real credentials. No changes to Worker or D1.

Run `python3 ops/synthetic_offline_backup_drill.py` with trusted OpenSSL (tested locally with 3.5.10) and Python 3.12. The script generates throwaway certificates/keys, builds a minimal fictional SQLite fixture, creates an authenticated CMS AES-256-GCM envelope, discards the source fixture, and decrypts/restores to a separate database. It checks exact SHA-256, row equality, SQLite integrity and foreign keys, plus rejection of wrong keys, tampering and truncation. All nine assertions passed locally. It never imports output from a failed decryption. Temporary keys and records are removed at normal/exception exit. The directories are not separate security principals: this is a functional rehearsal, not a custody proof.

## Operational gate, not yet met

- D1 Time Travel recovery and independently retained encrypted export address different failure scenarios. Neither this small fixture nor an encrypted envelope by itself proves D1 export or a live recovery.
- No credential or personnel record may be exported to a public GitHub repository, Actions artifact, public bucket, or chat. No live database is exported by this rehearsal.
- An authorized operator must approve the destination, an independently controlled recipient private key, its recovery/custody arrangements, and exact scope. Use a checked/pinned public certificate (not the fixture certificate), protected private key, private storage and retention; verify certificate identity before encryption. Do not commit keys, plaintext or backups.
- After approval, execute a synthetic-only export from an isolated D1 using supported provider tooling; verify a successful authenticated decrypt and restore into a separate non-serving database, compare schema/rows, apply the recovery runbook, and record evidence without secrets. Never load failed/partial decrypt output. Clean up only the disposable drill resources.
- No automatic or scheduled backup, external backup storage, or actual operational restore is configured by this PR. Keep the readiness item incomplete until a real independently retained backup and authorized restoration are verified. No production or real personnel data authorized.
