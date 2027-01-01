# MASLUL 2027

מערכת ניהול מסלול — ממשק עברי RTL, חניכים, מפקדים, מעקבים, מדדים ודוחות.

**בעל המוצר:** המשתמש · **ניהול מוצר, פיתוח וקבלה:** ChatGPT.

## עבודה בסביבת הבדיקה הנוכחית

- [כניסה לאתר TEST](https://maslul-test.maslul2027.workers.dev/#/home) — נתונים סינתטיים בלבד.
- [מדריך שימוש, ראיות קבלה וחסמים עדכניים](docs/HOSTED_TEST_STATUS.md) — מתחילים כאן.
- [מלאי יכולות לפי סביבה](docs/CAPABILITIES_BY_ENVIRONMENT.md)

## מסמכי אפיון והיסטוריה

- [חוזה ניהול וביצוע — מהדורת 20.11.2026](docs/PROJECT_MANAGEMENT_CONTRACT.md)
- [לוח המשימות וסדר השחרור להיום](docs/TODAY_EXECUTION_BOARD_2026-11-20.md)
- [עיצוב הזהב המקורי — PR #10](https://github.com/maslul-2027/maslul-2027/pull/10)
- [הנחיות UX וחסמי שימוש אמת](docs/RESTORE_ORIGINAL_UX_AND_TODAY_RELEASE_GATES.md)
- [החלטות הבעלים העדכניות](docs/OWNER_CURRENT_CHARTER_2026-11-20.md)
- [מיפוי 174 פעולות API](docs/capability-inventory.json)
- [שערי שלמות/Parity](docs/FEATURE_PARITY_GATE.md)
- [לוח התיאום החי — Issue #28](https://github.com/maslul-2027/maslul-2027/issues/28)
- [סביבת הדגמה ציבורית סינתטית](https://maslul-2027.github.io/maslul-2027/)

> **אזהרה:** GitHub Pages היא סביבת הדגמה עם נתונים מומצאים. אין להזין נתוני אמת/חיילים או מידע פרטי; אין לטעון שמערכת מבצעית מוכנה בלי בדיקות ואישורי אבטחה/ארגון.

## מבנה טכני

The current isolated TEST app is the website on Cloudflare Workers + D1, not Google Sheets. Apps Script sources are historical/engine source; the Worker builds from them. The repository contains source and synthetic tests only; it does not authorize use of real personnel data — see `SECURITY.md`.

- `cloudflare/free-shared-test/` — current TEST Worker and D1 runtime.
- `native/` + `preview/` — native Hebrew RTL interface and build inputs.
- `src/` — engine source (`*.gs`) and historical interface (`Index.html`)
- `tests/` — Node + Playwright suites (`npm run test:ci`; Node 22, Playwright 1.63.0)
- `test_only/` — manifest for the personal TEST project (access MYSELF); `src/appsscript.json` is the production-style manifest
- `docs/` — status, decisions, privacy exception register, deployment plan (deployment is disabled), Google TEST smoke + rollback plan

Work happens on feature branches via pull requests (never directly on `main`). Synthetic data only.
