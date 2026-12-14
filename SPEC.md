# Offline Diagramming Tool — Product Specification

Nov 28, 2026 · @Dody Gunawinata

## 1. Overview

The app is an offline desktop diagramming tool for drawing basic shapes, flowcharts, mind maps and sticky notes, with a curated color palette and one-click PNG export. It needs no account, no network and no server: every board is a local file the user owns.

**Goals**

- Make clean, good-looking diagrams fast, with sensible defaults so users rarely adjust styling by hand.
- Cover four board styles on one infinite canvas: basic shapes, flowcharts, mind maps and sticky notes.
- Export any board, or a selection, to a high-quality PNG.
- Work fully offline on Windows first, with macOS and Linux as follow-ups.

**Non-goals for version 1**

- Real-time collaboration, accounts or cloud sync.
- Freehand pen drawing, rich-text documents and wireframe kits.
- PDF or other export formats (PNG was the only format in version 1; SVG, HTML and presentation PDF export have since been added).

**Target users**: developers, analysts, consultants and students who sketch processes, architectures and ideas, often on work machines where cloud tools are restricted.

The product name is still open; candidates include Asterism and Rasm.

## 2. Platform and architecture

The app is a NeoAstra desktop application: a React frontend with React Flow runs in the operating system's webview, and a C# host handles everything that touches the machine.

&#91;embedded content: architecture · frontend, RPC bridge, .NET host, local disk\]

The frontend never touches the file system; every file, dialog and export goes through the typed RPC bridge, which keeps the host swappable if NeoAstra changes.

**Technology choices**

| Layer | Choice | Why |
| --- | --- | --- |
| Desktop shell | NeoAstra (BSD-2-Clause) | .NET host, platform webview, typed RPC, NativeAOT-ready |
| UI framework | React + TypeScript | Large ecosystem; React Flow is built for it |
| Diagram engine | React Flow (MIT) | Nodes, edges, selection, zoom and pan out of the box |
| State | Zustand | Simple store; the same library React Flow uses internally |
| Layout | ELK (elkjs) and d3-hierarchy | Layered flowchart layout and tidy mind map trees |
| PNG rendering | SkiaSharp + Svg.Skia | Identical output on every machine |

**RPC contract (version 1)**: `openBoard`, `saveBoard`, `saveBoardAs`, `autosave`, `listRecent`, `exportPng`, `copyPngToClipboard`, `getSettings` and `setSettings`.

NeoAstra is still early, so the version is pinned and the RPC layer stays thin to limit the cost of any API change.

## 3. Canvas and core interactions

All board styles share one infinite canvas and one set of interactions, so a user can mix a flowchart, a mind map and sticky notes on the same board.

**Canvas**

- Infinite canvas with a subtle dot grid (toggleable); zoom range 10% to 400%.
- Pan with space + drag, middle-mouse drag or two-finger trackpad scroll; zoom with Ctrl + scroll or pinch.
- "Zoom to fit" (Shift + 1) and "Zoom to selection" (Shift + 2).
- Minimap in the bottom-right corner, hidden by default.

**Selection and editing**

- Click to select; Shift + click to add; drag on empty canvas for marquee selection.
- Selected items show resize handles and a floating toolbar for color, shape, text and arrange actions.
- Double-click or start typing to edit text in the selected item.
- Group (Ctrl + G), ungroup (Ctrl + Shift + G), bring forward / send backward, lock position.
- Arrow keys nudge by 1 px; Shift + arrow nudges by 10 px.

**Snapping and alignment**

- Snap to grid (8 px) and to other items' edges and centers, with pink alignment guides while dragging.
- Show distances to nearby items while dragging and snap to equal gaps when three or more items line up.
- Align and distribute commands in the toolbar for multi-selection.
- Hold Alt to drag without snapping.

**History and clipboard**

- Undo / redo (Ctrl + Z / Ctrl + Shift + Z) for every change, at least 200 steps per board.
- Copy, cut, paste and duplicate (Ctrl + D); pasted items land offset by 16 px or at the cursor.
- Paste plain text to create a sticky note; paste an image to place it on the canvas.

**Core shortcuts**

| Key | Action |
| --- | --- |
| V | Select tool |
| R / O / D | Rectangle / ellipse / diamond |
| L | Connector (line or arrow) |
| N | Sticky note |
| M | New mind map at cursor |
| T | Text |
| Delete | Remove selection |
| Ctrl + Shift + E | Export to PNG |

## 4. Basic shapes and connectors

Version 1 ships ten basic shapes and one connector tool; every shape holds centered, wrapping text.

**Shape set**: rectangle, rounded rectangle, ellipse, circle, diamond, triangle, hexagon, parallelogram, cylinder and a plain text box.

**Shape properties**

