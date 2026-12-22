# Changelog

## 1.3.9 (2026-12-22)

### New

- **Grayscale check.** Shows the image in plain grayscale, without posterization, brightness or contrast.
- **Compare with the original.** Hold Space to see the original colors; let go to return to the active check.
- **Keyboard shortcuts.** 1–7 toggle the checks in column order, 0 turns the active check off, + and − change the gray values, Ctrl+O opens an image and Ctrl+C copies a screenshot.
- **Drop or paste images.** Drop an image file onto the window, or paste one with Ctrl+V.
- **Saturation warnings and threshold check in Settings**, with the saturation brightness limit and the threshold level.

### Improved

- **Hover controls fade after two seconds without mouse movement**, so they no longer cover the artwork.
- **A short label names the view** whenever the check changes.
- **The gray-value controls appear under Posterize only while it is on.** The column is grouped with a divider, and the threshold check has a clearer icon.
- **Settings follow the order of the hover controls.** Gray values, brightness and contrast are dimmed while Posterize is off.
- **Discarding an image returns to the captured window** instead of the source selection.
- **Select capture area** shows instructions, and the window you can select is no longer dimmed.
- **Choose a window to capture** goes straight to the window list.
- The screenshot confirmation is no longer shown in the error color, and messages clear themselves.

### Fixed

- Dropping a file onto a window no longer replaces the app with that file.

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
