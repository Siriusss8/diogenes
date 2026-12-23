---
name: Diogenes
description: An Ancient Greek dictionary drawn as the two sides of one vase
colors:
  night-ground: "#14100e"
  night-raised: "#251d18"
  night-hover: "#231b17"
  night-text: "#f4ece5"
  night-greek: "#d3c8bf"
  night-muted: "#ab9d93"
  night-hairline: "#352b26"
  night-control-edge: "#7d6e64"
  fired-clay: "#e88a54"
  fired-clay-hover: "#f3a578"
  day-ground: "#fdfdfc"
  day-raised: "#ffffff"
  day-hover: "#f3f0ed"
  day-text: "#1b1613"
  day-greek: "#473d37"
  day-muted: "#695e57"
  day-hairline: "#ddd8d4"
  day-control-edge: "#8f857e"
  burnt-clay: "#a94a18"
  burnt-clay-hover: "#86370e"
  plate-clay: "#f0935c"
typography:
  display:
    fontFamily: "GFS Didot, Noto Serif, Times New Roman, serif"
    fontSize: "clamp(2.25rem, min(16cqi, 120cqi / letters), 5.75rem)"
    fontWeight: 400
    lineHeight: 1.1
    letterSpacing: "-0.01em"
  title:
    fontFamily: "GFS Didot, Noto Serif, Times New Roman, serif"
    fontSize: "1.6875rem"
    fontWeight: 400
    lineHeight: 1
  body:
    fontFamily: "Source Sans 3, system-ui, sans-serif"
    fontSize: "1.1875rem"
    fontWeight: 400
    lineHeight: 1.6
  body-phone:
    fontFamily: "Source Sans 3, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.6
  translation:
    fontFamily: "Source Sans 3, system-ui, sans-serif"
    fontWeight: 600
  label:
    fontFamily: "Source Sans 3, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
rounded:
  sm: "2px"
  md: "3px"
spacing:
  "1": "0.25rem"
  "2": "0.5rem"
  "3": "0.75rem"
  "4": "1rem"
  "6": "1.5rem"
  "8": "2rem"
  "12": "3rem"
components:
  button-primary:
    backgroundColor: "{colors.fired-clay}"
    textColor: "{colors.night-ground}"
    rounded: "{rounded.md}"
    height: "3.125rem"
    padding: "0 1.75rem"
  button-primary-hover:
    backgroundColor: "{colors.fired-clay-hover}"
  button-outline:
    textColor: "{colors.night-text}"
    rounded: "{rounded.md}"
    height: "44px"
  search-field:
    backgroundColor: "{colors.night-ground}"
    textColor: "{colors.night-text}"
    rounded: "{rounded.md}"
    height: "3.125rem"
    padding: "0 1rem 0 3rem"
  result-open:
    backgroundColor: "{colors.fired-clay}"
    textColor: "{colors.night-ground}"
  result-open-light:
    backgroundColor: "{colors.day-text}"
    textColor: "{colors.plate-clay}"
  key:
    backgroundColor: "{colors.night-ground}"
    textColor: "{colors.night-text}"
    rounded: "{rounded.sm}"
    height: "44px"
---

# Design System: Diogenes

## Overview

**Creative North Star: "Two Sides of One Vase"**

Athenian painters sometimes made one scene twice on the same vase: clay figures on black, then black figures on a light ground. The dark and light themes are those two sides. Dark is the default. What is clay on one side may be black on the other, and the open word swaps figure and ground.

The vase stays restrained. There are no key borders, pottery pictures or orange floods. The headword is the picture, and everything else is quiet enough to read for an hour.

**Key Characteristics:**
- One accent, fired clay, which always means something.
- A large Greek headword over plain, flat reading text.
- Hairlines and space instead of cards.
- Three text strengths inside an entry.
- Almost square corners.

## Colors

Warm black, plain white and one earthy orange. The component tokens above give the dark side; `src/styles/theme.css` holds both.

