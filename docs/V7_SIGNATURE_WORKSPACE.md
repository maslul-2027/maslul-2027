# MASLUL V7 — Signature workspace, synthetic TEST only

## Product direction
Owner accepted the C visual concept and requested a more creative, engaging,
easy-to-use system, with ChatGPT as an example of frictionless access, not a UI
to copy. The original MASLUL signature uses white, deep graphite, burgundy,
Miriam Libre headings/figures and Alef body text, an original Hebrew wordmark,
open row lists, one main entry action, and directional, responsive navigation.
No new subscriptions, external fonts, network AI, data stores or service calls.
Existing permissions and form, report, scoring and event workflows are retained.

## Evidence-based decisions
- OpenAI mobile experience: https://help.openai.com/en/articles/20001723-using-the-new-experience-in-the-chatgpt-mobile-app —
  expose useful actions with little navigation; no copy of the proprietary UI.
- Apple design principles: https://developer.apple.com/design/human-interface-guidelines/design-principles/ —
  focused controls, consistent hierarchy and high-quality interactions.
- Apple typography: https://developer.apple.com/design/human-interface-guidelines/typography —
  readable text and two typefaces at most.
- NN/g progressive disclosure: https://www.nngroup.com/articles/progressive-disclosure/ —
  keep frequently used actions visible and expose other tools through search.
- Linear redesign: https://linear.app/now/how-we-redesigned-the-linear-ui —
  quieter chrome and distinct views with consistent hierarchy.
- W3C contrast, reflow, target size: https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum
  https://www.w3.org/WAI/WCAG22/Understanding/reflow
  https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum
- Miriam Libre typeface: https://github.com/MichalSahar/Miriam-Libre
  Alef: https://shual.com/alef-opensource-webfont/ (see font license).
  Font assets are self-hosted, original outlines, WOFF packaging only.

## Interaction
Local action finder indexes only existing entry actions permitted by the
entry resolver (no write entries for viewers) and existing read routes.
Search never queries soldier data, stores text or transmits requests; it
opens the existing authorized form through the existing route. No match and
Escape supported. It is intentionally not an AI chatbot.
Primary entry CTA remains directly available. Existing home shortcuts,
scoped people and findings remain. A label and numeric value accompany
each group-safe navigation mean; no fabricated trend. Group count must already
be safe from the server, each chart item non-suppressed with count >=5;
no new API calls or client-side recomputation from person records.

## Release gates
Fix V6 regression gate_23: late hover CSS had overridden active scaling. V7
restores active transform and 50 ms active transition after hover rules.
Keep existing full motion regression E2E, no weakening. Cross-engine tests
now also check action finder, actual form, desktop 1280 px and both local fonts.
Secure-browser viewer test verifies write-search exclusion. Generated preview,
local fonts, staged allowlist, Cloudflare static, and unified mobile contract
must pass. Full browser regression + visual inspection before release.
No physical-device or complete WCAG conformance claim. Synthetic TEST only;
existing Cloudflare deployment manual approval gate is not bypassed.


## V7.1 — quick-start and keyboard correction
Full V7 CI detected the focused search field had no outline even though its
wrapper changed appearance (native gates 08/13 and strict synthetic suite).
Restore a visible 2px wine outline on the focusable input itself; retain the
unmodified gates. See WCAG 2.4.7 Focus Visible:
https://www.w3.org/WAI/WCAG21/Understanding/focus-visible.html
The three role-filtered quick-start shortcuts open the existing screens
directly. Recognize a bounded Hebrew verb/filler vocabulary (e.g. "אני רוצה
לפתוח מסע חדש"), distinguish write/read requests, and open only an existing
authorized action. Escape restores the shortcuts; no automatic saving, model,
person search, external telemetry, or new endpoint. Two read-only shortcuts
for a viewer. Cross-engine tests exercise shortcuts, phrase, Enter, Escape,
focus indicator, and read/write separation.
