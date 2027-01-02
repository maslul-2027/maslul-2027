# Intake and private profile follow-up — synthetic TEST only

Base: 006c43ce0adefd3847ce182042c405f4351b6fd4 (Cloudflare TEST branch). No environment, billing, account or role changes.

- One department automatically selected and omitted as a form control when exactly one is available. Multiple-department courses retain their existing choices; no historical course or assignment data is deleted.
- Group intake requires a contact name and valid telephone at the server. No relationship question in this flow/card. A neutral legacy marker is stored when the relationship is not supplied; existing data and the legacy API remain compatible.
- The card and edit form no longer display the sociometric-third field. Existing stored values are preserved; no destructive migration.
- Optional synthetic administrative fields are explicitly allowlisted, validated, and persisted under profile_ keys in the existing private detail table. No new route or permission widening; the existing admin-only emergency read/write flow handles the section. Readback and updates use the same private store; audit records field identifiers rather than values. No new medical or operational fields.
- Existing pending requests remain reviewable. Existing group invite links are supported; new group submissions must provide emergency contact.
- Local Node 24 in-process Worker + SQLite shim: 49 passed, 0 failed; tests cover readback, duplicate/concurrency, scope, private profile edit and missing/invalid contact. Source identity 4/4 and static 12/12 passed. Browser test updated for single and multi-department cases, required contact, profile readback, mobile layout. Local Chromium execution blocked (installed wrapper points to missing binary); CI browser and workerd checks required before protected deployment.
- No real personnel records read or imported; no production readiness or hosted release claim.