| Property | Options | Default |
| --- | --- | --- |
| Fill | Palette color, tint, or none | Palette tint (soft) |
| Stroke color | Palette color or none | Matching palette strong shade |
| Stroke width | 1, 2, 3, 4 px | 2 px |
| Stroke style | Solid, dashed, dotted | Solid |
| Corner radius | 0, 4, 8, 16 px (rectangles) | 8 px |
| Shadow | None, soft | None |
| Opacity | 10–100% | 100% |
| Text | Font size S / M / L / XL, bold, italic, alignment | M, centered |

- Resizing keeps text inside the shape; Shift locks the aspect ratio.
- A shape can auto-grow in height to fit its text (on by default).
- "Copy style" and "paste style" (Ctrl + Alt + C / V) apply one item's look to others.

**Connectors**

- Each shape exposes four connection points (top, right, bottom, left) that appear on hover.
- Connectors stay attached when shapes move or resize, and pick the nearest side automatically unless pinned.
- Routing styles: straight, curved (bezier) and elbow (orthogonal, default in flowcharts).
- Ends: none, arrow, filled triangle, circle or diamond, chosen separately for each end.
- A connector can carry a text label placed at its midpoint and draggable along the line.
- Drag a single shape onto a connector to preview insertion. Drop to split the connector, or hold Alt to move freely. In tight rows or columns, aligned downstream shapes move to make room.
- Right-click a shape and choose Replace shape to change its kind while retaining its connections and styling. Text uses no fill or stroke.
- Dropping a connector end on empty canvas offers a small shape picker to create and attach a new shape.

## 5. Flowcharts

Flowcharts are built from standard flowchart shapes joined by elbow connectors, with quick-add arrows so a user can extend a chart without leaving the keyboard or dragging lines by hand.

**Flowchart shapes**

| Shape | Meaning |
| --- | --- |
| Rounded pill | Start / end |
| Rectangle | Process step |
| Diamond | Decision |
| Parallelogram | Input / output |
| Cylinder | Data store |
| Document (wavy base) | Document or report |
| Small circle | Connector / off-page reference |

**Quick-add**

- Hovering an unlocked, ungrouped shape in Select mode shows four directional arrows, one per side.
- Clicking an arrow creates a connected copy ready for typing. It repeats the gap from the previous aligned, connected shape or starts at 64 px.
- Keyboard: Ctrl + arrow key does the same from the selected shape.
- Tab moves selection to the next connected shape; Shift + Tab moves back.
- New shapes avoid overlapping existing ones by shifting along the same axis.

**Decisions**: connectors leaving a diamond get "Yes" / "No" label placeholders that the user can rename or clear.

**Auto-layout**

- "Tidy up" (Ctrl + Shift + L) re-arranges the selected flowchart top-to-bottom or left-to-right using a layered layout (ELK).
- Tidy up is always undoable as one step and never changes connections or text.
- Swimlanes are out of scope for version 1.

## 6. Mind maps

A mind map is a tree of topics that lays itself out automatically: the user only types, and the app positions every node.

**Model**

- Each mind map has one root topic; every other topic has exactly one parent.
- Topics store text, an optional color override and a collapsed flag; positions are computed, never stored by hand.
- A mind map is one movable, selectable group on the canvas, so it can sit beside flowcharts and notes.

**Keyboard flow**

| Key | Action |
| --- | --- |
| Tab | Add child topic and start editing it |
| Enter | Add sibling topic below |
| Shift + Enter | Add sibling topic above |
| Arrow keys | Move selection to parent, child or sibling |
| F2 or typing | Edit selected topic |
| Ctrl + . | Collapse / expand the selected branch |
| Delete | Remove topic and its branch (undoable) |

**Layouts**

- Balanced (branches split left and right of the root), the default.
- Right only, and top-down tree.
- Layout re-runs after every change with a 150 ms animated transition.
- Users can drag a topic onto another topic to re-parent it; free positioning is not supported.

**Look**

- Root topic: larger, bold, filled pill.
- Each first-level branch takes the next palette color in order; its descendants inherit that color for their connector and underline.
- Topics below the first level are underlined text with no box, which keeps large maps light.
- Connectors are smooth curves that taper from the parent to the child.
- Collapsed branches show a small badge with the number of hidden topics.

## 7. Sticky notes

Sticky notes are quick, square, colored notes for brainstorming and annotation; they behave like shapes but are optimized for fast capture.

- Press N, or double-click empty canvas with the note tool, to place a note and start typing immediately.
- Sizes: small (120 px), medium (200 px, default) and large (280 px); notes can also be resized freely.
- Text shrinks automatically (down to a minimum size) so it always fits the note; it never overflows.
- Eight note colors from the sticky-note palette in section 8; the last color used becomes the default for the next note.
- A soft drop shadow and a slight paper texture make notes read as notes, not boxes.
- Ctrl + Enter while editing creates a new note to the right of the current one, aligned and spaced 24 px apart.
- Pasting multiple lines of plain text creates one note per line, arranged in a grid.
- Notes can be connected with connectors like any shape, and can be placed into a mind map or flowchart as annotations.

