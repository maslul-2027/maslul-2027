# Group intake — initial implementation candidate (synthetic TEST only)

Owner decisions: docs/OWNER_ACCEPTANCE_2026-12-24.md, corrected item 14.
Base before changes: 9cbe4cb1bcff0646b1588b5801de44b3394f89e9.
Existing original app only. No hosted data was accessed, changed or deployed.

## Implemented
* Admin issues one group invitation for an existing, authorized team; the same link can be sent to the entire selected group. Existing individual invitations remain supported by the API and in the open-invitation list.
* Group invitations are time bounded and revocable, stored by token hash. A submission creates a separate encrypted pending review request, not a canonical record. A keyed group/identity hash and an atomic D1 transaction prevent multiple pending records or overwrite when the same claimed identifier is submitted concurrently; duplicates receive an indistinguishable acknowledgement to avoid disclosing whether an identifier has submitted. Revoking a group invitation stops future submissions but preserves already submitted review requests.
* Admin approves each request via the pre-existing canonical record creation and emergency-contact path, with canonical uniqueness and atomic status transition. The form capability is submission-only: it is not authentication or an authorization proof. The administrator must verify identity, eligibility and scope before approval.
* Schema version 3 is additive; version 1/2 upgrade and old records are covered by regression; the recovery runbook revokes group invitations too. Same-origin checks, TEST gate, validation, privacy, pending-review cap and audit kept. Group link is bounded by both global IP and invitation-level request throttles; the existing tighter legacy/invalid-token limiter remains.
* Current form mapping: name, claimed identifier, gender, date, optional role and the existing optional private emergency-contact structure go to their existing canonical fields, not notes. Missing optional values remain missing. Exact approved original form template/wording is still UNVERIFIED; no real submissions were retrieved and no new fields invented.
* Candidate currently selects an existing team for the group. Department-wide invitation with assignment on review and independent per-person commander assignment still need a separate scoped design and tests; not claimed complete.

## Evidence
Local code reconstructed from verified repository blobs; native build baseline SHA-1 matched the repository preview blob, and the candidate generated preview was rebuilt from source.
Worker + in-process SQLite D1 shim: 35 scenarios, 35 passed, 0 failed, including concurrent group submissions, duplicate/replay, reject, revoke, expiry, migration, audit/recovery, independent admin login/card readback, role/scope, field mapping and legacy paths.
Targeted group browser E2E updated for two anonymous contexts, one link, duplicate replay, responsive field checks, admin approval and reload. Local Chromium launch failed before test execution because the installed launcher referred to a missing binary. Browser test NOT RUN locally; require CI browser and real workerd/D1, then hosted TEST E2E and approval before release.
No real trainee data, actual identity proof or organizational authorization. No production readiness claim. Keep deployment unchanged until consolidated owner-accepted release.
