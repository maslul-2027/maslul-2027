# Owner acceptance decisions — 2026-12-24 (synthetic TEST only)
Status: owner decisions captured; implementation/verification NOT implied. Existing original site and canonical data model only. One consolidated release after acceptance, no live changes from this document. No real personnel data or organizational authorization is implied. Existing privacy, permission and release gates remain binding. Supersedes older UI/workflow choices only where explicitly changed.

## 1–6 Product
1. Data-entry efficiency and reliable professional overview are equally important.
2. UX/design quality is the principal dissatisfaction.
3. Comprehensive capability, simple screen-level workflows.
4. Retain the current direction and stabilize it; no rewrite or parallel app.
5. One complete release after acceptance tests; work on reviewable isolated candidates.
6. High-quality insights and reports are primary acceptance priorities; reliable data and access remain hard prerequisites.

## 7–12 Design
7. Refine existing visual direction, not a replacement design.
8. Delegated choice: restrained burgundy accent, white/light gray surfaces, graphite typography; preserve established brand tokens unless evidence warrants change.
9. Home starts with a concise current-state summary and key metrics.
10. Four fixed tabs: home, records, entry, insights.
11. Delegated choice: compact summary, actionable links, progressive drill-down; avoid redundant detail.
12. Smooth, subtle transitions respecting reduced-motion.

## 13–18 Intake and user management
13. Email + personal PIN with additional security controls; retain authenticated session, throttling, lockout, admin approval, scope and revocation. TEST-only; no assertion of real-data adequacy.
14. **Corrected decision: one shared, limited-lifetime group intake invitation, usable once per eligible applicant, not a separately issued link per person and not consumed by the first submission.** Admin issues/revokes/closes it for the authorized group. Each submit enters its own pending request; multiple distinct synthetic applicants can submit while the group invite is active. Duplicate/replay checks per canonical identity and invitation, canonical uniqueness across active records; same-payload retry idempotent; duplicate or conflicting submission must not overwrite an existing person or disclose identity existence. Group token does not authenticate, allow reads or grant access. Pending data encrypted and admin-reviewed; rate limits, validation, expiry/revoke, scope binding and audit retained. No claim that self-entered identity is verified; admin must verify before approval. Real data not permitted.
15. Validate automatically, then require admin review/approval before canonical create. Rejection must not create a record.
16. One department and four individually scoped commanders; independent per-person assignment, server-side enforce; verify no cross-scope reads/writes/reports before release. Synthetic fixtures only.
17. Authorized edits with audit trail. Preserve current private-field restrictions and require reason where appropriate; no expansion of sensitive-field access.
18. Record/card opens with essential details and professional status, progressive history.

### Intake form text/structured answers (owner clarification)
Reuse the **verified approved original form wording and field definitions**, not invented questions. Existing intake source is a reference, not evidence of parity with the original form. Build a reviewed field map for every approved question: exact label, required/optional, validation, canonical destination, visibility, and handling of missing/unmatched value. Direct structured submit into pending review; no unstructured-only notes or manual re-entry. On approval, atomic canonical card create and authorized optional linked data, respecting role and storage boundaries. If original template wording/field definition unavailable, mark the exact gap; do not read submission responses or real records to infer it. Existing one-use personal-link flow is a baseline, not the final group behavior. Keep existing manual create and other authorized forms until replacement parity is verified.
Acceptance: on one invitation, two distinct fictional participants can submit; replay of either does not create duplicate; invalid/expired/revoked input denied; admin sees separate pending entries, approves independently, each creates exactly one correct canonical card; rejection has no card; no other group data exposed; refresh/readback verifies every mapped field. Test concurrent duplicates, unauthorized access, atomic failure/rollback, revoked invitation and mobile usability.

## 19–24 Entry and events
19. Delegated choice: fast continuous group-entry list, one common event metadata header, mobile-friendly focused per-person editing; preserve input values while moving between entries.
20. Choose individual/group first, then domain.
21. Auto-save authorized draft and explicit final confirmation; distinguish draft from persisted final records, prevent duplicate submits, handle interruptions and failed sync.
22. Default present, mark exceptions; show confirmation/coverage and permit corrections.
23. Edit saved result with reason and audit.
24. Delegated choice: centralized completion queue plus contextual per-domain links; avoid duplicated stores.

