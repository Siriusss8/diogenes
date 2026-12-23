# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Students and scholars of Ancient Greek, equally.

- **Students** look up many words while translating, often from an inflected form, and need the headword, its parsing and a short meaning quickly.
- **Scholars and advanced readers** read long LSJ entries closely, following senses, citations, abbreviations and cross-references.

## Product Purpose

An Ancient Greek dictionary that runs entirely in the browser. It builds the full Liddell-Scott-Jones lexicon, short definitions and word forms into a local database once, and then answers every lookup offline. Success is finding the right entry fast and being able to read it comfortably, with or without a connection.

## Positioning

The whole LSJ lives on the reader's own device. Any form, typed in Greek or in Latin letters, leads to its headword without a server or an account.

## Operating Context

Used in Chrome or Edge on desktop and phone, and installable to the home screen. The README names a plane and a library basement as places it should work. The first visit downloads about 100 MB and takes 2 to 5 minutes; that happens once.

## Capabilities and Constraints

- Search with suggestions, accent-insensitive matching, Latin-to-Greek transliteration, and "Did you mean" alternatives.
- Inflected forms lead to their headword with parsing (Morpheus).
- Entries with short definition, numbered senses, citations, expandable abbreviations and "See also" links.
- On-screen Greek keyboard with accent and breathing keys.
- Search history, saved words with undo, light and dark themes, data credits.
- One-time setup screen with progress and plain error messages.
- An offer to rebuild a dictionary that an earlier version built. It stays usable meanwhile, and history and saved words are kept.
- Vanilla TypeScript Web Components with Shadow DOM; no UI framework. Fonts are bundled, because the app must work offline and request nothing from other servers.
- Fonts must cover polytonic Greek.
- LSJ is CC-BY-SA 3.0 and needs visible attribution.

## Brand Commitments

- The name Diogenes stays, and dark is the default theme.
- The logo is an amphora with a Δ cut out of it, chosen in December 2026: Diogenes is said to have lived in a large clay jar.
- The look is the restrained vase chosen in December 2026: warm black or white, with fired clay orange as the only accent. DESIGN.md records it.

## Evidence on Hand

- Real LSJ, short definition and Morpheus data, downloaded during setup.
- No testimonials, usage figures or customers. Do not invent any.

## Product Principles

1. The lookup comes first: nothing may slow it down or stand in front of it.
2. Serve the quick glance and the close reading in the same screen.
3. Work the same offline as online.
4. Say plainly what happened when something is missing or fails.

## Accessibility & Inclusion

Text contrast of at least 4.5:1, full keyboard use, visible focus, reduced-motion support and 44px-tall touch targets are already in place and tested. Keep them.
