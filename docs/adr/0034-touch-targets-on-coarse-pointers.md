---
public: false
---

# 0034: Every control is a 44 px target on a touch screen

- **Status:** Accepted
- **Date:** 2026-12-03
- **PR:** [#167](https://github.com/mtblck/collated/pull/167)

## Context

App-store builds will be judged on phones first (#121). The #121 audit found
most controls between 28 and 36 px tall on a phone: the page cards' rotate and
remove buttons, the sheet's tools, menus, segmented choices, the export rows
and the editors' buttons. Making them 44 px everywhere would make the desktop
layout loose, and a per-screen fix would drift as new screens arrive.

## Decision

The button sizes in `controls.tsx` (`sm`, `md`, `icon`, `icon-sm`) and
`Segmented` grow to 44 px under `pointer: coarse`, as `.field` already did
(#94). The few controls drawn outside them (menu items, export rows, the
landing links, the reorder handle, sliders) take `pointer-coarse:min-h-11` or
the same rule in `index.css`. Verify step 52 measures every visible control on
the main screens at 375 and 390 px, by touch.

## Consequences

- A mouse or trackpad keeps the compact sizes. A laptop with a touch screen
  and a fine pointer does too.
- A new control built from `Button`, `IconButton` or `Segmented` is right on
  touch screens without extra work. One drawn by hand needs its own coarse size,
  and step 52 fails until it has one.
- Taller controls take room from the page in the editors. The signature
  pad's Undo and Clear moved beside the ink so the pad keeps its height.
