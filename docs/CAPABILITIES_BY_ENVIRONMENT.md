# יכולות לפי סביבה (נוצר אוטומטית — אין לערוך ידנית)

מקור: `docs/route-evidence-ledger.json` (ראיות הדמו הציבורי) וסוויטות השרת הרשומות ב-`scripts/build_env_ledger.js`. מסמך זה **לא משדרג** שום סטטוס, ולא קובע שכל הנתיבים עובדים בכל סביבה.

## ארבע סביבות, ארבע רמות הוכחה
| סביבה | מה זה | הוכחה | מה אסור להסיק |
|---|---|---|---|
| 1. דמו ציבורי בדפדפן | מנוע מקומי ב-localStorage, נתונים סינתטיים, ללא שרת | 160 מתוך 178 נתיבים מסומנים PASS_SYNTH_E2E: בדפדפן, בקריאות שמקורן בממשק ומתואמות לקלט/תנועת משתמש (`interaction_verified` בלדג׳ר). זו הוכחה שהמסך קורא לנתיב אחרי תנועה, **לא** אימות סמנטי מלא של כל התהליכים | לא מוכיח הרשאות שרת, התמדה בין מכשירים, קבצים או גיבוי |
| 2. שרת TEST מקומי מאומת (HTTPS, loopback / חבילת Windows) | אותו UI מול שרת אמיתי: כניסה, סשנים, הרשאות, קבצים מוצפנים | **הוכחות הרצה ב-HTTPS (דחיות הרשאה והמסלול המלא):** `tests/secure_test_server.js`, `tests/marches_server.js`, `tests/documents_server.js`, `tests/report_export.js`, `tests/backup_restore.js`, `tests/full_backup.js`, `scripts/e2e_secure_browser.js`, `scripts/e2e_report_export_browser.js`, `scripts/e2e_backup_restore_browser.js`, `scripts/e2e_documents_browser.js`, `scripts/e2e_release_package.js` (Windows ב-CI). אין כאן טענה שכל הנתיבים הורצו ב-HTTPS | מחשב אחד בלבד; לא נגיש ממכשיר אחר |
| 2א. שומרי סיווג והרשאה בלי הרצת HTTPS (לא נחשבים הוכחת שרת) | בדיקות Node על המנוע בזיכרון עם זהות מדומה | `tests/route_table.js` הוא שומר **מלאי וסיווג** (כל נתיב מסווג ידנית, רשימת חסומים) ואינו בודק הרשאה בזמן ריצה; `tests/d7_authz.js`, `tests/v1_pentest.js`, `tests/uxqa_server.js` הן סריקות הרשאה על המנוע, לא על שרת HTTPS | לא להציג כ"בדיקת שרת מאובטח" |
| 3. שרת TEST פרטי משותף מתארח | Cloudflare Workers + D1, TEST סינתטי בלבד | **DEPLOYED**; ריכוז עדכני לפי תאריך ו-SHA: [HOSTED_TEST_STATUS.md](HOSTED_TEST_STATUS.md). תהליכי מנהל נבחרים נבדקו באתר מחובר; תהליכי מפקד, רשת ומכשירים פיזיים מוגדרים בנפרד. | אין להסיק מבדיקת מנהל או מ-CI שכל הנתיבים או כל התפקידים נבדקו באירוח |
| 4. נתונים אמיתיים | | **אסור כרגע.** דורש אישורי בעלים, ארגון ואבטחה (go/no-go), ו-pen-test | אישור הדמו אינו אישור לכך |

## הסבר המספרים (178 / 160 / 5 / 13)
- **178** נתיבי API מסווגים; התאמה למלאי המקורי נבדקת בהמשך.
- **160 PASS_SYNTH_E2E**: נקראים בדמו הציבורי בקריאות שמקורן בממשק ומתואמות לקלט משתמש (`interaction_verified`); זה אינו אימות סמנטי מלא של כל תהליך.
- **5 POLICY_BLOCKED**: חסומים בכוונה בגבול הבקשה לכל התפקידים: `dash.trends`, `reports.build`, `ai.draft`, `ai.drafts`, `ai.reviewDraft`.
- **13 BLOCKED_NOT_CONNECTED בדמו הציבורי**: דורשים מנוע קבצים או חיבור חיצוני. מתוך אלה, נתיבים המחוברים בשרת המקומי מסומנים בטבלה לפי ראיות הסוויטות; אין להסיק שהם מחוברים בענן.
- 160 + 5 + 13 = 178 נתיבים בשלושת הסיווגים האלה. זה אינו ציון מוכנות.