## 8. Color system

The app ships a curated palette of 10 hues, each in three matched shades, so any combination a user picks looks deliberate. Users choose a hue; the app applies the right shade to fill, stroke and text automatically.

**How the three shades are used**

- **Soft**: shape fills and backgrounds.
- **Base**: connectors, mind map branches, accents and highlights.
- **Strong**: shape outlines and text on Soft fills; every Strong-on-Soft pair must reach a contrast ratio of at least 4.5:1.

**Main palette**

| Hue | Soft (fill) | Base (accent) | Strong (stroke, text) |
| --- | --- | --- | --- |
| Slate | #F1F5F9 | #94A3B8 | #334155 |
| Coral | #FDE8E6 | #F07167 | #B4232F |
| Tangerine | #FFEEDD | #F79A4D | #B85A12 |
| Sunflower | #FEF6D8 | #F2C94C | #8A6A0C |
| Sage | #E6F4EA | #6FCF97 | #237A4B |
| Teal | #DFF5F3 | #3CBFB4 | #146C66 |
| Sky | #E3F0FD | #5AA6F0 | #1D5FA8 |
| Indigo | #E9E8FD | #7B78F0 | #3C37A8 |
| Lavender | #F2E8FC | #B07CE8 | #6B2FA8 |
| Rose | #FDE7F1 | #EC79AE | #A12866 |

**Sticky-note palette**: Butter #FFF1A8, Peach #FFD3B0, Blush #FFCCD8, Lilac #E5D4FF, Sky #CFE6FF, Mint #C9F2DC, Pistachio #E0EBC4 and Paper #F2F0EB. Note text is always #2B2B2B.

**Neutrals**: canvas #FAFAF7 (light) and #1C1D22 (dark), grid dots #D9D9D4 / #34363D, default text #1F2328 / #E8E8EA.

**Picker behavior**

- The color picker shows the 10 hues as one row of swatches; hovering a swatch previews it on the selection.
- A second row holds the eight most recently used custom colors.
- "Custom…" opens a hex and HSL picker; custom colors get Soft and Strong shades generated automatically.
- "No fill" and "No stroke" are always one click away.
- New shapes default to Sky; mind map branches take hues in table order, skipping Slate.

**Dark theme**: fills use the Base color at 22% opacity over the dark canvas, strokes and connectors use Base, and text uses #E8E8EA. Users can switch theme per app; each board remembers the theme it was exported in.

All hex values are starting points for design review; the final set must pass the 4.5:1 check in both themes before release.

## 9. Text and typography

The app bundles its own fonts so text looks the same on every machine and in every export.

- **UI and default diagram font**: Inter (SIL Open Font License), bundled at weights 400, 500 and 700.
- **Hand-drawn option**: one bundled handwriting-style font for a sketchy look, selectable per item.
- **Arabic support**: IBM Plex Sans Arabic (OFL) bundled as the Arabic fallback; text direction follows the first strong character, so Arabic labels render right-to-left.
- **Sizes**: S 12 px, M 14 px (default), L 18 px, XL 24 px; mind map root uses 20 px bold.
- **Formatting**: bold, italic, strikethrough and inline links within a label; no other rich text in version 1.
- **Wrapping**: text wraps within the shape's width minus 12 px padding; long words break rather than overflow.
- No system or web fonts are loaded at runtime, so no network access is ever needed for text.

## 10. Files and storage

Each board is one local file the user can save anywhere, copy, email or put under version control; nothing is stored outside files the user controls, apart from settings and recovery data.

**Board file**

- Extension `.board` (final name follows the product name); a ZIP container holding `board.json` and an `assets/` folder for pasted images.
- `board.json` carries a `schemaVersion` field from day one; the app migrates older files on open and never writes an older version.
- Content: canvas settings, items (shapes, connectors, notes, mind map topics) with stable IDs, styles stored as palette references (for example `sky.soft`) rather than raw hex where possible.

**Saving and recovery**

- Autosave to the open file 2 seconds after the last change; a title-bar dot shows unsaved state until then.
- New, unsaved boards autosave to a recovery folder in the user's local app-data directory.
- After a crash, the next start offers to restore any recovered boards.
- Writes go to a temporary file first and then replace the original, so a crash during save never corrupts a board.

**Desktop integration**

- Native open / save dialogs; double-clicking a `.board` file opens it in the app.
- Recent files list (last 10) on the start screen and in the File menu.
- One board per window; opening a board that is already open focuses its window.
- Settings (theme, last colors, recent files) stored in a small JSON file in the app-data directory.

