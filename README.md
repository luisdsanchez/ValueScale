# ValueScale

A frameless, always-on-top projection window. It captures a selected application
window or opens an image and scales it to fit the projection window with optional value, color, and edge checks.
Window and filter controls appear when hovering over the projection.

## Windows downloads

Download either version from [GitHub Releases](https://github.com/luisdsanchez/ValueScale/releases):

- **Installer** (`ValueScale_<version>_Installer.exe`): run it to install ValueScale. Once version 1.3.7 or later is installed, updates download automatically; ValueScale closes, installs the update, and restarts. Settings are retained. Earlier versions must be updated manually to enable this feature.
- **Portable** (`ValueScale_<version>_Portable.exe`): run it without installing. To update, close ValueScale and replace the old portable executable with the new one.

Both versions have the same projection and filter features and use the same settings. Installing ValueScale does not remove an existing portable executable. The downloads require Windows 10 or later on x64; they do not support macOS, Linux, Windows ARM, Windows 7, 8, or 8.1. Node.js and npm are not required to run them.

To build both downloads on a Windows x64 build machine:

    npm install
    npm run dist

The files are written to `dist\`. To build only one, use `npm run dist:portable` or `npm run dist:installer`.

For development, run `npm start` after installing dependencies.

## Controls

- Left-drag: move the window
- Drag the window edges: resize while preserving the display's aspect ratio
- Hover over the projection to reveal the settings and window controls above a column of checks: posterize, with its gray-value controls shown below it while it is on, grayscale, and then the edge, value, saturation, warm/cool and threshold checks. Only one check can be active at a time, including posterize; toggling the active check off restores the original colors, and a short label names the view whenever it changes. The controls fade after two seconds without mouse movement and return when the mouse moves. Use the arrow below the column to collapse or expand it; the column starts open each time the app launches. Scroll the column if the projection is too short to show all controls. The count excludes black and white; hover over a control to see its name and shortcut.
- Keyboard: hold Space to compare with the original colors; press 1–7 to toggle the checks in column order and 0 to turn the active check off; + and − change the gray values while posterize is on.
- When no capture window is selected, use the centered **Choose a window to capture** button to open the window picker. Selecting a window starts capture immediately. Open the controls panel with the settings icon; it is centered over the projection when screen space permits. Drag the handle at the top to move it. Settings are grouped by function; the scroll hint indicates when more settings are below. **Window options** contains the window picker and capture area controls; the panel closes when you click away or press Esc.
- Alternatively, select **Open image** beside the capture button, press Ctrl+O, drop an image file onto the projection, or paste an image with Ctrl+V. The image button in the hover controls opens or replaces an image while a source is already displayed. The image stays open with the same filters and screenshot controls as a captured window; use the X on the left to discard it and return to the captured window, or to source selection if no window is chosen. Image selection lasts for the current session, and capture-area settings apply only to windows.
- With an image open, hover to reveal the view controls on the left: zoom in and out, pan, flip horizontally or vertically, and reset. Scroll up or down to zoom around the pointer (up to 16x), and middle-drag to pan a zoomed image. Turn on the pan control to pan with left-drag instead of moving the window. Copied screenshots contain the visible part of the image, with its flips. Opening another image resets the view.
- In the controls panel, choose an application window and select **Select capture area**. On Windows, the projection hides, the selected application window is brought forward, and the actual desktop dims; drag directly over that window to choose an area. On other platforms, the selector uses a live preview of that window. Press Esc to cancel or Reset capture area to restore it. The projection window adjusts to the capture area's aspect ratio to avoid black bars; a maximized window restores to a fitted size. Window capture excludes other floating windows.
- With no checks enabled, the projection shows the original colors. Toggle Posterize to show a posterized grayscale view; brightness and contrast only affect the posterized image. The quick gray-value controls are disabled while Posterize is off, and their value is retained.
- Toggle **Grayscale** to show the original luminance in plain grayscale, without posterization, brightness or contrast.
- Enable **Show edge view** to see how hard or soft each edge is. Hard, abrupt transitions are bright orange lines; as a transition gets softer, the line returns to the normal orange and gradually widens into halftone dots that shrink and fade. The line or halftone depends on the width of the transition, not on how strong the value or color difference is, and edges between different colors of the same value are included. Sensitivity (35% by default) sets how faint an edge can be before it is ignored as noise. Dark areas are judged relative to their own brightness, so subtle edges in shadow still show, with the same distinction between hard and soft. Fine texture such as grain, cracks and short brush marks is smoothed out. Edge detection uses the captured image independently of posterization, brightness and contrast.
- Enable **Show value warnings** to mark dark areas in blue and light areas in orange, with a faint color wash and stronger stripes. The adjustable thresholds default to 2% and 97%; the 1% dark minimum includes pure black, and the 99% light maximum starts at `#FDFDFD` for neutral grays. At 98%, the light warning starts at `#FAFAFA`. They use the original captured values, independent of posterization, brightness, and contrast. Warnings appear only in the projection and do not alter the drawing.
- Use **saturation warnings** to show the saturation gradient, based on the captured color independently of the grayscale projection. The scale uses the difference between the highest and lowest RGB channels, reducing noise in dark colors and treating black, white, and grays as unsaturated. By default the gradient fades in above 10% HSV brightness (the highest RGB channel).
- Enable **Show warm/cool map** to replace the grayscale view with a temperature map from the original captured colors. Red minus blue determines the position on the cool-blue to warm-orange scale; neutral grays, green and magenta sit at the neutral midpoint, and less intense colors appear closer to neutral.
- Enable **threshold check** and drag the grayscale bar at the bottom to isolate dark or light areas. Original luminance below the selected level is black; luminance at or above it is white. The 0–255 level defaults to 128 and is retained between launches. The check is independent of posterize, brightness and contrast, and is included in copied screenshots.
- The captured projection does not include the mouse pointer.
- Use the camera button in the hover controls, or press Ctrl+C, to copy the current filtered projection to your clipboard. A confirmation message appears when the screenshot is copied successfully.
- Capture and screenshots retain the source resolution. The preview reuses its texture and redraws only when needed; creating a screenshot still temporarily requires full-resolution image buffers.

Defaults: 4 gray values (6 total shades including black and white), with brightness
and contrast adjustments both at 0. These neutral adjustments preserve the existing
10% brightness and 1.43x contrast image settings. Settings persist between launches.

## Notes

- Display capture is not available; capture sources are limited to application windows.
- ValueScale's own windows are excluded from the selectable capture sources.
- macOS: grant Screen Recording permission to Electron on first launch, then restart.
- Moving the projection to another monitor does not change the selected capture window.
