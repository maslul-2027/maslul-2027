# MASLUL V6 — Editorial command workspace (synthetic TEST)

This release changes presentation and navigation hierarchy, not record schemas, API
behavior, access rules, PIN auth, scoring, reports, or analytics suppression.

## Direction
White as the working canvas, graphite for the one home focus panel, wine as the
action accent. Rubik Hebrew/Latin local regular and bold, a single line-icon family,
tabular metrics, subtle borders, 8–13 px radii rather than nested pills. Mobile
bottom bar and desktop rail are the same four actual routes. Insight metrics precede
the people spotlight; all existing authorized navigation remains available.
Entry and settings use horizontal rows with explicit labels, forms use persistent
labels and 48 px controls. The warning about synthetic data stays visible.

## Research
- Google Material 3 Expressive: https://design.google/library/expressive-material-design-google-research
- Linear: https://linear.app/now/how-we-redesigned-the-linear-ui
- Apple typography: https://developer.apple.com/design/human-interface-guidelines/typography
- Rafael: https://www.rafael.co.il/ (professional visual tone, not its interface)
- IBM Carbon: https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines
- W3C WCAG: https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html
- Rubik: https://github.com/googlefonts/rubik (SIL OFL, see native/fonts/OFL.txt)

## Release checks
Exact generated asset hashes, locally served Hebrew font, real home actions,
responsive Hebrew 320/360/390/414 and 195 CSS px equivalent reflow, keyboard focus,
44 px touch targets, reduced motion, desktop rail, all existing synthetic-data
functional, group-only, role, backup/rollback and Cloudflare tests. No claim of
complete WCAG conformance or physical iPhone testing from automated checks alone.
Contrast calculations for main colors (WCAG relative luminance):
white/wine 7.56:1; white/graphite 15.06:1; secondary on white 6.16:1.
Do not merge or deploy until the release gates are green and the visual artifacts
have been inspected. Deploy only to the dedicated synthetic Cloudflare TEST branch,
with the existing manual approval.