## הנתיבים הלא-מחוברים בדמו (13), ומה מצבם בכל סביבה
| נתיב | דמו ציבורי | שרת TEST מקומי | פרטי משותף |
|---|---|---|---|
| `reports.generate` | NOT_CONNECTED | עובד (HTTPS; `docs/REPORT_EXPORT_TEST.md`) | לא הוכחה זרימת קבצים מלאה באירוח |
| `reports.fullExport` | NOT_CONNECTED | עובד (HTTPS; `docs/REPORT_EXPORT_TEST.md`) | NOT_CONNECTED (חסימה מפורשת ב-Worker) |
| `reports.download` | NOT_CONNECTED | עובד (HTTPS; `docs/REPORT_EXPORT_TEST.md`) | לא הוכחה זרימת קבצים מלאה באירוח |
| `docs.upload` | NOT_CONNECTED | עובד (HTTPS; `docs/DOCUMENTS_TEST.md`) | לא הוכחה זרימת קבצים מלאה באירוח |
| `docs.download` | NOT_CONNECTED | עובד (HTTPS; `docs/DOCUMENTS_TEST.md`) | לא הוכחה זרימת קבצים מלאה באירוח |
| `ocr.start` | NOT_CONNECTED | חסום: אין מנוע OCR | לא הוכחה זרימת קבצים מלאה באירוח |
| `backup.create` | NOT_CONNECTED | עובד (HTTPS; `docs/BACKUP_RESTORE_TEST.md`) | NOT_CONNECTED (חסימה מפורשת ב-Worker) |
| `backup.verify` | NOT_CONNECTED | עובד (HTTPS; `docs/BACKUP_RESTORE_TEST.md`) | לא הוכחה זרימת קבצים מלאה באירוח |
| `backup.plan` | NOT_CONNECTED | עובד (HTTPS; `docs/BACKUP_RESTORE_TEST.md`) | לא הוכחה זרימת קבצים מלאה באירוח |
| `backup.restore` | NOT_CONNECTED | עובד (HTTPS; `docs/BACKUP_RESTORE_TEST.md`) | NOT_CONNECTED (חסימה מפורשת ב-Worker) |
| `backup.recover` | NOT_CONNECTED | עובד (HTTPS; `docs/BACKUP_RESTORE_TEST.md`) | NOT_CONNECTED (חסימה מפורשת ב-Worker) |
| `backup.prune` | NOT_CONNECTED | עובד (HTTPS; `docs/BACKUP_RESTORE_TEST.md`) | לא הוכחה זרימת קבצים מלאה באירוח |
| `migration.run` | NOT_CONNECTED | חסום: מושבת בכוונה | POLICY_BLOCKED |

דוחות PDF/XLSX קבוצתיים בצד הלקוח הם זרימה נפרדת מנתיבי השרת לעיל; אין לראות בהם ייצוא מלא או גיבוי. ראו [HOSTED_TEST_STATUS.md](HOSTED_TEST_STATUS.md).

## כיסוי לפי קבוצה
| קבוצה | נתיבים | דמו PASS | נקראים בשם בקוד סוויטות שרת (רמז כיסוי בלבד, לא הוכחה) |
|---|---|---|---|
| acttypes | 4 | 4 | 1 |
| ai | 4 | 1 | 4 |
| alerts | 4 | 4 | 0 |
| analytics | 1 | 1 | 1 |
| assess | 2 | 2 | 1 |
| assignments | 5 | 5 | 0 |
| attendance | 4 | 4 | 3 |
| audit | 1 | 1 | 1 |
| backup | 7 | 1 | 7 |
| correction | 3 | 3 | 3 |
| courses | 6 | 6 | 3 |
| dash | 6 | 5 | 4 |
| docs | 8 | 6 | 3 |
| emergency | 3 | 3 | 3 |
| events | 2 | 2 | 1 |
| exams | 7 | 7 | 1 |
| favorites | 2 | 2 | 0 |
| fitness | 19 | 19 | 5 |
| followups | 3 | 3 | 0 |
| forms | 4 | 4 | 3 |
| import | 6 | 6 | 1 |
| marches | 3 | 3 | 2 |
| meetings | 6 | 6 | 4 |
| migration | 1 | 0 | 1 |
| mk | 3 | 3 | 0 |
| nav | 4 | 4 | 2 |
| navtypes | 4 | 4 | 0 |
| notes | 2 | 2 | 0 |
| ocr | 5 | 4 | 0 |
| preflight | 2 | 2 | 0 |
| qual | 10 | 10 | 0 |
| readiness | 4 | 4 | 0 |
| record | 4 | 4 | 2 |
| reports | 8 | 4 | 6 |
| settings | 2 | 2 | 1 |
| snote | 3 | 3 | 0 |
| soldiers | 9 | 9 | 5 |
| tasks | 4 | 4 | 1 |
| users | 3 | 3 | 1 |

## התאמה לחוזה המקורי (174 נתיבים) — נבדק אוטומטית
- 174/174 preserved; additions fitness.preview, fitness.reference, reports.exportAuthorize, reports.exportComplete; current 178/178 classified
- מקורות: `docs/capability-inventory.json` (174 נתיבי החוזה המקורי, לא נערך), `src/Code.gs` (רשימת API_) ו-`docs/route-evidence-ledger.json`. הבדיקה: `scripts/check_contract_route_parity.js` (נכשלת על נתיב חסר, כפול או תוספת לא מוצהרת).
- התוספות המוצהרות והמאושרות בלבד: `fitness.preview`, `fitness.reference`, `reports.exportAuthorize`, `reports.exportComplete` (ניקוד כש״ג וייצוא דוחות). הן מסווגות ואינן מוסתרות.
- זו בדיקת סיווג בלבד: היא **אינה** טוענת ש-178 הנתיבים פעילים בכל סביבה; ראו טבלאות הסביבות למעלה.

## מגבלות וחסמים
OCR, הגירה, חיבורי Drive/Google, אישור מקצועי לטבלאות כש״ג, גיבוי עצמאי קבוע, בדיקות מכשירים פיזיים ואישור שימוש בנתוני אמת — ראו [HOSTED_TEST_STATUS.md](HOSTED_TEST_STATUS.md).
