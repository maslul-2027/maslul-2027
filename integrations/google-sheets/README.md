# MASLUL 2027 — EVENT HUB | synthetic TEST only

## Product contract

All operational course data are entered in **Google Sheets**, not native MASLUL app forms. The application is the trusted insights, drill-down, permissions, and reporting surface.

One company-wide root folder. One **main workbook** is the navigation hub; each profession has a registry; **each navigation, exam or shooting day has its own persistent Google spreadsheet file**. No folders per team or department. An event contains its own metadata and persons/results. Its Drive URL remains stable so commanders can return later.

## Current working pieces (verified using Google Sheets API, 30 Nov 2026)

- Main Google spreadsheet with tabs: `בית`, `פתיחת אירוע`, `ניווטים`, `מבחנים`, `ימי קליעה`, `היסטוריית קליעה`, `הגדרות ניקוד`, `הנחיות`, `יומן ירי (מערכתי)`.
- 3 separate **native** event templates: nav, exam, shooting; 3 independent synthetic example copies; links in the main registry; backlinks in each event file; no real records.
- Navigation event-specific weights **5% planning, 5% debrief, 90% scored points**, editable in draft; sum must equal 100. Sample first person's 12/20 points, planning 4/5, debrief 5/5 = 63. Changing weights to 10/10/80 gives 66; restoring returns 63. Sheets score is preliminary only, never authoritative.
- Exam has A/B/C score columns, threshold 80, draft A=30%, passing retake=70%, plus special rule that A passing uses 100% A. Tested: A=60,B=88 ->79.6 weighted final while **passed** status derives from B>=80; A=50,B=70,C=90 ->78 and commander-meeting requirement; B failed requires meeting regardless of C result. Changing retake weights to 40/60 changes example weighted final to 76.8, verified then restored. Exact official semantics in `src/Calc.gs` / `src/Exams.gs`.
- One shooting day has explicit per-person `טווח`, `לא טווח`, `טרם דווח`, optional test type and score, plus a native summary; the synthetic example displayed 4 fired, 1 not fired, 1 not reported and 2 numeric exam scores, matching source.
- Main shooting-history sheet queries separate `יומן ירי (מערכתי)` table for past **fired** date, report count, days since, numeric-test counts. Confirmed with 4 synthetic ledger rows: fictional soldier with two firing entries -> last 20 Nov 2026, count 2; unfired cases excluded. Cleared test rows. **Journal does not yet update automatically from external Sheets.** Script PoC below adds that logic after authorization, but is NOT installed.

## Code in this branch

`integrations/google-sheets/MaslulEventHub.gs` is a Google Apps Script V8 prototype for:
- processing new-event request rows from the main tab `פתיחת אירוע`, copying the matching template to the dedicated TEST folder, setting name/date/backlink and adding a registry link;
- writing a technical UUID into hidden request column G and tracking copy IDs for best-effort retries;
- periodically rebuilding the shooting ledger from per-day event files (only days marked `הושלם` are eligible);
- time-driven triggers for creation (every 5 minutes) and journal refresh (hourly).

**NONE of this code has been run or installed in Google; it is a candidate for QA.** This is a TEST-only prototype, not production-grade service auth, cross-account permission policy, durable idempotency, exact user edit audit, or Cloudflare integration.

## Configuration (one-time, requires an authorized Google account)

The GitHub repository is PUBLIC; therefore **do not commit IDs of Google Drive files to it**, particularly with anyone-with-link sharing. Add these values to the **Apps Script project's Script Properties** (not source code):

| Script Property | Meaning |
|---|---|
| `MASLUL_MASTER_ID` | main synthetic-TEST spreadsheet ID |
| `MASLUL_EVENTS_FOLDER_ID` | synthetic event-templates folder ID |
| `MASLUL_NAV_TEMPLATE_ID` | navigation template ID |
| `MASLUL_EXAM_TEMPLATE_ID` | exam template ID |
| `MASLUL_SHOOT_TEMPLATE_ID` | shooting-day template ID |

Bind a project to the TEST master workbook, add the source as `Code.gs`, set those properties in Project Settings, inspect requested Drive/Sheets authorization scopes, then explicitly run `maslulInstallTest` **only after reviewing permissions**. If the owner declines or cannot grant permission, the already-created template files and manual links remain usable. Do not copy real data or install triggers on company-B documents.

Security warning: an installable trigger runs with the creator's privileges and cannot reliably attribute individual edits to all link editors. In an Anyone-can-edit sheet, someone with the link may create many synthetic event copies by entering requests; this script has no user-specific RBAC. Before production, move to authenticated request creation and a server-side allowlist, quotas, activity audit, and explicit admin approval.

## QA gate / known limitations

- [x] Three example files created from distinct verified templates; links reopen.
- [x] Navigation and exams formulas with fictional fixtures; nav/exam weight change tests were performed and reverted.
- [x] Shooting-day participant and status summary formulas; 4/1/1 counters verified.
- [x] Cumulative shooting-history query tested with fictional ledger rows and cleaned up.
- [ ] Script actually installed and tested using a linked Google account, with same-row retry and concurrent edits.
- [ ] Button/menu and request queue creation verified on iOS/Android; desktop custom menu alone is not a mobile workflow.
- [ ] Script journaling trigger observed end to end; editing a `טיוטה` must not count as last actual firing.
- [ ] Approved event versions and weights cannot be silently changed retroactively.
- [ ] Drive → authenticated Cloudflare D1 sync, synthetic E2E, restore, permissions, MIN_GROUP=5 privacy.
- [ ] Report-builder and insights UI connected to actual signed-in data and source traceability.

**Never merge or deploy this branch to the hosted Cloudflare TEST without an explicit owner release approval, and never connect real military/personnel data.**