## 25–30 Domain display
25. Show final calculated score and component results only when supported by verified rules.
26. Show available measurements and missing status, never infer missing as zero or compute unsupported final grade.
27. All exam attempts and makeups on one screen.
28. Group event table with detail opening.
29. Delegated choice: summary and matrix with drill-down, mobile-friendly filters.
30. Delegated choice: raw validated measurements + explicit "no verified score" status; no made-up or temporary rule presented as authoritative. Professional source and approvals required for scoring changes.

## 31–36 Insights
31. Fast domain selection on entry.
32. Prioritize comparable trends over time.
33. Both charts and table for authorized aggregate comparisons.
34. One concise explanatory sentence per graph, details on demand.
35. Delegated choice: recommendations at home when trustworthy data supports actionable links; state missing evidence clearly.
36. Delegated choice: deterministic/rule-based recommendations first; optional explanatory group-only assistant and report summary only after provider/privacy approvals. No external raw personal data; no automated individual judgments.
Existing MIN_GROUP=5, complementary suppression, no names/IDs/rankings in analytics UI/API/export remain mandatory. Individual authorized record remains separate.

## 37–42 Reports and management
37. Polished PDF primary; retain previously approved Excel where appropriate.
38. Date range + domain selection.
39. Concise report with central charts; consistent definitions, source and missing-data semantics.
40. Commanders filter/compare aggregate reports within approved scope; existing full export admin-only remains unchanged.
41. In-app reminders only.
42. Central authorized search + local filters.

## 43–48 Delivery
43. Remain on free architecture; propose paid alternative only if necessary for owner approval, no paid commitment.
44. Improve original website only via reviewable candidate branches; no live changes until single accepted release.
45. Update owner after each meaningful completed phase.
46. End-to-end acceptance: group intake -> admin approval -> canonical card -> authorized structured entry -> reload -> scoped aggregate insight -> audited authorized report; reject unauthorized flows and real data.
47. Final verified TEST link + focused usage guide + test report, exact commit and deployment evidence, rollback.
48. Freeze the decisions, begin work in TEST; not a release/real-data authorization.

## Implementation order and gates
A: Stable baseline, explicit parity and approval criteria; current hosted version and source SHA matched at prior status review but authenticate live before accepting.
B: Intake group flow and canonical mapping; permissions, identity and privacy first.
C: Draft/confirm entry and correction/completion flows, source-verified score semantics.
D: Refined four-tab UX, mobile forms and no clipping, stable route state.
E: Group-only trends, charts/tables and concise PDF filter/export.
F: Run independent acceptance review of evidence (not an independent human audit), synthetic E2E through every approved role, mobile/browser/accessibility, server-side denial, backup/restore and exact candidate smoke. Require protected deployment authorization and verify hosted read-back. No real-data usage without organizational and owner approval.

## Owner addendum — later 2026-12-24
- Commander may view all active trainees in the currently authorized course; trainees assigned to the commander are shown first, with a quick "my trainees" filter. Other trainees are read-only with basic identity (name and group) and limited recorded professional status, not personal number, contact, private notes, assessments, documents, actor data, equipment or operational detail. Existing assigned-only operational entry selectors, write/correction authorization, private routes, cross-course isolation and aggregate MIN_GROUP=5 remain unchanged. Viewer/form-only roles do not acquire this new permission.
- Make home pleasant to open daily: public city weather. **Latest owner correction: remove the daily question completely; do not reintroduce prompts, answer buttons, tracking, or a replacement quiz.** No geolocation or course location; the user picks a generic public city. Existing home professional overview stays first. Weather data is a public informational model, not a safety/operational decision service.
- Weather provider candidate Open-Meteo (public model API, non-commercial terms and attribution: https://open-meteo.com/en/docs and https://open-meteo.com/en/terms). No recurring cost, no key, no user/location/course information forwarded, no permission expansion. External integration remains disabled until provider review and explicit enablement on synthetic TEST; unavailable data must be shown honestly, never invented.
