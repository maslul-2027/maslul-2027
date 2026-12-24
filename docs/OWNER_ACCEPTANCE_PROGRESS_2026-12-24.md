# Owner acceptance — implementation checkpoint, 2026-12-24
Scope: original repository, synthetic TEST only; this is a draft candidate, not approval or a deployment.

## Implemented in this checkpoint
- Department-wide shared intake invitation: one invitation can receive multiple applications, each applicant submits once; approval assigns an active team within the department. Team-scoped legacy invites remain valid. Server scope tests cover separate teams. New course creation UI offers one department / four team assignment slots; existing courses are not silently migrated, and commander accounts still require individual authorization.
- Encrypted server-side drafts for the generic bulk-entry workflow (fitness, navigation, exams and readiness); private per user/course/domain, expiring after 24 hours, version conflict detection, explicit final save, discard, load/reload. Saving a draft is not committing a professional record. Specialized entry workflows are not yet covered by this mechanism.
- Periodic insights and PDF: date range, selected domains, team or department aggregate comparisons, charts/table, server-side date filtering, existing scope and small-group suppression. Periodic qualifications/readiness are not offered until their historical semantics are defined; current snapshots remain. Exams reflect recorded attempt averages, not invented final scores. No external AI, subscription, or new scoring formula was introduced.
- Rebuilt the tracked preview assets; the original Cloudflare TEST build succeeds locally.

## Verified evidence
- Worker + SQLite D1 shim: 39 passed, 0 failed. Includes shared intake, scope, draft conflicts, course preset, periodic filtering/privacy and PDF generation.
- Static suite: 12 passed, 0 failed.
- Actual synthetic periodic PDF generated: 3 A4 pages, opens with PDF tooling and text can be extracted. All three rendered pages visually inspected; a separated chart heading was corrected and the regenerated pages visually rechecked. No real personnel data used.
- Browser tests extended (intake approval and assignment, draft reload/final save, PDF download and viewport); local Chromium executable unavailable. The new commit must pass GitHub Actions browser tests.

## Remaining release criteria
- All checks on the exact new commit, plus full authorized TEST end-to-end acceptance and mobile/RTL visual QA.
- Confirm exact wording and fields against the owner's original blank intake template; do not infer or ingest personal records.
- Finish the remaining owner requirements, including specialized drafts/entry UX, all screen/insight/report parity, and final acceptance evidence. New periodic view is not a complete insight redesign.
- Individual commander assignment is represented by the authorized team assignment slot; confirm four actual commander accounts and permissions in synthetic TEST.
- No unverified professional scoring rule; existing approved scoring must be regression-tested.
- No merge, deployment or real-data operation without required gates and explicit authorization.
