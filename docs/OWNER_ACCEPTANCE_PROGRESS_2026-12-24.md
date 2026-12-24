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

## Owner addendum implementation — 2026-12-24
- Explicit same-course commander directory on synthetic TEST: all active trainees sorted by assigned scope, "my trainees" toggle. Others get a deliberately limited read-only card (name, group and last recorded professional scores/dates, missing scores remain missing); no personal number, contacts, private fields, documents, notes, audit, result input or correction expansion. Legacy scoped roster/default card endpoints stay unchanged; directory is explicit and viewer-denied. Worker tests now verify scope, projections and denials. Browser assertions added; no local browser executable.
- Daily home panel: current date and public city weather selection. Owner rescinded the initial question feature: question code, answers, visual elements and styling removed; test now asserts absence. Weather adapter validates public model input/output, requests only fixed public cities, never forwards identity/cookies/course data, caches for 15 minutes with labelled stale fallback. Source disabled by default pending provider review/authorized TEST activation; fixture adapter tests passed, live provider request and physical mobile not verified.
- CI on previous candidate ae0eec952e27673ca3e8a9a1f555e3aa313b7810 reported Source checks failure: 82 of 83 suites succeeded, two deliberate source identity pin changes still unrecorded. Fixed by preserving historical manifests and pinning the full verified new source file set to tests/src_manifest_owner_20261224.txt; exact historic delta ledger extended. Source identity locally 4/4. This is not a waiver of the CI gate.
- Local worker 41/41 and static 12/12 passed. No deployment, merge or real data. Browser/CI verification required on resulting exact commit.

## Latest owner correction
Removed the daily question completely from the app, including answer state, question data, and related controls/styles; kept a compact weather panel. Updated browser assertions to check the question is absent. Weather source still disabled pending review. No live deployment.

## Entry experience — owner decision 20
- Entry centre now first asks for personal or group entry. Only the selected type's domain tiles, search and recent screens are revealed; switching type clears the search. Existing routes, data validation, scoring and authorization remain unchanged. Responsive layout and accessible buttons are included.
- Updated existing browser suites and screenshot paths to follow the type-first interaction rather than directly clicking formerly visible domain tiles. Added explicit tests of initial hiding, switching, scoped search, recent screens and mobile geometry. Local syntax, static and source identity checks passed; tracked preview and Cloudflare build succeeded. Browser execution locally is blocked because Chromium's underlying binary is unavailable; CI must verify this exact candidate before release.
