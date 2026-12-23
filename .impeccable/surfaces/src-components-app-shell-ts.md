---
version: 1
slug: "src-components-app-shell-ts"
primary_target: "src/components/app-shell.ts"
related_targets: []
---

# Diogenes dictionary screen

Scope: the whole app (search, results, entry, popovers, on-screen keyboard, setup). Mode: operate, with long reading in the entry. Audience: students and scholars of Ancient Greek equally. Job: find the right entry fast, then read it closely. Constraints: every current feature stays, polytonic Greek, offline fonts, text contrast of 4.5:1, 44px touch targets.

## Direction contract

- **THESIS:** Athenian painters made one scene twice, black on clay and clay on black. The two themes are those two sides. Refuses the navy-gold-serif scholar look and the orange-flooded pottery look alike.
- **OWN-WORLD:** Warm black and plain white grounds, off-white or black text, fired clay only for the headword, the selection, numerals and focus. GFS Didot for Greek, Source Sans 3 for English. A painter's double line under the header. Square corners, no cards.
- **STORY:** The reader types a form, sees the word lead the page, gets the short meaning at a glance, then moves through the senses by number.
- **FIRST VIEWPORT:** Header with mark, search box and tools above a double line; results at the left edge with the open word as a solid plate; headword at up to 92px with grammar beside it, short meaning, numbered senses in a 700px column, and a list of senses at the right.
- **FORM:** Two-sided vase, position 1 of the grounded list, restrained at the user's request. seed:c23f1a2ca678042f
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"

Decided: inside a sense, translations are strongest, Greek examples and connecting English one step quieter, references quietest. Tested on the real λόγος and λάζομαι entries in both themes.
