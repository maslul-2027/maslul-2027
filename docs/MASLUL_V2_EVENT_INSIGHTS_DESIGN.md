# MASLUL V2 — event-first Sheets → evidence-first application

## Working product decisions (owner, 30 Nov 2026)

- **Sole human operational entry surface: Google Sheets.** App becomes insights, read-only evidence exploration and reports. Never recreate app-native marksmanship/exam/navigation entry forms.
- **Central company Drive + ONE master Google Sheet + per-domain register + ONE persistent spreadsheet per event.** No per-team file copies or team folder tree.
- The owner can edit **draft weights** per event, including navigation planning/debrief/points and theoretical exam A/retake percentages. Changes to *approved* scores require signed versioning and permissioned correction, not silent historical recalculation.
- A shooter/event roster records **fired, did not fire, not reported**, whether a test occurred, grade when applicable, distance/weapon, and a consolidated last-shot view across completed days.
- Preserve app rules from `src/Calc.gs`, `src/Navigation.gs`, `src/Fitness.gs`, `src/Exams.gs`, and `src/Marksmanship.gs`: don't reinterpret missing scores as zero, don't invent scoring tables or pass rates, don't mix YLM and standard shooting.

## V2 app experience

### Home
- Immediately visible: course selector, user's real authorized scope, freshness/last-successful-sync, completion denominator and unknown/rejected rows.
- 3–5 prioritized factual findings (never promotional AI text) with source event and explicit n/eligible + comparison baseline + data quality caveat.
- Accessible quick actions: `צור דוח`, `חקר אירועים`, `תמונת חניך`, `פתח קובץ מקור`.
- At 390 px iPhone width, only one column; card title must answer a concrete question and top-level navigation is not a feature dump.

### Events
- Domain list of actual event records indexed by immutable file ID plus server-side event UUID, readable name, date, current version, status and sync freshness.
- Event detail: participants, reported vs missing, grades **only for validated records**, distribution and trend against same-type comparable completed events.
- One click deep link to the exact Google event workbook for entry/correction. No duplicate human entry in app.

### Universal report builder
- Guided templates: course status, one event, cross-event trend, team/department comparison, data-completeness queue, shooting last-date, a private authorized soldier timeline.
- Controlled query pipeline: domains → measure(s) → eligible cohort / department / team → valid date/event scope → group → comparator → preview → PDF/XLSX/CSV.
- Optional natural-language prompt compiles to an explicit validated typed query plan and shows user an editable preview, **not direct SQL and not an unconstrained LLM with access to private soldiers**.
- Every number from the same semantic metric registry used by screen, PDF and Excel. Explain exact numerator, denominator, timestamp, scoring version, discarded rows and event status.
- MIN_GROUP=5 aggregate suppression *plus complementary inference prevention* on charts, drilldowns, table exports and saved reports. Individual records only in a dedicated per-person permission-checked view.
- Accessible alternatives to charts: keyboard-interactive filters and HTML table plus textual figure caption. Never infer causes from a correlation without evidence.

### Detailed examples
**Navigation:** event metadata stored once; grade preview = plan/5 × w_plan + debrief/5 × w_debrief + points/total × w_points if all exist and weights sum 100. Server keeps approved snapshot with scoring_version; saved event links never rotate.

**Exam:** A score >= pass threshold → final = A; else B attempted, B>=pass → final = (A×wA + B×wRetake)/100; else C attempted, C>=pass → final = (A×wA + C×wRetake)/100. B failing requires commander conversation even if C passes. Show **pass status** separately from weighted numerical final; a passed B/C can have weighted final under pass threshold.

**Shooting:** one event file for each day, report denominator is eligible participants, statuses distinguish did not fire and missing. An exam score does not exist when no exam was conducted; regular and YLM separate. Consolidated history counts only completed/validated shooting days with actual shots (not future scheduled/draft), shows last date and accurate days since. Preserve provenance back to specific file/date.

### Trusted sync boundary
A privileged script running as file owner is **not individual authentication**. A public edit link is not a security boundary. Production intake needs a separate authenticated server-side allowlist, source workbook registry, signed per-event version, actor audit, retry-safe idempotency, duplicate-name disambiguation with technical IDs hidden from the Sheets UI, corrections workflow, privilege restriction, and proof that a query and PDF cannot bypass access control.

## Verification and release

- Spreadsheet calculations and links are **actually verified** with six synthetic participants in 3 event copies; no real user data.
- The supplied standalone HTML V2 preview in the ChatGPT conversation is a **static synthetic UI prototype**, not a live Cloudflare deployment, and its data don't update from Sheets.
- Apps Script source was committed only on a separate **draft feature branch**, NOT installed in Google. It uses Script Properties so Google file identifiers don't enter this public GitHub repository.
- Current hosted Cloudflare TEST remains unchanged; do not merge/deploy or remove existing input UI until the new ingestion and app UX are signed-in E2E tested and the owner explicitly approves the protected cutover.

## Minimum acceptance tests

1. Event create→reopen, duplicate title, concurrent requests, partial failure, offline/retry and cancellation.
2. Changing draft weight modifies preview; changing weight after approved snapshot must create a new authorized version, never retroactively change official score.
3. Exams A pass, A fail→B pass, B fail→C pass, all fail, B no A, C no B, weighted final/pass status separated.
4. Shooting: fired/non-fired/not-reported, exam/no-exam, test score missing, future scheduled vs completed, shooter last-date across days, duplicate same-day.
5. Cloudflare sync boundary: tampered source File ID, wrong team/course, missing / duplicated / deleted rows, event file moved/renamed, Google trigger miss, auth and log source.
6. Reliable PDF and Excel bytes, aggregate suppression n=0/1/4/5/9/10 including complementary disclosure and scope-based exports.
7. iOS / Android Sheets + app mobile 360, 390, 414 px, RTL, touch, keyboard, reduced motion and genuine visual QA.
8. Backup restore and rollback on isolated synthetic dataset.
