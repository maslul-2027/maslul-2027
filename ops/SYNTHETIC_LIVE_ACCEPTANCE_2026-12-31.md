# 2026-12-31 synthetic TEST live acceptance and independent export drill

## Live application

- Worker: maslul-test, only synthetic TEST. Deployed source SHA 096d0f63c30f43aeac102c756feb6ee8ef379014, GitHub Actions 53035460513 successful, smoke RESULT=READY. Current Worker version bbe39e6f-72ab-40b8-87f2-94418a4d17ed at 100%; prior Worker version e70f4d82-2616-4635-a604-a85b531e8d2a. PR128 ops-only, no deployment.
- Authenticated browser: administrator sign-in succeeded. Preflight actual click: 4 PASS (D1 read, schema, authenticated admin, TEST flag), 2 NOT_VERIFIED (active DB recovery and organizational approval), 1 BLOCKED (independent backup). Same statuses after reload.
- Group insights loaded from server. PDF and XLSX each generated a browser download event; PDF reported server-registered export. File contents were not separately opened in this live exercise; automated export tests are separate.
- Personal fitness: created one new fictional card, selected only that card, submitted a draft with 20 pullups, correctly refused score because approved product decision N2 selects male weighted table max 15. Draft persisted across navigation. Corrected to 15 pullups, 20 dips, 10 Trap Bar reps, 0:40 shuttle and 10:00 3km; preview and saved score TEST 100; persisted after reload. Cancelled that result and marked only that card inactive. Active population returned to its original 61. No change to professional rules, scoring approval or existing record scores.
- Group intake: issued one new scoped one-day test link, public form opened, submitted only fictional inputs, request appeared in administrator queue, approved only that new request, new card opened with expected scope, enlistment date and synthetic emergency contact. Clothing sizes L/M confirmed after reload. Marked only the new test card inactive, revoked own test link; re-opening revoked link returned invalid/used/expired. Active population returned to 61. Original blank intake form schema still unverified. Browser tabs shared existing auth; this exercise does not prove independent anonymous session isolation (separate-context CI evidence exists).

## D1 export outside Cloudflare and restore (isolated, fictional fixture)

1. Created separate disposable source D1 database, not bound to a Worker, with three fixture tables and 5 rows: two people, one event and two scores 85/91 (sum 176).
2. Official D1 SQL export polling endpoint returned COMPLETE. The signed provider export was retrieved via browser as SQL text. Its rendered text was copied to a private temporary workspace; this is content-level retrieval, not original downloaded-file byte verification. No live D1 was exported.
3. Encrypted the retrieved text with OpenSSL CMS AES-256-GCM using throwaway RSA certificate/key; decrypted SQL bytes exactly matched retrieved SQL bytes (SHA-256 a1f34ae7e99e88e6c11933aaeaf2dabefd2d9c6d3562ab7e1472b9bab5d7aeeb). Restored into local SQLite; all 5 rows matched; integrity_check and foreign_key_check passed.
4. Imported the decrypted SQL into a separate disposable D1 database. A combined subsequent verification request containing PRAGMA returned SQLITE_AUTH (provider query restriction); verified three tables existed, then queried exact rows and table SQL independently. Source/target schema + row arrays matched across 4 comparisons (2 people, 1 event, 2 results, 3 schema definitions); relation orphan count 0. Remote physical integrity PRAGMA NOT RUN/unsupported in this path; local SQLite integrity PASS.
5. Deleted only the two newly created disposable D1 databases after checking both names/IDs. Listed remaining two original databases unchanged. Local SQL copies and temporary key/certificate/envelope removed. No credential or real personal information exported, no persistent external backup configured.

## Remaining gates

- This proves a provider export/independent encrypted restoration **method** on an isolated small fixture; not a retained periodic backup of the actual TEST database. Owner/authorized operator must approve private storage, recipient key custody/recovery, retention and data scope before any operational export; no actual live data or credentials exported in this exercise.
- Live distinct-role/second-device transactions, physical iPhone/Android checks, source-form validation, approved scoring provenance and organizational authorization remain incomplete. No claim of L1 complete or L2 approval.
- Do not reopen data policies, disable approval gates, or introduce paid services. No production changes; old records untouched.
