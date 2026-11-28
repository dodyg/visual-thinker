# Gate 1 verification (P1-15)

Date: 2026-11-28. Result: **passed in the browser preview and in the host test harness; the manual WebView2 desktop
run is still to do** (see "Not covered").

## What was run

| Check | How | Result |
| --- | --- | --- |
| All 13 shapes created with varied styles (all hues used, 4 stroke widths, solid/dashed/dotted, 4 corner radii, shadow, opacity, 4 text sizes, Inter and Caveat) | `e2e/gate1.spec.ts` (Playwright, browser preview) | pass |
| Group two shapes with Ctrl+G | same | pass |
| Save from File > Save, replace the board with an empty one ("close"), reopen from File > Recent | same | pass |
| `board.json` byte-equal after save, reopen, save again (viewport excluded) | same, in the page | pass after fix 1 |
| `board.json` byte-equal after the **host** saves and reopens it twice (real `BoardFileStore`, zip) | `Gate1Tests.BoardJson_SavedAndReopenedByTheHost_IsByteEqual` | pass |
| Export whole board and a 3-shape selection, at 1x and 4x, transparent and canvas background | spec drives the Export dialog 8 times; the SVGs it sends go to `frontend/test-results/gate1` | pass |
| Each of the 8 SVGs rendered by the real host renderer: PNG size equals the size the dialog announced, transparent corner has alpha 0, canvas corner is `#FAFAF7`, `tEXt` tag added | `Gate1Tests.Exports_AllEightCombinations_RenderAtTheAnnouncedSize` | pass after fix 2 |

Re-run:

```powershell
npm --prefix src/VisualThinker.Desktop/frontend run e2e -- e2e/gate1.spec.ts
$env:VT_GATE_DIR = "$PWD\src\VisualThinker.Desktop\frontend\test-results\gate1"
$env:VT_GATE_OUT = "$PWD\docs\gates\img"
dotnet test --project tests/VisualThinker.Core.Tests
```

Without `VT_GATE_DIR` the Gate tests do nothing, so a normal `dotnet test` is unaffected.

## Defects found and fixed

1. **Saving was not byte-stable.** Open then save reordered the keys inside each item (the validator rebuilds objects in
   its own order), so `board.json` changed without any edit. `serialize` now writes canonical JSON (object keys sorted,
   arrays in order); unit test added.
2. **Export drew the wrong shape.** Svg.Skia reuses a filter's rendered output for other elements of the same size that
   reference the same filter id: with the shared `vt-shadow-soft` filter the hexagon was drawn as a copy of an earlier
   150x90 rectangle. Export now defines one shadow filter per shadowed item (`vt-shadow-<itemId>`); the canvas keeps the
   shared one. Unit test added. (Found only because the gate used 13 different shapes of equal size.)

## Screenshots (`docs/gates/img/`)

- `gate1-canvas.png`: the board on the canvas (13 shapes, two grouped).
- `gate1-reopened.png`: the same board after reopening from Recent.
- `gate1-export-dialog.png`: the Export dialog.
- `board-1x-canvas.png`, `board-1x-transparent.png`, `board-4x-canvas.png`, `board-4x-transparent.png`,
  `selection-*.png`: host-rendered PNGs of the eight exports.

## Known cosmetic issues (not fixed, logged in the plan)

- Text in narrow shapes breaks inside words ("circl / e", "s / m" in the small circle, "parallelogram" over three
  lines). Same cause as the punctuation wrapping noted in P1-07: the label wraps at the text box width with no
  word-break guard. Revisit with typography in P4.

## Not covered

- The manual run in the real WebView2 window: native Open/Save/Export dialogs, the clipboard, window title, and
  relaunching the app to open from Recent. The browser preview uses an in-memory host, and the host services are
  covered by tests with fakes. Do this before Phase 2 starts.