## 11. PNG export

Any board or selection exports to a crisp PNG in two clicks, rendered by the .NET host so the output is identical on every machine regardless of the webview.

**Export dialog** (Ctrl + Shift + E)

| Option | Choices | Default |
| --- | --- | --- |
| Scope | Whole board, current selection, visible area | Selection if any, else whole board |
| Scale | 1×, 2×, 3×, 4× | 2× |
| Background | Canvas color, white, transparent | Canvas color |
| Theme | Light, dark | Current theme |
| Padding | 0, 16, 32, 64 px | 32 px |
| Grid | Include dot grid or not | Off |

- A live preview shows the result and its final pixel size before saving.
- "Copy as PNG" (Ctrl + Shift + C) puts the image on the clipboard for pasting into chat, email or slides.
- The last-used options are remembered per board.

**Rendering pipeline**

1. The frontend serializes the export scope to SVG from the board model, not from screen pixels, with fonts embedded as subsetted data.
2. The SVG is sent to the .NET host over the typed RPC bridge.
3. The host rasterizes it with SkiaSharp (via Svg.Skia) at the chosen scale and writes the PNG through a native save dialog.
4. If host rendering fails, the app falls back to in-webview canvas rendering and logs a warning.

**Quality requirements**

- Text and lines are anti-aliased and sharp at every scale; no blurring from screen-zoom level.
- Colors match the on-screen sRGB values exactly (within 1 unit per channel).
- Output size is capped at 16,384 px on either side; above that, the dialog suggests a lower scale.
- Exporting a 500-item board at 2× completes in under 3 seconds on a mid-range laptop.
- The PNG embeds no hidden metadata other than the app name and version.

The SVG produced in step 1 also backs the Save SVG and Copy SVG buttons in the export dialog.

## 12. Non-functional requirements

| Area | Requirement |
| --- | --- |
| Offline | Zero network requests at runtime: no telemetry, update checks, fonts or CDN assets unless the user opts in to update checks. The one exception is File > Share online, which talks to the sharing service only when the user presses a button in its dialog (see docs/SHARING.md) |
| Startup | Cold start to an empty board in under 2 seconds on a mid-range laptop |
| Canvas performance | 60 fps pan and zoom with 1,000 items; usable (30 fps or better) with 3,000 items |
| Input latency | Typing and dragging respond within 16 ms |
| Memory | Under 400 MB with a 1,000-item board open |
| Reliability | No data loss on crash or power cut beyond the last 2 seconds of edits |
| Accessibility | Full keyboard operation for creating and editing items; visible focus; UI text contrast at least 4.5:1; respects OS reduced-motion setting |
| Localization | UI in English and Arabic, with right-to-left layout for Arabic |
| Platforms | Windows 10 (2004+) and Windows 11 at launch, packaged as MSIX; macOS and Linux builds follow once NeoAstra support is stable |
| Security | No code execution from board files; pasted images re-encoded on import; files opened read-only until first edit |
| Licensing | All bundled libraries and fonts under permissive licenses (MIT, BSD, Apache 2.0, OFL) |

## 13. Milestones and acceptance criteria

Version 1 is planned at about 12 weeks for one experienced React developer with part-time .NET support; a working board that saves, reopens and exports to PNG is the first gate.

&#91;embedded content: version 1 roadmap · 5 phases, 2 gates\]

PNG export lands in the first phase so every later feature is checked in exported output from day one.

**Acceptance criteria for version 1**

| Requirement | Accepted when |
| --- | --- |
| Basic shapes | All ten shapes can be created, styled, resized, connected and labeled, and survive save and reopen unchanged |
| Flowcharts | A 20-step flowchart with two decisions can be built from the keyboard alone using quick-add, then tidied in one step |
| Mind maps | A 50-topic map can be typed with Tab and Enter only; layout stays balanced and collapses work |
| Sticky notes | 30 notes can be added with N and Ctrl + Enter; text always fits; colors persist |
| Colors | All 10 hues and 8 note colors are available in one click; every Strong-on-Soft pair passes 4.5:1 in both themes |
| PNG export | Whole board and selection export at 1× to 4× with transparent or solid background; output matches the screen |
| Offline | A full test pass with the network adapter disabled shows no errors and no network calls |
| Reliability | Killing the process mid-edit loses at most 2 seconds of work; the board reopens from recovery |

**Out of scope for version 1**: collaboration and sync, freehand drawing, wireframe kits, rich-text documents, swimlanes, PDF export, and macOS / Linux builds.

**Open questions**

- Final product name and file extension.
- Whether the hand-drawn font and sketchy style ship in version 1 or later.
- Whether opt-in update checks are acceptable, or updates come only through new installers.
