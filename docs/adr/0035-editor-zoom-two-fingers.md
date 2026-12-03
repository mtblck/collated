---
public: false
---

# 0035: In the editors, one finger edits and two fingers zoom

- **Status:** Accepted
- **Date:** 2026-12-03
- **PR:** [#169](https://github.com/mtblck/collated/pull/169)

## Context

On a 375 px phone the Crop and Black out editors show the page about 260 px
wide, too small to put a corner on the paper's corner by finger (#121). The
page viewer already pinches, pans and double-taps (`core/zoom.ts`). In the
editors, though, one finger already does the work: it drags handles, places a
picked handle with a tap, and in Black out it draws a box. A one-finger pan or
a double-tap would fight those gestures.

## Decision

`hooks/useStageZoom.ts` zooms an editor's image up to 4×, the limit of the
720 px thumbnail. Two fingers pinch and move it, Ctrl+wheel zooms (a trackpad
pinch), and a plain wheel moves it once zoomed. Zoom out, Zoom in and Fit
buttons do the same for one finger or a mouse. One finger keeps every editing
gesture. The stage is transformed, and the editors read positions from its
bounding box, so a drag lands under the finger at any zoom. Handles
counter-scale to stay 44 px.

## Consequences

- No double-tap to zoom in the editors: a tap there places a picked handle.
- Moving around while zoomed takes two fingers, a wheel, or Fit and a new zoom.
- Verify step 53 covers pinch, the two-finger move, a drag and a drawn box at
  200%.
