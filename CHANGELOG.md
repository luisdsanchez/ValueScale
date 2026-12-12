# Changelog

## 1.3.8 (2026-12-12)

### New

- **Pan, zoom and flip for opened images.** New controls on the left side of the window:
  - Zoom from 100% to 1600% with the buttons, or scroll to zoom around the pointer.
  - Pan by dragging with the middle mouse button, or turn on the pan button to use left-drag.
  - Flip horizontally or vertically, and reset the view with one click.
- **Threshold check.** Splits the image into pure black and white at a level you choose with the slider at the bottom.

### Improved

- **Edge view now shows how hard or soft each edge is.** Hard edges are bright orange lines. Softer edges return to normal orange and widen into halftone dots that fade out.
  - Edges between different colors of the same value are now detected.
  - Edges in dark areas are now detected, and judged hard or soft like the rest of the image.
  - Lines are smoother, with less clutter from grain, cracks and brush texture.
- **Edge sensitivity now defaults to 35%** (was 55%). If you already have a saved value, it is kept; use the reset button next to Sensitivity to switch to 35%.
- **Screenshots of opened images match the view.** They contain the visible part of the image, including flips, at the image's own resolution.

## Earlier versions

See [GitHub Releases](https://github.com/luisdsanchez/ValueScale/releases).