### Primary
- **Fired Clay** (#e88a54): dark theme. The headword, the open word's plate, sense numbers, links, focus, the main button and the header's double line.
- **Burnt Clay** (#a94a18): the light theme's accent, dark enough for text on white. Sense numbers, links, focus and the main button. The light headword and double line are black.
- **Plate Clay** (#f0935c): only the headword on the light theme's black plate.

### Neutral
- **Night / Day Ground** (#14100e / #fdfdfc): the page.
- **Night / Day Raised** (#251d18 / #ffffff): suggestions, History, Saved, credits and the Greek keyboard, which sit in front of the page.
- **Night / Day Text** (#f4ece5 / #1b1613): headings, short meanings and translations.
- **Night / Day Greek** (#d3c8bf / #473d37): Greek examples and the English that connects them.
- **Night / Day Muted** (#ab9d93 / #695e57): references, labels and short definitions in lists.
- **Night / Day Control Edge** (#7d6e64 / #8f857e): the outline of fields, keys and outlined buttons. Hairlines (#352b26 / #ddd8d4) only divide.

### Named Rules
**The Clay Means Something Rule.** Clay marks the word, the number, the link, the action or the focus. It never fills space for decoration; the header's double line is the one ornament.

**The Figure and Ground Rule.** The open word is a solid plate with its colours swapped: black on clay in dark, clay on black in light.

**The Contrast Rule.** Text keeps at least 4.5:1 and control edges 3:1 on every surface. `src/styles/visual.test.ts` checks it. Never fade text with opacity.

## Typography

**Display Font:** GFS Didot, with Noto Serif for the rare letters it lacks
**Body Font:** Source Sans 3

GFS Didot is a Greek face in the style of printed classical texts; it sets all Greek, and the name Diogenes. Source Sans 3 sets English. The change of typeface is what separates the two languages, so colour does not have to. All fonts are bundled for offline use.

### Hierarchy
- **Display** (400, up to 5.75rem, 1.1): the headword. It shrinks with the panel and with the word's length, so long words stay on one line where they can.
- **Title** (400, 1.6875rem, 1): the name in the header.
- **Body** (400, 1.1875rem, 1.6; 1.0625rem in narrow panels): entry text, at most 44rem wide. Greek within it is 1.0625em, to match the size of the English by eye.
- **Label** (400, 0.9375rem): list headings, sense names and references. Sentence case.

### Named Rules
**The Three Strengths Rule.** Inside a sense, translations are strongest (600, text colour), then the Greek and the connecting English (400, Greek colour), then references (400, muted). A student can scan the bold words; a scholar can still read every quotation comfortably.

**The Upright Rule.** No italics, and no synthetic bold on Greek: GFS Didot has one weight.

## Layout

Results sit at the left edge and the entry fills the rest, divided by a hairline. Below 768px they stack, with a "Back to results" bar that sticks. From 1100px the header's buttons gain labels. Wide screens keep the content within 90rem while the lines and the open word's plate run to the edge.

The entry adapts to its own panel. From 860px wide, the main senses are a list beside the text; below that they are a swipeable row that sticks to the top. Sub-senses indent one step per level (1rem, or 2.5rem from 600px). Spacing follows the 4px scale, and every control is at least 44px tall.

## Elevation & Depth

Flat. The page has no shadows. Only what opens in front of it is lifted, by a lighter ground, a visible border and a soft shadow.

### Shadow Vocabulary
- **Popover** (`0 10px 28px rgba(0, 0, 0, 0.45)`; light `rgba(40, 28, 20, 0.16)`): suggestions, History, Saved and credits.
- **Tooltip** (`0 4px 12px rgba(0, 0, 0, 0.3)`; light `rgba(40, 28, 20, 0.12)`): abbreviation notes.

## Shapes

Almost square: 2px on keys and small links, 3px on fields, buttons and popovers. The open word's plate and all dividers have no radius. Icons are line drawings with square ends. The header's double line (2px over 1px, with 3px between) is the signature form.

## Components

### Logo
A solid amphora with a Δ cut out of it. In the header it is clay beside the name; as an app icon it is black on a clay tile. The browser tab uses the same shape without the Δ, which would blur at 16 pixels.

### Buttons
Plain and firm. The primary button is solid clay with dark text, 3.125rem tall. Save is outlined with the control edge, and only its icon is clay. Header buttons have no box; clay and a 2px underline show that their panel is open. Pressing scales a button to 0.97, focus is a 2px clay outline, and reduced motion removes the scaling.

### Inputs
The search field is outlined, 3.125rem tall, and sets what is typed in Greek type. Focus thickens the outline to 3px of clay.

### Navigation
The list of main senses names each one by its first translation. The current sense has a 2px clay underline and follows the scroll.

### Results
Rows with a Greek headword over a muted meaning. Hover tints the row; the open word is a solid plate.

### Greek Keyboard
A raised drawer of outlined 44px keys, nine to a row. Accent marks and the Search key are clay.

## Do's and Don'ts

### Do:
- **Do** keep clay for the headword, the open word, numbers, links, actions and focus.
- **Do** set every Greek word in GFS Didot and mark it `lang="grc"`.
- **Do** change both themes together, and the system fallback in `theme.css` with them.
- **Do** use the control edge (#7d6e64 / #8f857e) for anything that can be typed in or pressed as a box.

### Don't:
- **Don't** add key borders, pottery pictures (other than the logo) or large orange areas.
- **Don't** put reading text in cards, or stripes down the side of a box.
- **Don't** make Greek examples muted: they are what the entry rests on.
- **Don't** use uppercase labels, italics or gold.
