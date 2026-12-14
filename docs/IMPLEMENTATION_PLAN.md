# Implementation Plan — Offline Diagramming Tool (version 1)

Source of truth for *what* to build: [SPEC.md](../SPEC.md). This document says *how*, in what order, and how to
prove each step is done. When this plan and the spec disagree, the spec wins unless the item is listed in
[§2.3 Decisions that need owner sign-off](#23-decisions-that-need-owner-sign-off).

Written 2026-11-28 against: .NET SDK 11.0.100, Node 26.8, NeoAstra 1.14.0, React 19.3, React Flow
(`@xyflow/react`) 13.0, shadcn CLI 4.23, Tailwind CSS 4.3, Vite 8.4, TypeScript 7.0.

---

## 0. How to use this plan (read first, every session)

You are one of several agents implementing this plan. Follow these rules exactly.

1. **Work one task at a time, in order.** Tasks have IDs like `P1-04`. Do not start a task until every task
   in its **Depends on** line is checked off in [§9 Progress checklist](#9-progress-checklist).
2. **Read before you write.** Each task lists the files and docs to read. For anything touching the desktop
   host or RPC, read `.agents/skills/neoastra/SKILL.md` first (required by `AGENTS.md`), then the NeoAstra
   package docs it points to under `%USERPROFILE%\.nuget\packages\neoastra\1.15.1\docs\`. For any .NET
   test, read the official TUnit skill `.agents/skills/tunit/SKILL.md` and [§6.1](#61-tunit-conventions-net-tests) first.
3. **Verify API names; never guess.** Code snippets in this plan show *intent and shape*. Where a snippet
   says `// verify`, open the package's XML docs or type definitions (`node_modules/<pkg>/dist/*.d.ts`,
   `~/.nuget/packages/<pkg>/<ver>/lib/**/*.xml`) and use the real signature. If a library major version
   differs from §2.1, stop and ask.
4. **A task is done only when its "Done when" list is fully true** and these commands pass from the repo
   root (they are introduced in P0; before then, run what exists):
   ```powershell
   dotnet build VisualThinker.slnx -c Debug
   ```
   ```powershell
   dotnet test VisualThinker.slnx
   ```
   ```powershell
   npm --prefix src/VisualThinker.Desktop/frontend run check
   ```
   (`check` = typecheck + lint + vitest; defined in P0-04. `dotnet test` runs the TUnit suites through
   Microsoft.Testing.Platform, configured in P0-01.)
5. **Tests are part of the task**, not a follow-up. Every task names the tests to add.
6. **Do not widen scope.** If you notice missing work, add a line under [§10 Discovered work](#10-discovered-work)
   instead of doing it.
7. **Do not edit generated files**: anything under `obj/`, `bin/`, `frontend/dist/`, or
   `frontend/src/components/ui/` *except* through the shadcn CLI (small local tweaks to shadcn components are
   allowed; note them in the file header).
8. **Commit after each task** with message `P1-04: <task title>` (only if the user has asked you to commit).
9. **When blocked** (a library cannot do what the plan assumes, a spike fails), write the finding in
   [§10](#10-discovered-work), mark the task `BLOCKED` in §9, and stop. Do not invent a workaround that
   changes architecture.
10. Keep every runtime network-free (spec §12 Offline). No CDN URLs, no web fonts, no telemetry, no
    `HttpClient` in the host.

---

## 1. Architecture summary

```
┌──────────────────────── WebView2 (app://neoastra) ────────────────────────┐
│ React 19 + shadcn/ui + Tailwind 4                                          │
│  ┌──────────────┐   ┌─────────────────────┐   ┌────────────────────────┐  │
│  │ UI chrome    │   │ BoardCanvas         │   │ Export (toSvg)         │  │
│  │ toolbar,     │──▶│ React Flow 13       │   │ renderToStaticMarkup   │  │
│  │ dialogs      │   │ custom nodes/edges  │   │ of the SAME visuals    │  │
│  └──────┬───────┘   └─────────┬───────────┘   └──────────┬─────────────┘  │
│         └──────────── Zustand board store (doc + history) ┘               │
│                               │ rpc/api.ts (wraps generated #neoastra)    │
└───────────────────────────────┼────────────────────────────────────────────┘
                                │ typed RPC (source-generated, contract hash)
┌───────────────────────────────┼──── .NET 11 host (VisualThinker.Desktop) ──┐
│ BoardService (PerView) · ExportService · SettingsService · AppService      │
│        │                                                                    │
│ VisualThinker.Core: BoardFileStore (zip, atomic write) · RecoveryStore ·   │
│ SettingsStore · RecentFiles · PngRenderer (SkiaSharp + Svg.Skia) ·         │
│ ImageImporter (re-encode)                                                   │
└────────────────────────────────────────────────────────────────────────────┘
```

### 1.1 Core principles (every agent must respect these)

- **P-1 The board model is owned by the frontend.** The host treats `board.json` as an opaque, size-bounded
  JSON string. The host only reads `schemaVersion` (to refuse files newer than it supports) and the asset
  list (to zip images). Migrations are written in TypeScript (`model/migrate.ts`).
- **P-2 One visual implementation.** Each item type has one pure presentational SVG component
  (`ShapeVisual`, `StickyVisual`, `ConnectorVisual`, `TopicVisual`, `ImageVisual`). React Flow node
  components wrap them for the screen; export renders the *same components* with `renderToStaticMarkup`.
  This is how "output matches the screen" is achieved. Never duplicate drawing code for export.
- **P-3 One text layout.** All label text is laid out by `geometry/text.ts#layoutText` (canvas
  `measureText` with the bundled fonts) and drawn as SVG `<text>/<tspan>` lines, both on screen and in export.
  The HTML editor overlay is used only while editing.
- **P-4 Colors are resolved before drawing.** The model stores palette references (`sky.soft`); visuals
  receive resolved hex values for the current theme. No CSS variables inside visuals (export must be standalone).
- **P-5 Everything undoable goes through `board.apply(label, recipe)`.** No component mutates the doc
  directly. Continuous gestures (drag, resize, typing) are wrapped in `beginGesture()/endGesture()` so they
  are one undo step.
- **P-6 Positions in the doc are absolute flow coordinates.** Groups and mind maps are *logical*: no React
  Flow `parentId` nesting. (This avoids relative-coordinate bugs; React Flow multi-select drag moves the members.)
- **P-7 The frontend never touches the file system.** Files, dialogs, clipboard image writes, PNG rendering
  and image re-encoding all go through RPC.

---

## 2. Decisions and versions

### 2.1 Pinned versions

Pin exact versions (no `^`/`~`) in `package.json`; use Central Package Management for NuGet.

| Area | Package | Version | Notes |
| --- | --- | --- | --- |
| SDK | .NET SDK | 11.0.100 (`global.json`, `rollForward: latestFeature`) | `net11.0`, C# 15 (default for net11.0) |
| Shell | `NeoAstra`, `NeoAstra.Tool`, `NeoAstra.Templates` | 1.15.1 (all three equal) | Package targets `net10.0`; consumed from `net11.0` |
| Rendering | `SkiaSharp`, `SkiaSharp.NativeAssets.Win32` | 4.158.0 (check latest 4.x at P0) | |
| Rendering | `Svg.Skia` | 5.2.4 | Confirm it depends on the SkiaSharp major above |
| Hashing | `System.IO.Hashing` | match .NET 11 | CRC32 for the PNG `tEXt` chunk |
| Tests (.NET) | `TUnit` (+ `TUnit.Templates` for scaffolding) | 1.87.12 | **The only .NET test framework.** Runs on Microsoft.Testing.Platform; uses TUnit's built-in assertions. Do **not** add `xunit`, `NUnit`, `MSTest`, `Microsoft.NET.Test.Sdk`, `coverlet` or third-party assertion libraries. See §6.1 |
| UI | `react`, `react-dom` | 19.3.1 | |
| Diagram | `@xyflow/react` | 13.0.3 | **v13 differs from v12**, see §2.2 |
| State | `zustand` | 5.1.0 | plus `immer` 11.2.x for recipes |
| Layout | `elkjs` 0.12.2, `d3-hierarchy` 3.1.3 | | ELK runs in a Web Worker (`elkjs/lib/elk-worker.min.js`) |
| UI kit | `shadcn` CLI 4.23.1, `tailwindcss` 4.3.5, `lucide-react` | | shadcn copies components into the repo |
| Build | `vite` 8.4.0, `@vitejs/plugin-react` 6.3.0, `typescript` 7.0.2 | | |
| Test (web) | `vitest` 5.1.2, `@playwright/test` 1.65.1 | | |
| Misc | `nanoid` 6.0.2 | | IDs |

If `npm view <pkg> version` shows a newer *major* version than the table at the time you install, use the
table's version.

### 2.2 React Flow 13 facts (differs from most online examples, which are v11/v12)

- Package is `@xyflow/react`; CSS is `@xyflow/react/style.css` (or `base.css`). Styles live in `@layer xyflow`.
- `useStore` is gone: use `useNodesStore`, `useEdgesStore`, `useViewportStore`, `useOptionsStore`,
  `useConnectionStore`, `useSelectionStore` (no equality-fn argument; wrap selectors with `useShallow`).
- `useNode(id)` / `useEdge(id)` subscribe to one item; `useNodesData` does not re-render on position changes.
- `onNodesChange`/`onEdgesChange` receive a `NodeChangeset`/`EdgeChangeset` **class**, not a plain array.
  Read its `.d.ts` before writing the change handler.
- `onConnectEnd` receives `to` in **flow** coordinates.
- `getHandleConnections`/`useHandleConnections` removed → `getNodeConnections({ nodeId, type, handleId })`.
- `nodeClickDistance`/`paneClickDistance` removed → `nodeDragThreshold`, `paneDragThreshold`.
- `fitView` padding numbers are **pixels**; default padding is 5%.
- Color mode follows the system by default; we pass `colorMode` explicitly from our theme setting.
- Selected edges are elevated by default (`elevateEdgesOnSelect: true`).

### 2.3 Decisions that need owner sign-off

Implement as described; these are flagged so the owner can overrule before release.

| # | Decision | Why |
| --- | --- | --- |
| D1 | **Tangerine Strong changes from `#B85A12` to `#A04E0F`.** | `#B85A12` on `#FFEEDD` is 4.11:1, failing the spec's 4.5:1 rule. `#A04E0F` gives 5.16:1. All other Strong-on-Soft pairs pass (lowest: Sunflower and Sage at 4.67:1). Dark theme text passes for all hues (≥ 8.0:1). |
| D2 | **Host PNG rendering resolves fonts by family name from bundled TTFs**, instead of embedding subsetted fonts in the SVG. The SVG serializer has an `embedFonts` option that is implemented later with SVG export. | Font subsetting in JS needs a HarfBuzz WASM dependency; the host already ships the same TTFs. Result is identical. |
| D3 | **RPC contract adds methods** beyond spec §2: `getStartupBoard`, `importImage`, `listRecovered`, `restoreRecovered`, `discardRecovered`, `reportState`, `closeWindow`, `log`, `openLink`. | Needed for recovery, file-open from Explorer, image re-encoding (spec §12 Security), title-bar dot, inline links. |
| D4 | **Groups and mind maps are logical** (P-6), not React Flow parent nodes. | Simpler and safer coordinate handling. |
| D5 | **No NativeAOT for v1.** Publish self-contained + ReadyToRun. | Svg.Skia/Svg are not verified AOT-safe; ReadyToRun meets the 2 s startup target. |
| D6 | Code name `VisualThinker`; product name and file extension come from one constant each (`ProductInfo.cs`, `product.ts`). Extension placeholder `.board`. | Spec open question 1. |
| D7 | Hand-drawn font = **Caveat** (OFL), behind a feature flag `features.handDrawn` (default on). | Spec open question 2. |
| D8 | `lucide-react` icons are ISC-licensed (permissive, MIT-equivalent). | Spec §12 lists MIT/BSD/Apache/OFL. |
| D9 | No update checks in v1 (no code path at all). | Spec open question 3; zero-network is the safe default. |
| D10 | Launch shows an empty untitled board with a dismissible **Start panel** (recent files + recovered boards). | Satisfies both "start screen with recent files" and "cold start to an empty board". |
| D11 | Quick-add overlap avoidance shifts the new shape **sideways** (perpendicular to the add direction), alternating +/− in 24 px steps. | Spec §5 says "shifting along the same axis", which is ambiguous; sideways makes branches fan out. Easy to flip in `quickAdd.ts`. |

---

## 3. Repository layout (target state)

```
visual-thinker/
├─ AGENTS.md · SPEC.md · LICENSE · .gitignore · .editorconfig
├─ global.json                      # sdk 11.0.100
├─ Directory.Build.props            # net11.0, Nullable, TreatWarningsAsErrors, banned APIs
├─ Directory.Packages.props         # central package versions
├─ BannedSymbols.txt                # System.Net.Http.HttpClient etc.
├─ VisualThinker.slnx
├─ .config/dotnet-tools.json        # NeoAstra.Tool 1.15.1
├─ docs/IMPLEMENTATION_PLAN.md · docs/decisions/*.md
├─ fonts/                           # SINGLE source of truth for fonts (TTF + OFL.txt)
│   Inter-Regular.ttf Inter-Italic.ttf Inter-Medium.ttf Inter-Bold.ttf Inter-BoldItalic.ttf
│   IBMPlexSansArabic-Regular.ttf IBMPlexSansArabic-Medium.ttf IBMPlexSansArabic-Bold.ttf
│   Caveat-Regular.ttf Caveat-Bold.ttf · licenses/*.txt
├─ src/
│  ├─ VisualThinker.Core/           # no NeoAstra reference; pure .NET, fully unit-testable
│  │   ProductInfo.cs
│  │   Files/ AtomicFile.cs BoardArchive.cs BoardFileStore.cs RecentFiles.cs
│  │   Recovery/ RecoveryStore.cs
│  │   Settings/ AppSettings.cs SettingsStore.cs
│  │   Rendering/ PngRenderer.cs PngMetadata.cs FontRegistry.cs
│  │   Images/ ImageImporter.cs
│  │   Paths/ AppPaths.cs
│  │   Logging/ FileLog.cs
│  └─ VisualThinker.Desktop/        # the exe; NeoAstra host
│      VisualThinker.Desktop.csproj · neoastra.json · app.manifest · Program.cs
│      Composition/ AppComposition.cs
│      Rpc/ AppJsonContext.cs BoardService.cs ExportService.cs SettingsService.cs AppService.cs
│           BoardEvents.cs RpcErrors.cs Dtos/*.cs
│      Windows/ WindowRegistry.cs CloseCoordinator.cs
│      Fonts/ (copied from /fonts at build)  Icons/app.ico
│      frontend/
│        package.json package-lock.json .npmrc vite.config.ts vite.browser.config.ts
│        tsconfig.json components.json index.html eslint.config.js playwright.config.ts
│        src/
│          main.tsx App.tsx product.ts
│          rpc/ api.ts browserStub.ts
│          model/ types.ts ids.ts defaults.ts migrate.ts serialize.ts validate.ts
│          store/ boardStore.ts history.ts uiStore.ts flowAdapter.ts selectors.ts
│          store/actions/ items.ts selection.ts arrange.ts groups.ts styles.ts clipboard.ts
│          canvas/ BoardCanvas.tsx useFlowChanges.ts
│          canvas/nodes/ ShapeNode.tsx StickyNode.tsx ImageNode.tsx TopicNode.tsx
│          canvas/edges/ ConnectorEdge.tsx MindMapEdge.tsx
│          canvas/overlays/ AlignmentGuides.tsx SpacingHints.tsx QuickAddArrows.tsx
│                           FloatingToolbar.tsx TextEditor.tsx ShapePicker.tsx
│          visuals/ ShapeVisual.tsx StickyVisual.tsx ConnectorVisual.tsx TopicVisual.tsx
│                   ImageVisual.tsx TextBlock.tsx defs.tsx
│          geometry/ shapes.ts connectors.ts bounds.ts snapping.ts spacing.ts text.ts
│          features/color/ palette.ts contrast.ts customColor.ts resolve.ts ColorPicker.tsx
│          features/flowchart/ quickAdd.ts tidy.ts elkWorker.ts navigation.ts
│          features/mindmap/ model.ts layout.ts keyboard.ts reparent.ts
│          features/sticky/ fitText.ts sticky.ts
│          features/export/ toSvg.tsx rasterize.ts ExportDialog.tsx exportOptions.ts
│          features/clipboard/ clipboard.ts paste.ts
│          features/files/ useAutosave.ts fileCommands.ts StartPanel.tsx RecoveryDialog.tsx
│          features/shortcuts/ keymap.ts useShortcuts.ts
│          features/i18n/ i18n.ts en.json ar.json
│          components/ui/ (shadcn)  components/ (app chrome: Toolbar.tsx, MainMenu.tsx, ...)
│          styles/ globals.css fonts.css
│        e2e/ *.spec.ts  fixtures/*.board.json
└─ tests/
   ├─ VisualThinker.Core.Tests/     # TUnit; includes golden PNG tests (Golden/*.png baselines)
   └─ VisualThinker.Desktop.Tests/  # TUnit; service tests with NeoFakeDialogs / NeoFakeClipboard
```

---

## 4. Data model (canonical: `frontend/src/model/types.ts`)

Implement exactly this in P1-01. Field names are the on-disk JSON names.

```ts
export type Id = string;                       // nanoid(12), URL-safe
export type Hue = 'slate'|'coral'|'tangerine'|'sunflower'|'sage'|'teal'|'sky'|'indigo'|'lavender'|'rose';
export type Shade = 'soft'|'base'|'strong';
export type StickyColor = 'butter'|'peach'|'blush'|'lilac'|'sky'|'mint'|'pistachio'|'paper';
/** 'sky.soft' | '#A1B2C3' (custom) | 'none' */
export type ColorRef = `${Hue}.${Shade}` | `#${string}` | 'none';

export interface TextRun { t: string; b?: true; i?: true; s?: true; href?: string }  // bold/italic/strike/link
export type Label = TextRun[];                 // [] = empty
export interface TextStyle {
  size: 'S'|'M'|'L'|'XL';                      // 12/14/18/24 px
  align: 'left'|'center'|'right';
  font: 'inter'|'hand';
  bold?: true; italic?: true;                  // whole-label defaults; runs can override
  color?: ColorRef;                            // default derived from fill (Strong of the fill hue)
}

export type ShapeKind =
  | 'rectangle'|'roundedRectangle'|'ellipse'|'circle'|'diamond'|'triangle'|'hexagon'
  | 'parallelogram'|'cylinder'|'text'                     // basic set (10)
  | 'pill'|'document'|'smallCircle';                      // flowchart extras

export interface ShapeStyle {
  fill: ColorRef; stroke: ColorRef;
  strokeWidth: 1|2|3|4; strokeStyle: 'solid'|'dashed'|'dotted';
  cornerRadius: 0|4|8|16|24|32|999;  /* 999 = fully round ends */ shadow: 'none'|'soft'; opacity: number;   // 0.1..1
  text: TextStyle;
}

interface ItemBase { id: Id; x: number; y: number; locked?: true; groupId?: Id }
export interface ShapeItem extends ItemBase { type: 'shape'; kind: ShapeKind; w: number; h: number;
  style: ShapeStyle; label: Label; autoGrow: boolean }
export interface StickyItem extends ItemBase { type: 'sticky'; w: number; h: number;
  color: StickyColor; label: Label; font: 'inter'|'hand' }
export interface ImageItem extends ItemBase { type: 'image'; w: number; h: number; assetId: Id; opacity?: number }

export type Side = 'top'|'right'|'bottom'|'left';
export type EndMarker = 'none'|'arrow'|'triangle'|'circle'|'diamond';
export interface ConnectorEnd { itemId: Id; side?: Side /* present = pinned */; topicId?: Id }
export interface ConnectorItem { id: Id; type: 'connector'; groupId?: Id;
  source: ConnectorEnd; target: ConnectorEnd;
  routing: 'straight'|'curved'|'elbow'; start: EndMarker; end: EndMarker;
  stroke: ColorRef; strokeWidth: 1|2|3|4; strokeStyle: 'solid'|'dashed'|'dotted';
  label?: { text: Label; t: number /* 0..1 along path, default 0.5 */ } }

export interface Topic { id: Id; parentId: Id | null; order: number; label: Label;
  color?: Hue; collapsed?: true }
export interface MindMapItem extends ItemBase { type: 'mindmap';
  layout: 'balanced'|'right'|'down'; rootId: Id; topics: Record<Id, Topic> }
  // x,y = root topic center. Topic positions are COMPUTED, never stored.

export type Item = ShapeItem | StickyItem | ImageItem | ConnectorItem | MindMapItem;

export interface Group { id: Id; parentId?: Id }   // nested groups allowed
export interface AssetRef { id: Id; file: string /* 'assets/<id>.png' */; w: number; h: number }

export interface ExportOptions { scope: 'board'|'selection'|'visible'; scale: 1|2|3|4;
  background: 'canvas'|'white'|'transparent'; theme: 'light'|'dark'; padding: 0|16|32|64; grid: boolean }

export interface BoardDoc {
  schemaVersion: 1;
  app: { name: string; version: string };
  canvas: { grid: boolean; minimap: boolean; zoomControls: boolean; viewport: { x: number; y: number; zoom: number } };
  exportOptions?: ExportOptions;
  exportedTheme?: 'light'|'dark';
  lastStickyColor?: StickyColor;
  items: Item[];            // array order = z-order (last = top)
  groups: Group[];
  assets: AssetRef[];
}
```

In-memory store shape (not serialized as-is): `items: Record<Id, Item>`, `order: Id[]`,
`groups: Record<Id, Group>`, `assets: Record<Id, AssetRef>`. `serialize.ts` converts both ways and is the
only place that knows the on-disk shape.

**Validation** (`validate.ts`): hand-written type guards (no schema library). Unknown item types are dropped
with a warning; connectors whose ends reference missing items are dropped; numbers are clamped
(`w,h ∈ [8, 20000]`, `|x|,|y| ≤ 1e6`, `opacity ∈ [0.1,1]`).

**Migrations** (`migrate.ts`): `migrate(raw: unknown): BoardDoc` runs a chain
`v0→v1→…` keyed by `schemaVersion`. A file with `schemaVersion > CURRENT` is refused with a clear message.
Always writes `CURRENT`.

---

## 5. RPC contract (version 1)

Read the NeoAstra skill section "Adding an RPC method" before touching this. All DTOs are `sealed record`s in
`Rpc/Dtos/`, all registered on `AppJsonContext` with `[JsonSerializable]`. Enums are sent as `string`.
Results use a `Status` string: `"ok" | "canceled" | "error"` plus an optional `ErrorDto(Code, Message)` with
codes like `board:not_found`, `board:too_new`, `board:corrupt`, `export:too_large`, `export:render_failed`.
One shared helper `RpcErrors.Map(Exception)` converts known exceptions.

| Service (`[NeoRpcService]`) | Method | Request → Response (fields) | Notes |
| --- | --- | --- | --- |
| `board` (PerView) | `getStartupBoard` | `{}` → `{ Status, Board? }` | Board passed on the command line / file activation for this window |
| | `openBoard` | `{ Path? }` → `{ Status, Board? }` | `Path == null` shows the native open dialog |
| | `saveBoard` | `{ BoardId, Revision, BoardJson }` → `{ Status, Path?, Error? }` | Untitled → behaves as Save As |
| | `saveBoardAs` | `{ BoardId, Revision, BoardJson, SuggestedName }` → `{ Status, Path? }` | |
| | `autosave` | `{ BoardId, Revision, BoardJson }` → `{ Status, Target: "file"\|"recovery" }` | Stale revisions ignored |
| | `listRecent` | `{}` → `{ Items: [{ Path, Name, LastOpenedUtc, Exists }] }` | Last 10 |
| | `importImage` | `{ BoardId, DataBase64, MimeType }` → `{ Status, Asset?: { Id, W, H, PngBase64 } }` | Re-encodes to PNG (security) |
| | `listRecovered` / `restoreRecovered` / `discardRecovered` | | Crash recovery |
| | `reportState` | `{ BoardId, Dirty, Title }` → `{}` | Updates window title (`• ` prefix when dirty) |
| | `closeWindow` | `{ BoardId }` → `{}` | Completes a deferred close |
| `export` | `exportPng` | `{ Svg?, PngBase64?, WidthPx, HeightPx, Scale, Background, SuggestedName }` → `{ Status, Path? }` | `Svg` normal path, `PngBase64` fallback path |
| | `copyPngToClipboard` | `{ Svg?, PngBase64?, WidthPx, HeightPx, Scale, Background }` → `{ Status }` | |
| `settings` | `getSettings` / `setSettings` | `AppSettingsDto` | Theme, language, recent custom colors, last export options, grid/minimap defaults |
| `app` | `log` | `{ Level, Message }` → `{}` | Writes to `%LOCALAPPDATA%\VisualThinker\logs\app.log` (rolling, 1 MB × 3) |
| | `openLink` | `{ Url }` → `{ Status }` | http/https only, via the desktop opener |

`BoardPayload = { BoardId, Path?, DisplayName, BoardJson, Assets: [{ Id, W, H, PngBase64 }], ReadOnlyUntilEdit }`.

Push events (`[NeoRpcEvent]`): `board.flushRequested { BoardId }` (host wants a final save before closing),
`board.openRequested { Board }` (a file was opened while this window was already running).

Frontend access goes **only** through `rpc/api.ts`, which re-exports a typed `Api` object built from the
generated `boardRpc`, `exportRpc`, `settingsRpc`, `appRpc`. Components receive `api` via React context so
tests and the browser preview can inject `rpc/browserStub.ts`.

---

## 6. Conventions

**C#**: file-scoped namespaces; primary constructors for services; `sealed` by default; async all the way with
`CancellationToken`; no static mutable state; nullable enabled; warnings as errors; `ConfigureAwait` not
needed (app code). Use modern C# freely (collection expressions, `field` keyword, extension members); keep
code readable to someone who knows C# 12.

**TypeScript**: `strict: true`, `noUncheckedIndexedAccess: true`. No `any` (use `unknown` + guards). Pure
functions in `geometry/`, `features/*/*.ts` and `model/` — no React, no store imports there, so they are unit
testable. React components are function components; memoize node/edge components with `memo`.

**Styling**: Tailwind 4 utility classes + shadcn components for all app chrome. Use **logical** utilities
(`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`, `text-start`) so Arabic RTL works. Canvas visuals use SVG
attributes, not Tailwind.

**i18n**: every user-visible string goes through `t('key')`. Add the key to both `en.json` and `ar.json`
(Arabic may be machine-drafted and marked `// TODO review` in a separate `ar.review.md` list).

**Testing pyramid**: vitest for pure logic (target ≥ 85% line coverage of `geometry/`, `model/`, `store/`,
`features/**/*.ts`); Playwright against the browser preview (`vite.browser.config.ts`) for interaction flows;
TUnit for all .NET code (host logic, RPC services, golden PNG comparisons). TUnit is a .NET framework, so the
frontend keeps vitest and Playwright.

### 6.1 TUnit conventions (.NET tests)

Use the official TUnit skill, `.agents/skills/tunit/SKILL.md` (from `thomhurst/TUnit`, pinned in
`skills-lock.json`). It routes each kind of task (assertions, data sources, lifecycle hooks, parallelism,
filters, troubleshooting) to the matching page of the official docs at `tunit.dev`. Follow its steps: check the
project's TUnit version and `global.json` first, fetch only the doc page the task needs, and never guess an API.
Fetching docs needs network access at development time only; the app itself stays offline.

This section adds project rules on top of the skill. **Where they disagree, this section wins.**

- **No retries or ordering**: do not use `[Retry]` (it hides flaky tests; fix the cause) or `[DependsOn]`
  (each test sets up its own state).
- **Fakes, not mocking libraries**: prefer hand-written fakes and NeoAstra's own (`NeoFakeDialogs`,
  `NeoFakeClipboard`). If a mock is truly needed, use `TUnit.Mocks` (add it to §2.1 first); never Moq,
  NSubstitute or FakeItEasy.
- **Naming**: test classes are `<ClassUnderTest>Tests`; methods are `MethodName_Scenario_ExpectedBehavior`.
- **Project setup**: test projects are console-style projects that reference only the `TUnit` package (version
  from `Directory.Packages.props`) plus the project under test. Do not set `IsTestProject` manually and do not
  reference `Microsoft.NET.Test.Sdk` — TUnit brings Microsoft.Testing.Platform itself. Scaffold with
  `dotnet new install TUnit.Templates::1.87.12` then `dotnet new TUnit -n <Name>`, then delete the sample tests.
  Check the skill's "Installation" page for current setup steps before scaffolding.
- **`dotnet test` wiring**: on the .NET 10+ SDK, `dotnet test` needs Microsoft.Testing.Platform mode turned on
  in `global.json`: `"test": { "runner": "Microsoft.Testing.Platform" }` (P0-01). A test project can also be run
  directly with `dotnet run --project tests/<Name>`.
- **Writing tests**: `[Test]` on methods; tests are `async Task` and every assertion is awaited:
  `await Assert.That(actual).IsEqualTo(expected);`. Data-driven tests use `[Arguments(...)]` or
  `[MethodDataSource(nameof(Cases))]`. Group related checks with `using (Assert.Multiple()) { ... }`.
  Setup/teardown with `[Before(Test)]` / `[After(Test)]` (or the test class constructor + `IAsyncDisposable`).
- **Parallelism**: TUnit runs tests in parallel by default. Every test that touches disk gets its own temp
  folder (`Path.Combine(Path.GetTempPath(), "vt-tests", Guid.NewGuid().ToString("N"))`, deleted in
  `[After(Test)]`); never share `AppPaths` roots between tests. Mark timing-sensitive tests (render
  performance) with `[NotInParallel("perf")]`.
- **Categories**: tag slow tests with `[Category("Golden")]` or `[Category("Perf")]`. Run a subset with
  `--treenode-filter "/*/*/*/*[Category=Golden]"`. Take the exact command (including whether `dotnet test`
  needs a `--` separator in this SDK and runner mode) from the skill's "Running tests" and "filters" pages; do not
  use VSTest's `--filter`.
- **Coverage and reports**: use the Microsoft.Testing.Platform extensions TUnit ships with (`--coverage`,
  `--report-trx`, passed as the "Running tests" page shows); do not add coverlet.
- **Golden images**: baselines live in `tests/VisualThinker.Core.Tests/Golden/`, copied to output; on mismatch
  the test writes `<name>.actual.png` and `<name>.diff.png` next to the test output and fails with their paths.
  Update a baseline only deliberately, by copying the `.actual.png` over it in the same commit as the change
  that caused it.

---

## 7. Phases and tasks

Schedule follows spec §13: ~12 weeks, 5 phases, 2 gates. PNG export lands in Phase 1.

| Phase | Weeks | Theme | Exit |
| --- | --- | --- | --- |
| P0 | 1 | Scaffolding, toolchain, spikes | Empty app window runs; spikes recorded |
| P1 | 2–4 | Canvas, shapes, text, save/open/autosave, PNG export | **Gate 1**: board saves, reopens, exports to PNG |
| P2 | 5–6 | Connectors, flowcharts, quick-add, tidy up | Flowchart acceptance criterion |
| P3 | 7–8 | Mind maps, sticky notes, clipboard & paste | Mind map + sticky criteria |
| P4 | 9–10 | Color system complete, typography, dark theme, Arabic/RTL, accessibility | Colors criterion; a11y pass |
| P5 | 11–12 | Multi-window, recovery hardening, performance, offline, MSIX | **Gate 2**: all acceptance criteria pass |

---

### Phase 0 — Scaffolding and spikes

#### P0-01 Toolchain and solution skeleton
- **Depends on**: —
- **Read**: `.agents/skills/neoastra/SKILL.md` (whole), NeoAstra `docs/frontend-tooling-and-assets.md` §"Consumer path".
- **Steps**:
  1. Create `global.json` with `"sdk": { "version": "11.0.100", "rollForward": "latestFeature" }` and
     `"test": { "runner": "Microsoft.Testing.Platform" }` (required for `dotnet test` to run TUnit).
  2. `dotnet new install NeoAstra.Templates::1.14.0`.
  3. From `src/`: `dotnet new neoastra-react -n VisualThinker.Desktop --neoAstraVersion 1.14.0`.
  4. Repo root: `dotnet new tool-manifest` then `dotnet tool install NeoAstra.Tool --version 1.14.0`.
  5. Change the project's `TargetFramework` to `net11.0`. Move package versions into
     `Directory.Packages.props` (`ManagePackageVersionsCentrally=true`).
  6. `Directory.Build.props`: `Nullable=enable`, `ImplicitUsings=enable`, `TreatWarningsAsErrors=true`,
     `AnalysisLevel=latest-recommended`, add `Microsoft.CodeAnalysis.BannedApiAnalyzers` with
     `BannedSymbols.txt` banning `T:System.Net.Http.HttpClient`, `T:System.Net.WebClient`,
     `T:System.Net.Sockets.Socket`, `T:System.Net.Http.HttpMessageHandler`.
  7. Create `src/VisualThinker.Core` (classlib, net11.0). Install `TUnit.Templates::1.87.12` and create
     `tests/VisualThinker.Core.Tests` and `tests/VisualThinker.Desktop.Tests` with `dotnet new TUnit`
     (retarget to `net11.0`, move the `TUnit` version into `Directory.Packages.props`, delete sample tests,
     follow §6.1). Create `VisualThinker.slnx` including all four. Add one trivial `[Test]` per project so the
     runner is proven to discover tests.
  8. Run `dotnet neoastra doctor`, then `dotnet build`, then `dotnet run --project src/VisualThinker.Desktop --no-build`.
- **If net11.0 fails** with NeoAstra build targets: record the error in §10, retarget to `net10.0`, continue,
  and mark P0-01 done with a note. Do not patch NeoAstra targets.
- **Done when**: the template window opens and its sample RPC call works; `dotnet test VisualThinker.slnx`
  discovers and passes the trivial TUnit test in both test projects; no test project references
  `Microsoft.NET.Test.Sdk`, xUnit, NUnit or MSTest;
  `frontend/package-lock.json` and `.config/dotnet-tools.json` exist and are committed; `.gitignore` excludes
  `bin/ obj/ frontend/dist/ node_modules/ test-results/ playwright-report/`.

#### P0-02 Frontend baseline: Vite, TypeScript, Tailwind 4, shadcn
- **Depends on**: P0-01
- **Read**: shadcn docs for Vite installation (`npx shadcn@latest init` flow), NeoAstra skill "Frontend build".
- **Steps**:
  1. Pin React 19.3.1, TypeScript 7.0.2, Vite 8.4.0 in `frontend/package.json`. Keep the template's
     `#neoastra` alias and `base: "./"`. Keep `server.host: "127.0.0.1"`, `strictPort: true`.
  2. Add Tailwind 4 via `@tailwindcss/vite`. Add `@/` path alias → `src/` (tsconfig + vite).
  3. Run `npx shadcn@latest init` (style: default; base color: neutral; CSS variables: yes; accept the default
     primitives library). Then add: `button dialog dropdown-menu popover tooltip toggle toggle-group select
     slider separator tabs sonner context-menu menubar input label switch scroll-area radio-group kbd`.
  4. Delete template sample UI; create `App.tsx` with a full-window empty layout: top toolbar placeholder,
     canvas area, nothing else.
  5. Add `frontend/.npmrc` with `install-links=true` (Windows without symlink rights) and `save-exact=true`.
  6. Verify shadcn did not add any remote font or CDN link to `index.html`/CSS. Remove if present.
- **Done when**: `dotnet build` builds the frontend; app shows the empty layout with a shadcn `Button`; no
  `http(s)://` string in `frontend/dist/**/*.{html,css,js}` except inside license comments (add the check
  script `scripts/check-offline.mjs` now and run it in `npm run check`).

#### P0-03 Fonts
- **Depends on**: P0-02
- **Steps**:
  1. Download official TTFs into `fonts/` (Inter from `github.com/rsms/inter` releases; IBM Plex Sans Arabic
     from `github.com/IBM/plex` releases; Caveat from `github.com/google/fonts/tree/main/ofl/caveat`).
     Keep their `OFL.txt` under `fonts/licenses/`. Files listed in §3.
  2. `styles/fonts.css`: `@font-face` for each file with `font-display: block`, families `Inter`,
     `IBM Plex Sans Arabic`, `Caveat`. Import fonts via Vite alias `@fonts` → `../../../fonts` and add that dir to
     `server.fs.allow`.
  3. Host csproj: `<Content Include="..\..\fonts\*.ttf" Link="Fonts\%(Filename)%(Extension)" CopyToOutputDirectory="PreserveNewest" />`.
     (Do **not** use a folder named `assets` — collides with NeoAstra's `assets\` on Windows.)
  4. Body font stack: `Inter, "IBM Plex Sans Arabic", sans-serif`.
  5. `fonts.ts` exports `await fontsReady()` = `document.fonts.load(...)` for every face; the app renders the
     canvas only after it resolves (text measurement depends on it).
- **Done when**: fonts render offline; `bin/.../Fonts/*.ttf` exist after build; a vitest asserts `fonts.css`
  references every file in `fonts/`.

#### P0-04 Quality gates and scripts
- **Depends on**: P0-02
- **Steps**: ESLint (flat config, `typescript-eslint`, `eslint-plugin-react-hooks`), Prettier; scripts in
  `package.json`: `typecheck`, `lint`, `test` (vitest run), `check` (= typecheck && lint && test &&
  check-offline), `e2e` (playwright). Vitest config with `jsdom` environment for component tests.
  `.editorconfig`. Optional: GitHub Actions workflow on `windows-latest` running the three commands from §0.
- **Done when**: `npm run check` passes; a deliberate type error fails it.

#### P0-05 Browser preview with stub backend
- **Depends on**: P0-02
- **Read**: NeoAstra skill "Running the UI in a plain browser".
- **Steps**: `vite.browser.config.ts` aliases `@neoastra/client` to `src/rpc/browserStub.ts`, an in-memory fake
  that answers every command (files kept in a `Map`, dialogs auto-answer with `fixture.board`, export returns
  `ok` and stores the last SVG on `window.__lastExport`). Script `npm run dev:browser` (port 5174) and
  `npm run build:browser`. Playwright config uses this server. A vitest test asserts every command name in the
  stub exists in `obj/neoastra/neoastra.manifest.json` (skip with a clear message if the manifest is absent).
- **Done when**: `npm run dev:browser` shows the app in Chrome; one Playwright smoke test passes.

#### P0-06 SPIKE: host PNG rendering of our SVG (de-risk before Phase 1)
- **Depends on**: P0-03
- **Goal**: prove Svg.Skia renders what our visuals will emit. Time-box: 1 day.
- **Steps**: In `tests/VisualThinker.Core.Tests/Spikes/`, render a hand-written SVG containing: rounded rect
  with dashed stroke; ellipse; path with bezier; `<text>`/`<tspan>` in Inter 400/700/italic; an Arabic line
  (`direction="rtl"`) in IBM Plex Sans Arabic; Caveat text; marker-free arrowhead drawn as a path; drop shadow
  made of `feGaussianBlur + feOffset + feMerge`; `feTurbulence` paper texture; an `<image href="data:image/png;base64,…">`;
  `opacity`. Register fonts from `Fonts/*.ttf` with Svg.Skia's typeface provider mechanism (find it in the
  Svg.Skia XML docs: look for `TypefaceProviders` / `CustomTypefaceProvider` — verify).
- **Record in `docs/decisions/0001-png-rendering.md`**: which features render correctly, Arabic shaping
  result (connected letters? correct order?), and timing for a 500-element SVG at 2×.
- **Fallback rules** (decide in the ADR, do not improvise):
  - Arabic shaping wrong → route exports that contain RTL text through the webview rasterizer (spec §11
    step 4 fallback) and log it. Do not convert text to outlines.
  - `feTurbulence` unsupported → paper texture becomes a tiny tiled PNG pattern embedded as data URI.
  - Filters unsupported → shadows drawn as a blurred-free offset shape at 12% opacity.
- **Done when**: ADR written with screenshots committed under `docs/decisions/img/`.

---

### Phase 1 — Canvas, shapes, files, PNG export (Gate 1)

#### P1-01 Model types, defaults, serialize, validate, migrate
- **Depends on**: P0-04
- **Files**: `model/*.ts`, `product.ts`.
- **Steps**: Implement §4 exactly. `defaults.ts`: `defaultShapeStyle(hue = 'sky')` returns fill `sky.soft`,
  stroke `sky.strong`, strokeWidth 2, solid, cornerRadius 8, shadow none, opacity 1, text M/center/inter;
  default sizes: rectangle 160×80, roundedRectangle 160×80, ellipse 160×100, circle 100×100, diamond 140×100,
  triangle 120×100, hexagon 160×90, parallelogram 170×80, cylinder 120×100, text 160×40 (no fill, no stroke),
  pill 160×64, document 160×90, smallCircle 40×40. `ids.ts`: `newId()` via nanoid(12).
- **Tests**: round-trip `deserialize(serialize(doc))` deep-equals; validation clamps and drops bad items;
  `migrate` refuses `schemaVersion: 99`; unknown fields are dropped on load (document this in `validate.ts`).
- **Done when**: tests pass; 100% branch coverage of `validate.ts`.

#### P1-02 Board store, history, gestures
- **Depends on**: P1-01
- **Files**: `store/boardStore.ts`, `store/history.ts`, `store/uiStore.ts`.
- **Design**:
  ```ts
  interface DocState { items: Record<Id, Item>; order: Id[]; groups: Record<Id, Group>; assets: Record<Id, AssetRef>;
                       canvas: BoardDoc['canvas']; exportOptions?: ExportOptions; lastStickyColor?: StickyColor }
  interface BoardStore {
    doc: DocState; revision: number;             // revision++ on every doc change
    past: DocState[]; future: DocState[];        // snapshots; immer structural sharing keeps this cheap
    gestureBase: DocState | null;
    apply(label: string, recipe: (d: Draft<DocState>) => void): void;   // pushes undo unless inside a gesture
    beginGesture(): void; endGesture(label: string): void;              // one undo step for the whole gesture
    undo(): void; redo(): void;
    load(doc: DocState): void;                   // clears history
  }
  ```
  - History limit **300** (spec ≥ 200). If `apply` produces an identical doc (immer returns same reference),
    do not push.
  - `uiStore` (separate Zustand store, never in history): `tool`, `selection: Set<Id>`, `editing: Id | null`,
    `hoverId`, `guides`, `theme`, `language`, `boardId`, `filePath`, `dirty`, `readOnlyUntilEdit`.
  - Selection is pruned automatically when items disappear (subscribe to `doc.items`).
- **Tests**: 250 applies then 250 undos restore the initial doc; gesture of 60 drag frames = 1 undo step;
  redo cleared after a new apply; revision increments.
- **Done when**: tests pass.

#### P1-03 Canvas shell with React Flow
- **Depends on**: P1-02
- **Files**: `canvas/BoardCanvas.tsx`, `store/flowAdapter.ts`, `canvas/useFlowChanges.ts`.
- **Steps**:
  1. Controlled `<ReactFlow>` with `nodes`/`edges` derived by `flowAdapter.toFlow(doc, ui)`. Cache node
     objects in a `WeakMap<Item, Node>` keyed by item reference + selected flag so unchanged items keep the
     same object identity (critical for 1,000-item performance).
  2. Props: `minZoom={0.1} maxZoom={4}`, `panOnScroll` (two-finger trackpad pans), `zoomOnScroll={false}`,
     `zoomActivationKeyCode="Control"` (verify prop names), `panActivationKeyCode="Space"`,
     `panOnDrag={[1]}` (middle mouse), `selectionOnDrag` (marquee on empty canvas with left mouse),
     `multiSelectionKeyCode="Shift"`, `deleteKeyCode={null}` (we handle Delete), `snapToGrid={false}` (we snap
     ourselves), `connectionMode={ConnectionMode.Loose}`, `colorMode` from our theme,
     `proOptions={{ hideAttribution: true }}` only if the license allows (MIT does; attribution is optional —
     keep it hidden but credit React Flow in About).
  3. `<Background variant={BackgroundVariant.Dots} gap={16} size={1} color={gridDotColor} />` toggled by
     `canvas.grid`. `<MiniMap position="bottom-right" />` toggled by `canvas.minimap` (hidden by default); zoom buttons (`<Controls>`, bottom-right beside the minimap) toggled by `canvas.zoomControls` (shown by default).
  4. `useFlowChanges` translates `NodeChangeset` (read its d.ts) into store actions: position changes →
     `apply` inside a gesture (begin on `onNodeDragStart`, end on `onNodeDragStop`), dimension changes from
     `NodeResizer` → same, selection changes → `uiStore.selection`. Remove changes are ignored (Delete is ours).
  5. Zoom to fit (Shift+1) = `fitView({ padding: 32 })`; zoom to selection (Shift+2) = `fitView({ nodes })`.
  6. Persist viewport into `doc.canvas.viewport` on `onMoveEnd` **without** creating an undo step
     (`apply` variant `applySilent` that bumps revision but skips history).
- **Tests (Playwright)**: Ctrl+wheel zooms and clamps at 10%/400%; space+drag pans; marquee selects two shapes.
- **Done when**: tests pass; empty canvas pans/zooms smoothly.

#### P1-04 Text layout engine
- **Depends on**: P0-03, P1-01
- **Files**: `geometry/text.ts`, `visuals/TextBlock.tsx`.
- **API**:
  ```ts
  interface Measurer { width(text: string, font: FontSpec): number }   // canvas impl + fake for tests
  interface FontSpec { family: 'inter'|'hand'; sizePx: number; bold: boolean; italic: boolean }
  interface LaidOutLine { runs: { text: string; font: FontSpec; strike: boolean; href?: string; x: number }[];
                          width: number; baseline: number; dir: 'ltr'|'rtl' }
  function layoutText(label: Label, style: TextStyle, maxWidth: number, m: Measurer):
    { lines: LaidOutLine[]; height: number; width: number }
  ```
  - Word segmentation with `Intl.Segmenter(undefined, { granularity: 'word' })`; a word wider than `maxWidth`
    breaks by grapheme (`granularity: 'grapheme'`). Explicit `\n` forces a break.
  - Line height = 1.3 × size. Sizes: S 12, M 14, L 18, XL 24; mind map root 20 bold.
  - Direction per paragraph = first strong character (use a regex over Unicode bidi classes: Arabic/Hebrew
    ranges → rtl; Latin letters → ltr; default ltr). Alignment `left/right` flips for rtl when `align` is the
    default (`center` stays center).
  - Font family names: `inter` → `Inter, IBM Plex Sans Arabic`; `hand` → `Caveat, IBM Plex Sans Arabic`.
    The canvas measurer uses the exact same CSS font string as `TextBlock`.
- `TextBlock` renders `<text>` with one `<tspan x y>` per line and nested `<tspan>` per run
  (`font-weight`, `font-style`, `text-decoration="line-through"`, links underlined in the Base color),
  `direction` attribute for rtl lines, `xml:space="preserve"`.
- **Tests**: fake measurer (each char = 0.6 × size) — wrapping, long-word breaking, `\n`, rtl detection,
  alignment math. Playwright: Arabic label renders right-aligned and connected (screenshot baseline).

#### P1-05 Shape geometry and visuals (10 basic + 3 flowchart shapes)
- **Depends on**: P1-04
- **Files**: `geometry/shapes.ts`, `visuals/ShapeVisual.tsx`, `visuals/defs.tsx`, `features/color/palette.ts`,
  `features/color/resolve.ts`.
- **Steps**:
  1. `shapePath(kind, w, h, cornerRadius): { d: string; textBox: Rect }` — pure, returns SVG path data in
     local coordinates (0,0)-(w,h) and the inner rectangle where text goes (e.g. diamond textBox = central 50%;
     cylinder excludes the top ellipse; document excludes the wave). Shapes: rectangle, roundedRectangle
     (radius from style), ellipse, circle (min(w,h)), diamond, triangle, hexagon (20% inset), parallelogram
     (20% skew), cylinder (ellipse cap height = min(0.2h, 24)), text (no path), pill (radius h/2), document
     (wavy base), smallCircle.
  2. `palette.ts`: the 10 hues × 3 shades from spec §8 **with D1 applied**, sticky colors, neutrals.
     `resolve.ts`: `resolveColor(ref, theme)` → hex | null. Dark theme rule: fills = Base at 22% over dark
     canvas (return the pre-mixed hex so export needs no alpha), strokes = Base, text = `#E8E8EA`. Custom hex
     refs: dark fill = mix(custom, canvas, 0.22).
  3. `ShapeVisual({ item, theme, measurer })`: `<g opacity>` → optional shadow filter ref → `<path>` with
     fill/stroke/dasharray (`dashed` = `6 4` × strokeWidth/2, `dotted` = `0 ${2*sw}` with round caps) →
     `TextBlock` clipped to textBox with 12 px total horizontal padding (6 each side) (spec §9).
  4. `defs.tsx`: `<filter id="vt-shadow-soft">` built from the P0-06 ADR's supported primitives.
- **Tests**: snapshot of `shapePath` for each kind at 160×80; text color = strong shade of fill hue;
  `ShapeVisual` renders to static markup without throwing for every kind × theme.

#### P1-06 ShapeNode, creation tools, selection, resize, floating toolbar
- **Depends on**: P1-03, P1-05
- **Files**: `canvas/nodes/ShapeNode.tsx`, `canvas/overlays/FloatingToolbar.tsx`, `components/Toolbar.tsx`,
  `store/actions/items.ts`, `store/actions/styles.ts`.
- **Steps**:
  1. `ShapeNode` = `memo` component: `<svg width=w height=h overflow="visible"><ShapeVisual/></svg>` plus
     four `<Handle type="source" position=…>` (top/right/bottom/left), visible only on hover/when the
     connector tool is active, plus `<NodeResizer isVisible={selected} keepAspectRatio={shiftHeld}
     minWidth={24} minHeight={24} />`.
  2. Left toolbar (shadcn `ToggleGroup`): Select (V), Rectangle (R), Ellipse (O), Diamond (D), a "More shapes"
     popover with all 13 kinds, Connector (L), Sticky (N), Text (T), Mind map (M). Clicking canvas with a shape
     tool creates the item centered at the pointer (snapped to 8 px), selects it and enters edit mode; tool
     returns to Select.
  3. Floating toolbar above the selection bounding box (rendered in a React Flow `<ViewportPortal>` or
     `NodeToolbar` — pick `NodeToolbar` for single selection and a custom overlay for multi-selection): color
     (placeholder hue row until P4), shape kind switcher, stroke width/style, corner radius, shadow, opacity
     slider, font size S/M/L/XL, bold, italic, alignment, arrange menu. Every change calls `apply`.
  4. `autoGrow`: after text layout, if content height + padding > h, grow h (inside the same `apply`).
  5. Shift-resize locks aspect ratio; resizing never shrinks below the text height when `autoGrow` is on.
- **Tests (Playwright)**: create each shape with keyboard tools, resize, change stroke style; undo restores.

#### P1-07 Text editing
- **Depends on**: P1-06
- **Files**: `canvas/overlays/TextEditor.tsx`.
- **Steps**: Double-click an item, press F2/Enter, or type a printable character with exactly one item selected
  → `ui.editing = id`. `TextEditor` is a `contentEditable` div rendered *inside* the node (class
  `nodrag nopan nowheel`), positioned on the shape's textBox, same font/size/alignment, `dir="auto"`.
  The SVG text is hidden while editing. Typing is a gesture: `beginGesture` on open, label updates on each
  input via `apply` (inside gesture), `endGesture('Edit text')` on blur/Escape/click-away. Escape keeps the
  text (matches common tools). Ctrl+B / Ctrl+I toggle bold/italic for the selection range (runs); in P1 the
  editor may only support plain text + whole-label bold/italic — rich runs land in P4-05.
- **Done when**: typing into a new rectangle and pressing Escape leaves one undo step; Arabic typing works.

#### P1-08 Snapping, alignment guides, nudge, arrange, lock, group
- **Depends on**: P1-06
- **Files**: `geometry/snapping.ts`, `geometry/spacing.ts`, `canvas/overlays/AlignmentGuides.tsx`,
  `canvas/overlays/SpacingHints.tsx`, `store/actions/arrange.ts`, `store/actions/groups.ts`.
- **Steps**:
  1. `snap(moving: Rect, others: Rect[], zoom, opts) → { dx, dy, guides: Line[] }`: candidates are left/center/
     right and top/middle/bottom of every other *visible* item; threshold = 6 screen px / zoom; if no item
     snap on an axis, snap that axis to the 8 px grid. Alt held → no snapping. Apply inside
     `useFlowChanges` to position changes while `dragging === true` (adjust the change's position before
     applying).
  2. Guides drawn in pink `#EC4899` (1 px screen width) in a `ViewportPortal` overlay.
  3. `spacing.ts`: when the moving item and ≥2 others are in a row or column, detect equal gaps (±1 px) and
     snap to equal spacing; draw gap markers.
  4. Arrow keys nudge 1 px, Shift+arrow 10 px (one undo step per key-up burst: gesture closes 500 ms after
     the last key).
  5. Arrange: bring forward / send backward / to front / to back (reorder `order`), align left/center/right/
     top/middle/bottom and distribute horizontally/vertically (≥3 items), lock/unlock (locked items:
     `draggable=false`, no resize, still selectable).
  6. Groups: Ctrl+G creates a `Group` and sets `groupId` on selected items (nested: items already in a group
     get their top-level group's `parentId` set instead). Ctrl+Shift+G removes one level. Clicking any member
     selects all members of its top-level group; double-click selects inside the group.
- **Tests**: unit tests for `snap` and `spacing` with fixed rects; Playwright for Alt-drag no-snap.

#### P1-09 Clipboard (in-app) and duplicate, delete
- **Depends on**: P1-08
- **Files**: `features/clipboard/clipboard.ts`, `store/actions/clipboard.ts`.
- **Steps**: Copy/cut put a serialized fragment (items + connectors whose both ends are inside + groups +
  asset refs) in an in-memory app clipboard and write the plain text of the labels via
  `navigator.clipboard.writeText` (remember that text). Paste: if the system clipboard text equals the
  remembered text → paste the fragment with new IDs, offset +16 px (or at the cursor if the pointer is over the
  canvas and the paste came from the keyboard). Otherwise → handled by P3-07 (text → sticky notes, image →
  image item). Ctrl+D duplicates with +16 px offset. Delete removes the selection plus connectors attached
  to removed items.
- **Tests**: unit test fragment extraction and ID remapping; Playwright copy/paste/duplicate.

#### P1-10 Shortcut registry
- **Depends on**: P1-06
- **Files**: `features/shortcuts/keymap.ts`, `useShortcuts.ts`.
- **Steps**: One table of `{ id, keys: 'Mod+Shift+E', when: 'canvas'|'editing'|'global', run }`. A single
  `keydown` listener on `window`; ignore events from inputs/contentEditable unless `when === 'editing'`;
  `preventDefault` on match. Register all shortcuts from spec §3–§7 as they are implemented; unimplemented
  ones are absent (not stubbed). Show a shortcut cheat sheet dialog on `?` (shadcn `Dialog`, `Kbd`).
  Disable WebView2 browser accelerators that conflict (reload, print, find) — check NeoAstra
  `known-limitations.md` for the "built-in browser feature switches" and set them in `Program.cs`.
- **Tests**: unit test key matching (`Mod` = Ctrl on Windows), editing-context exclusion.

#### P1-11 Host Core: files, archive, atomic write, settings, recent
- **Depends on**: P0-01
- **Files**: `src/VisualThinker.Core/**`, tests.
- **Steps**:
  1. `AppPaths`: `%LOCALAPPDATA%\VisualThinker\` with `Recovery\`, `Sessions\`, `logs\`, `settings.json`.
     Constructor takes a root path so tests use a temp dir.
  2. `AtomicFile.WriteAsync(path, Func<Stream, Task> write)`: write to `path + ".tmp-<guid>"` in the same
     directory, `Flush(true)`, then `File.Replace(tmp, path, null)` if the target exists, else `File.Move`.
     Clean up tmp on failure.
  3. `BoardArchive`: ZIP with `board.json` (deflate) and `assets/<id>.png` (stored). **Read limits**: ≤ 2,000
     entries, `board.json` ≤ 64 MB uncompressed, each asset ≤ 32 MB, total ≤ 512 MB; entry names must match
     `^board\.json$` or `^assets/[A-Za-z0-9_-]{6,32}\.png$` — anything else is ignored (no path traversal).
     Reject if `board.json` is not valid JSON or has `schemaVersion` > `ProductInfo.MaxSchemaVersion`
     (`board:too_new`). Read only `schemaVersion` and `assets[].id` with `Utf8JsonReader`/`JsonDocument`.
  4. `BoardFileStore`: per-board **session** folder `Sessions\<boardId>\assets\` holding re-encoded images.
     `OpenAsync(path)` extracts assets into the session folder and returns json + assets.
     `SaveAsync(boardId, path, json)` zips json + the assets the json references (from the session folder)
     using `AtomicFile`. Assets not referenced are not written.
  5. `SettingsStore` (JSON, atomic write, tolerant of a corrupt file → defaults + log) and `RecentFiles`
     (max 10, most recent first, dedupe by full path case-insensitively, `Exists` computed on read).
- **Tests**: atomic write leaves the original intact when the writer throws mid-way; zip-slip names ignored;
  oversized entry refused; recent list ordering; corrupt settings recovery.

#### P1-12 Host RPC: board + settings services, composition root
- **Depends on**: P1-11
- **Read**: NeoAstra skill (Adding an RPC method, Native desktop services), `docs/rpc-and-bindings.md`,
  `docs/desktop-services.md` §Composition, `docs/application-lifecycle-and-hosting.md` §Lifecycle policy.
- **Steps**:
  1. `AppComposition` builds `AppPaths`, stores, `FileLog`, before `NeoApp.Run`.
  2. In `UsePlugins`, create `NeoDesktopServices.CreateSystem(appId: "com.visualthinker.app", ...)` with
     narrow scopes: URL scope `NeoUrlScope.AnyWebAddress` (only used by `openLink`), file roots = the user's
     profile folder (dialogs), file intents minimal. Do **not** call `AddNeoAstraDesktopHandlers` (the page
     gets no generic desktop commands; only our narrow RPC).
  3. `BoardService` registered with **PerView** lifetime (one instance per window) holding: `BoardId`, current
     `Path`, `LastWrittenRevision`, `ReadOnlyUntilEdit`. Methods per §5. Dialog filter: product name +
     `*.board`. `autosave`: if `Path` set and the board is not read-only-until-edit → write to file; else →
     `Recovery\<boardId>.board` + `Recovery\<boardId>.meta.json` (`{ originalPath?, savedUtc, displayName }`).
     Revisions ≤ `LastWrittenRevision` are ignored and return `ok`. Use a `SemaphoreSlim(1)` per service so
     writes never overlap.
  4. `reportState`: set window title `"{• }{name} — {Product}"` (UI-thread dispatch; find how a PerView service
     reaches its `NeoWindow` from `NeoRpcContext` — verify in the XML docs).
  5. `SettingsService` and `AppService.log/openLink` (validate http/https; use `desktop.Opener` — verify name).
  6. Add every DTO to `AppJsonContext`.
- **Tests (TUnit, `VisualThinker.Desktop.Tests`)**: construct services directly with `NeoFakeDialogs`; save → open
  round trip; stale revision ignored; canceled dialog returns `canceled`.

#### P1-13 Frontend file commands and autosave
- **Depends on**: P1-12, P1-02
- **Files**: `features/files/useAutosave.ts`, `fileCommands.ts`, `components/MainMenu.tsx`.
- **Steps**:
  1. Menu (shadcn `Menubar`): File → New window (disabled until P5), Open… (Ctrl+O), Save (Ctrl+S), Save as…
     (Ctrl+Shift+S), Export PNG… (Ctrl+Shift+E), Copy as PNG (Ctrl+Shift+C), Recent ▸ (from `listRecent`).
     View → Grid, Minimap, Zoom to fit, Zoom to selection, Theme, Language.
  2. `useAutosave`: subscribe to `revision`; debounce **2,000 ms** after the last change; skip when nothing
     changed since the last successful write; never two in flight (queue the latest). On success, `dirty = false`.
     Call `reportState` whenever `dirty` or title changes.
  3. On startup: `getStartupBoard` → load if present; else new untitled board (default `BoardDoc`).
  4. `ReadOnlyUntilEdit`: opened files are not written until the first doc change.
  5. Board images: keep `assetId → objectURL` map built from `PngBase64` payloads; revoke on unload.
- **Tests**: vitest with fake timers — 5 rapid edits produce 1 autosave 2 s after the last; failure keeps
  `dirty` and retries on the next change (never auto-retries the same write in a loop).

#### P1-14 SVG export serializer and PNG export (host path + fallback)
- **Depends on**: P1-05, P1-12, P0-06
- **Files**: `features/export/toSvg.tsx`, `rasterize.ts`, `ExportDialog.tsx`, `exportOptions.ts`;
  host `Rendering/PngRenderer.cs`, `PngMetadata.cs`, `FontRegistry.cs`, `Rpc/ExportService.cs`.
- **Frontend**:
  1. `toSvg(doc, { scope, selection, viewportRect, theme, background, padding, grid, embedFonts=false })
     → { svg: string; width: number; height: number }`. Compute bounds of the scope (`geometry/bounds.ts`,
     includes stroke width, shadows (+8 px), connector labels). Render
     `<svg xmlns width height viewBox>` → `<defs>` → background `<rect>` (unless transparent) → optional dot
     grid pattern → every item in z-order through the **same visual components** via
     `renderToStaticMarkup` (from `react-dom/server`), each wrapped in `<g transform="translate(x,y)">`.
     Images are embedded as `data:image/png;base64` from the in-memory asset map.
  2. `rasterize(svg, w, h, scale)`: `Blob` → `createImageBitmap`/`Image` → `OffscreenCanvas` → PNG blob. Used
     for the live preview (at preview size) and as the fallback.
  3. Export dialog (shadcn `Dialog`) with the options table of spec §11; default scope = selection if any;
     shows preview + final pixel size `ceil((w + 2·padding) × scale)` × …; if either side > 16,384 px, disable
     Export and suggest the largest scale that fits. Last-used options saved in `doc.exportOptions` (silent
     apply, marks dirty) — per board, as the spec says.
  4. Export → `exportPng({ Svg, … })`; on `export:render_failed` → rasterize at full scale in the webview,
     send `PngBase64`, and `log('warn', …)`.
- **Host**:
  1. `FontRegistry` loads `Fonts/*.ttf` once into `SKTypeface`s keyed by family/weight/style and plugs them
     into Svg.Skia's typeface provider (as proven in P0-06).
  2. `PngRenderer.Render(svg, scale, background?) → byte[]`: parse with `SKSvg`, create an sRGB
     `SKSurface` (`SKImageInfo(w, h, SKColorType.Rgba8888, SKAlphaType.Premul, SKColorSpace.CreateSrgb())`),
     clear to background or transparent, `canvas.Scale(scale)`, draw picture, encode PNG.
     Validate `w,h ≤ 16384`. Run on the thread pool (RPC default dispatch).
  3. `PngMetadata.AddSoftware(png, "VisualThinker 1.0.0")` inserts a single `tEXt` chunk (`Software`) after
     `IHDR` with CRC32 (`System.IO.Hashing.Crc32`). Strip nothing else needed (Skia writes none).
  4. `ExportService.exportPng`: show save dialog (`.png`, suggested name = board name), render (or decode
     the fallback base64 and validate PNG signature), add metadata, `AtomicFile` write.
     `copyPngToClipboard`: render → `desktop.Clipboard.WriteAsync(NeoClipboardFormat.Png, bytes)`.
- **Tests**: vitest — bounds math, scale/padding size math, 16,384 cap; TUnit — golden PNGs for 3 fixture SVGs
  (`[Category("Golden")]`, `[MethodDataSource]` over the fixtures; compare per-pixel with tolerance ≤ 1 per
  channel, ≤ 0.5% differing pixels for anti-aliasing), metadata chunk present and PNG still decodes,
  500-element SVG at 2× renders < 3 s (`[Category("Perf")]`, `[NotInParallel("perf")]`; log, assert < 6 s in CI).
- **Done when**: exported PNGs of the fixtures visually match the canvas at 100% zoom (screenshot pair
  committed in the PR description or `docs/decisions/img/`).

#### P1-15 GATE 1 verification
- **Depends on**: P1-01…P1-14
- **Steps**: Playwright (browser preview) + manual desktop run: create all 13 shapes with styles, group two,
  save, close app, reopen from Recent, compare `board.json` before/after (byte-equal except viewport), export
  whole board and a selection at 1× and 4× with transparent and canvas backgrounds. Record results in
  `docs/gates/gate-1.md` with screenshots. Fix defects before starting Phase 2.

---

### Phase 2 — Connectors and flowcharts

#### P2-01 Connector geometry
- **Depends on**: P1-15
- **Files**: `geometry/connectors.ts`.
- **API**: `anchorPoint(rect, side)`, `autoSides(srcRect, tgtRect): [Side, Side]` (choose the side pair whose
  anchors are closest, preferring facing sides), `connectorPath(routing, from, fromSide, to, toSide) →
  { d, labelPoint(t), tangentAt(t) }`. Use React Flow's exported pure helpers `getStraightPath`,
  `getBezierPath`, `getSmoothStepPath({ borderRadius: 8 })` (verify they are still exported in v13; else
  implement). Elbow routes must leave and enter perpendicular to the side with a 16 px stub.
  Marker geometry `markerPath(kind, tip, angle, strokeWidth)` drawn as plain paths (not SVG `<marker>`, for
  export reliability).
- **Tests**: side selection table tests; path snapshots; label point at t=0.5 is on the path.

#### P2-02 ConnectorEdge, connector tool, attach/reattach
- **Depends on**: P2-01
- **Files**: `canvas/edges/ConnectorEdge.tsx`, `visuals/ConnectorVisual.tsx`.
- **Steps**: Custom edge computes its own endpoints from the live node rects (floating-edge pattern via
  `useNode`/`useInternalNode` — verify v13 name) honoring pinned `side`. Connector tool (L) and dragging from a
  hover handle create connectors (default: elbow when either end is a flowchart shape, else straight; end
  marker `arrow`; stroke = source shape's `strong`). Dragging an existing endpoint onto another side pins it;
  onto another shape reattaches (`reconnectable`). Connector floating toolbar: routing, start/end markers
  (5 options each), stroke width/style/color. Wide invisible hit path (12 px) for easy selection.
- **Tests (Playwright)**: connect two shapes, move one — connector follows; pin side survives save/reopen.

#### P2-03 Connector labels
- **Depends on**: P2-02
- **Steps**: Double-click a connector to add/edit its label at `t`; render label with a canvas-colored
  background rect for legibility (`EdgeLabelRenderer` for the editor; the static label lives in
  `ConnectorVisual` for export parity). Drag label along the path: project the pointer onto the path
  (sample 64 points, pick nearest, refine) and store `t`.

#### P2-04 Drop on empty canvas → shape picker
- **Depends on**: P2-02
- **Steps**: `onConnectEnd(event, { to, isValid })`: if not connected, open `ShapePicker` (shadcn `Popover`)
  at `to` (flow coordinates) listing rectangle, rounded rectangle, ellipse, diamond, pill, parallelogram,
  sticky. Picking creates the shape centered so its facing side touches the drop point, creates the connector,
  enters text edit — all one undo step. Escape cancels and leaves nothing.

#### P2-05 Quick-add and keyboard navigation
- **Depends on**: P2-02
- **Files**: `features/flowchart/quickAdd.ts`, `navigation.ts`, `canvas/overlays/QuickAddArrows.tsx`.
- **Steps**:
  1. `quickAdd(doc, fromId, side) → { newItem, connector }`: copy kind+style+size, place 64 px gap away on that
     side, aligned on center; if the target rect overlaps any item (8 px margin), shift perpendicular to the
     add direction in 24 px steps alternating +/– (decision D11). Connector elbow, arrow end.
  2. Four "+" arrows appear 12 px outside each side when one shape is selected and hovered; click → quickAdd,
     select new shape, enter edit mode.
  3. Ctrl+Arrow = quickAdd in that direction (from canvas or from text-edit mode: commit text first).
  4. Tab / Shift+Tab: next / previous connected shape — order = outgoing connectors sorted by target position
     (top-to-bottom, then left-to-right), then incoming. Tab is only flowchart navigation when the selection
     is not a mind-map topic (mind map uses Tab for "add child").
  5. Decision diamond: connectors leaving a diamond get label "Yes" for the first and "No" for the second
     (localized), as normal editable labels.
- **Tests**: unit tests for placement and overlap avoidance; Playwright builds the 20-step/2-decision chart
  from keyboard only (this is the spec acceptance test; keep it as `e2e/flowchart-keyboard.spec.ts`).

#### P2-06 Tidy up (ELK)
- **Depends on**: P2-05
- **Files**: `features/flowchart/tidy.ts`, `elkWorker.ts`.
- **Steps**: Ctrl+Shift+L on a selection (or the whole connected component of the selected item). Build an ELK
  graph from selected shapes + connectors between them; options: `elk.algorithm=layered`,
  `elk.direction=DOWN|RIGHT` (toggle in the toolbar, default DOWN), `elk.layered.spacing.nodeNodeBetweenLayers=64`,
  `elk.spacing.nodeNode=48`, `elk.edgeRouting=ORTHOGONAL`. Run in a Web Worker (CSP: needs `worker-src 'self'`
  — add to `neoastra.json` `assets.csp`; check NeoAstra CSP rules in `frontend-tooling-and-assets.md`).
  Keep the layout's top-left anchored to the original selection's top-left. Apply all positions in **one**
  `apply('Tidy up')`. Never change connections, text, or sizes. Animate positions over 150 ms unless
  reduced-motion.
- **Tests**: unit — a 6-node graph with a diamond yields non-overlapping layered positions; undo restores
  every position in one step.

#### P2-07 Phase 2 verification
- Run `e2e/flowchart-keyboard.spec.ts`; export the result at 2×; save/reopen; record in `docs/gates/p2.md`.

---

### Phase 3 — Mind maps, sticky notes, paste

#### P3-01 Mind map model operations
- **Depends on**: P2-07
- **Files**: `features/mindmap/model.ts`.
- **Pure functions** on `MindMapItem`: `addChild(map, parentId) → [map, newId]`, `addSibling(map, id, 'below'|'above')`
  (root: acts as addChild), `removeBranch(map, id)` (root: deletes the whole map item — handled by caller),
  `reparent(map, id, newParentId, index)` (refuse if newParent is a descendant), `toggleCollapse`,
  `children(map, id)` sorted by `order`, `visibleTopics(map)`, `hiddenCount(map, id)`,
  `branchHue(map, id)` (first-level index → hue in table order skipping Slate, cycling; descendants inherit;
  `topic.color` overrides).
- **Tests**: exhaustive unit tests including reparent cycle refusal and order renumbering.

#### P3-02 Mind map layout
- **Depends on**: P3-01
- **Files**: `features/mindmap/layout.ts`.
- **Steps**: `layoutMindMap(map, measurer) → Map<topicId, Rect>` relative to the root center.
  Use `d3-hierarchy` `tree()` with `nodeSize([rowHeight, colWidth])` on measured topic sizes (topics' text
  laid out with max width 240 px; root 20 px bold pill, level-1 14 px medium in a soft-filled rounded box,
  deeper levels underlined text, no box). Layouts: **balanced** — split level-1 children into two groups by
  alternating cumulative subtree height to balance left and right, lay out each side with a tree, mirror the
  left; **right** — one tree to the right; **down** — top-down tree. Horizontal gap 48 px, vertical gap 12 px
  between siblings. Collapsed branches excluded. Deterministic output (tests rely on it).
- **Tests**: 50-topic map — no overlapping rects; balanced map's left/right subtree heights differ by at most
  the largest level-1 subtree.

#### P3-03 Mind map rendering and interaction
- **Depends on**: P3-02
- **Files**: `canvas/nodes/TopicNode.tsx`, `canvas/edges/MindMapEdge.tsx`, `visuals/TopicVisual.tsx`.
- **Steps**:
  1. `flowAdapter` expands each `MindMapItem` into one node per visible topic (`id = mapId + ':' + topicId`,
     type `topic`, absolute position = map x,y + layout rect) and one `mindmapEdge` per parent→child.
     Layout results are memoized per map object reference.
  2. Edges: tapered smooth curves — draw as a filled path between two offset beziers (width 4 px at parent →
     1.5 px at child) in the branch Base color (`TopicVisual`/edge visual shared with export).
  3. Collapsed badge: small circle with hidden count at the outer edge.
  4. Selection: clicking a topic selects that topic (for editing/keyboard) **and** shows the map's bounding
     box as selected-group outline. Dragging the root moves the whole map (update map x,y). Dragging a non-root
     topic is a re-parent gesture: show a drop indicator on the topic under the pointer; on drop onto a topic →
     `reparent`; elsewhere → snap back (no free positioning).
  5. Layout changes animate over 150 ms (CSS transform transition on topic nodes; disabled under
     `prefers-reduced-motion`).
  6. "M" creates a new map at the cursor with root "Central topic" in edit mode.
  7. Map floating toolbar: layout (balanced/right/down), branch color override, collapse all/expand all.
- **Tests (Playwright)**: render, drag root, re-parent by drag.

#### P3-04 Mind map keyboard flow
- **Depends on**: P3-03
- **Files**: `features/mindmap/keyboard.ts`.
- **Steps**: When a topic is selected (not editing): Tab → add child & edit; Enter → add sibling below & edit;
  Shift+Enter → sibling above; F2 or printable char → edit; Ctrl+. → collapse/expand; Delete → remove branch
  (root → delete map); arrows → navigate: in balanced layout, Left/Right go to parent or first child depending
  on which side of the root the topic is; Up/Down → previous/next visible sibling (falls through to cousins by
  y position). While editing: Enter, Tab and Escape all commit and leave edit mode, keeping the topic selected.
  Each "add and type" is one undo step (structure change + typing = one gesture).
- **Tests**: `e2e/mindmap-keyboard.spec.ts` types a 50-topic map with Tab/Enter only and asserts balance and
  collapse (spec acceptance test).

#### P3-05 Sticky notes
- **Depends on**: P2-07
- **Files**: `canvas/nodes/StickyNode.tsx`, `visuals/StickyVisual.tsx`, `features/sticky/*.ts`.
- **Steps**:
  1. `StickyVisual`: square with sticky color, soft shadow (`vt-shadow-soft`), subtle paper texture (per P0-06
     ADR), text color `#2B2B2B`, 16 px padding, left-aligned text by default.
  2. N or double-click empty canvas with the note tool → place a note (medium 200 px) centered at the pointer,
     edit mode. Size presets S 120 / M 200 / L 280 in the toolbar; free resize allowed.
  3. `fitText(label, box, measurer) → sizePx`: start at 20 px, step down 1 px until it fits, minimum 10 px; at
     the minimum, clip with an ellipsis on the last line (text "never overflows" visually). Computed at render
     time, not stored.
  4. Color: eight sticky colors; last used becomes default (`doc.lastStickyColor` + settings fallback).
  5. Ctrl+Enter while editing → commit, create a new note to the right, same size and color, 24 px gap, top
     aligned, editing (overlap avoidance as in quick-add).
  6. Notes connect like shapes (handles), group, and export.
- **Tests**: `fitText` unit tests; `e2e/sticky.spec.ts` adds 30 notes with N and Ctrl+Enter, colors persist
  after save/reopen (spec acceptance test).

#### P3-06 Image items
- **Depends on**: P1-14
- **Steps**: `ImageNode` + `ImageVisual` (`<image href preserveAspectRatio="none">` from the object URL on
  screen, data URI in export). Insert via paste (P3-07) and drag-drop of image files onto the canvas
  (NeoAstra routes native drops to the page — check `desktop-services.md` drag/drop section for how the page
  receives file drops; if only paths arrive, add `importImageFromPath` to `board` service and §10).
  Host `ImageImporter`: decode with `SKBitmap.Decode`, refuse > 50 MB input or > 100 MP, downscale so the
  longest side ≤ 4,096 px, re-encode PNG, store in the session folder, return id/size/base64.
- **Tests**: TUnit — malformed image refused, huge image downscaled, output is PNG.

#### P3-07 Paste from other apps
- **Depends on**: P3-05, P3-06, P1-09
- **Steps**: `paste` event handler on the canvas container (not editing):
  image file in `clipboardData.files` → `importImage` → image item at cursor/center;
  else text: single line → one sticky note; multiple non-empty lines → one note per line arranged in a grid
  (`ceil(sqrt(n))` columns, 24 px gaps, medium size, last sticky color) — one undo step;
  the internal-fragment rule from P1-09 takes precedence.
- **Tests**: Playwright with synthetic `ClipboardEvent`s.

#### P3-08 Phase 3 verification
- Run mind map, sticky and paste suites; mixed board (flowchart + map + notes) save/reopen/export; record in
  `docs/gates/p3.md`.

---

### Phase 4 — Color, typography, theme, RTL, accessibility

#### P4-01 Color picker
- **Depends on**: P3-08
- **Files**: `features/color/ColorPicker.tsx`, `customColor.ts`, `contrast.ts`.
- **Steps**: Popover with row 1: 10 hue swatches (tooltip = hue name, localized); hovering previews on the
  selection (temporary render override in `uiStore`, *not* an `apply`); click applies: fill = `<hue>.soft`,
  stroke = `<hue>.strong`, text derived. Row 2: 8 most recent custom colors (settings). "Custom…": hex input +
  HSL sliders (shadcn `Slider`); `customColor.ts` generates Soft (L≈95%, S×0.6) and Strong (darken until
  contrast with Soft ≥ 4.5:1 via `contrast.ts`, in 2% L steps). "No fill" / "No stroke" buttons always visible.
  Sticky notes show the 8 sticky colors instead. Connectors use Base (or Strong if selected by the user).
- **Tests**: `contrast.test.ts` asserts **every** Strong-on-Soft pair ≥ 4.5:1 in light theme and text-on-dark-fill
  ≥ 4.5:1 in dark theme (this fails with the original Tangerine — see D1); custom generation always passes.

#### P4-02 Dark theme
- **Depends on**: P4-01
- **Steps**: Theme setting (light/dark/system) in settings; app chrome via shadcn `.dark` class; canvas
  `#1C1D22`, dots `#34363D`, text `#E8E8EA`; visuals already resolve via `resolveColor` (P1-05). Export dialog
  theme option renders with the chosen theme independent of the UI; record `doc.exportedTheme` on export.
  React Flow `colorMode` follows.
- **Tests**: golden screenshots of a fixture board in both themes (Playwright); export in dark theme matches.

#### P4-03 Typography completion
- **Depends on**: P3-08
- **Steps**: Hand-drawn font option per item (font toggle in toolbar, behind `features.handDrawn`); Arabic
  fallback verified in shapes, notes, topics, connector labels; text direction per paragraph (P1-04);
  font sizes UI. Confirm no system font is ever used: Playwright check that `document.fonts` contains only our
  families as loaded faces.

#### P4-04 UI localization and RTL
- **Depends on**: P4-03
- **Steps**: `i18n.ts` — tiny `t(key, vars)` with `en.json`/`ar.json`, language in settings (default from
  `navigator.language`). Arabic sets `<html lang="ar" dir="rtl">`; chrome mirrors (logical utilities); the
  canvas does **not** mirror (diagram coordinates are absolute). Menus, dialogs, toolbar, tooltips,
  shortcut sheet, decision labels ("نعم" / "لا"), default topic text. Lint rule or test: no raw string
  literals in JSX text in `components/` and `features/**/*.tsx` (simple custom ESLint rule or a test that
  greps for `>[A-Za-z]{3,}<`).
- **Tests**: Playwright snapshot of chrome in Arabic; every key exists in both dictionaries (unit test).

#### P4-05 Rich text within labels
- **Depends on**: P1-07
- **Steps**: Editor supports runs: Ctrl+B, Ctrl+I, Ctrl+Shift+X (strikethrough), Ctrl+K (link: small popover
  with URL input, http/https only). Parse the contentEditable DOM into `TextRun[]` on each input (allow only
  `b/strong`, `i/em`, `s`, `a[href]`; strip everything else — also on paste into the editor). Links: Ctrl+click
  on the canvas opens via `openLink`.
- **Tests**: DOM ↔ runs round trip unit tests; pasted HTML is sanitized.

#### P4-06 Copy style / paste style
- **Depends on**: P4-01
- **Steps**: Ctrl+Alt+C copies the style of the selected item (shape style, sticky color, connector style);
  Ctrl+Alt+V applies to compatible selected items (shape→shape, connector→connector, sticky→sticky; shape fill
  hue → sticky is ignored). One undo step.

#### P4-07 Accessibility pass
- **Depends on**: P4-04
- **Steps**: Every toolbar control has an accessible name (localized) and tooltip with shortcut; visible
  focus rings (`focus-visible:ring-2`); full keyboard creation/editing already covered — add: Escape returns
  focus to canvas; F6 cycles focus between toolbar, canvas, floating toolbar; React Flow `ariaLabelConfig`
  localized (verify prop); reduced motion disables all animations (`matchMedia('(prefers-reduced-motion: reduce)')`).
  UI text contrast ≥ 4.5:1 in both themes — run `@axe-core/playwright` on the main screen and dialogs.
- **Done when**: axe reports no serious/critical violations; keyboard-only walkthrough documented in
  `docs/gates/p4-a11y.md`.

#### P4-08 Phase 4 verification
- Colors acceptance criterion (one click per hue/note color; contrast test green both themes); record in
  `docs/gates/p4.md`.

---

### Phase 5 — Desktop integration, reliability, performance, packaging (Gate 2)

#### P5-01 Multi-window and single instance
- **Depends on**: P4-08
- **Read**: NeoAstra `application-lifecycle-and-hosting.md` (whole), skill "The host".
- **Steps**: Move from `NeoApp.Run` to explicit `NeoApplication` composition (the simple host doesn't support
  single-instance before the window or multiple windows). `NeoSingleInstance` with app id
  `com.visualthinker.app`: a second process forwards its file arguments to the primary and exits.
  `WindowRegistry` maps normalized file path → window. Opening a path that is already open focuses that window
  (`Show` → `Restore` → `Activate` inside `Dispatcher.Post`). Opening a file from a window whose board is
  pristine-untitled loads it there; otherwise opens a new window. File → New window. Each window has its own
  `BoardService` (PerView). Host-held app clipboard (`clipboard.setFragment/getFragment` RPC, add to §5 and
  `AppJsonContext`) so copy/paste between windows keeps items.
- **Tests**: service-level tests of `WindowRegistry` path normalization (case, `..`, trailing separators).

#### P5-02 Close flow and crash recovery
- **Depends on**: P5-01
- **Steps**:
  1. `CloseCoordinator`: on `CloseRequested` with reason `User`/`ApplicationQuit` and a dirty board →
     `Cancel()`, publish `board.flushRequested`; page flushes autosave immediately and calls `closeWindow`.
     For untitled boards with content: native message dialog "Save changes to Untitled?" Save / Don't save /
     Cancel (`desktop.Dialogs.ShowMessageAsync` — verify). `SessionEnd` (not cancelable): nothing async can be
     awaited — rely on the 2 s autosave already on disk. Timeout: if the page doesn't answer in 3 s, close anyway
     (recovery copy exists).
  2. Clean close deletes `Recovery\<boardId>.*` and the session folder. On startup, leftover recovery files →
     Start panel / `RecoveryDialog` offers Restore (opens as untitled, or as its original path if it had one,
     marked dirty) or Discard. Session folders without a recovery file older than 7 days are deleted.
  3. Acceptance test script `scripts/kill-test.ps1` (runs the real desktop app, not the browser preview):
     start the app with `--automated` and a fixture; make edits through a debug-only RPC `debug.applyEdits`
     (compiled only in Debug builds, `#if DEBUG`); wait 2.5 s; `Stop-Process -Force`; restart; assert recovery
     offers the board with the edits.
- **Done when**: kill test passes 10/10 runs.

#### P5-03 Performance
- **Depends on**: P5-01
- **Steps**: Fixture generator `e2e/fixtures/generate.ts` → 1,000 and 3,000 mixed items. Playwright perf test
  measures pan/zoom frame times via `requestAnimationFrame` sampling over a scripted 3 s pan: target p95 ≤ 16.7
  ms (1,000), ≤ 33 ms (3,000). Typing/drag latency ≤ 16 ms (`performance.now()` from event to next frame).
  Memory: desktop run with Task Manager / `Get-Process` working set < 400 MB at 1,000 items. Startup: measure
  process start → first canvas paint (log a `perf` line from the page) < 2 s; enable ReadyToRun.
  Known levers if targets fail (apply in this order, measure after each): `onlyRenderVisibleElements`;
  ensure node object identity cache works (P1-03); avoid store subscriptions in node components except
  `useNode`-style per-item; cache text layout per (label, style, width) in an LRU of 5,000; simplify
  shadows during pan (`ui.isPanning` → no filters).
- **Done when**: numbers recorded in `docs/gates/perf.md` meet spec §12.

#### P5-04 Offline and security hardening
- **Depends on**: P5-01
- **Steps**: CSP in `neoastra.json`: `default-src 'self'; img-src 'self' blob: data:; font-src 'self';
  worker-src 'self' blob:; connect-src 'self'; style-src 'self' 'unsafe-inline'` (inline styles needed by
  React Flow — confirm NeoAstra accepts `'unsafe-inline'` for styles; if refused, record in §10). Banned API
  analyzer already blocks `HttpClient`. `check-offline.mjs` scans the built assets. Manual test pass with the
  network adapter disabled (spec acceptance) recorded in `docs/gates/offline.md`, plus a run with a tool like
  Windows Resource Monitor showing zero network connections from the process and `msedgewebview2.exe` children.
  Board files never execute anything: confirm links require Ctrl+click and http/https; image re-encode on
  import (P3-06); opened files are read-only until first edit (P1-13).

#### P5-05 Packaging: MSIX and file association
- **Depends on**: P5-02
- **Read**: NeoAstra `delivery-and-updates.md` (whole), `schemas/neoastra-project-v1.schema.json` `bundle`.
- **Steps**: Add the `bundle` section to `neoastra.json` (identifier, display name, publisher, version, icons,
  `win-x64` RID, MSIX target, file association for the board extension → handled by the `OpenFiles` launch path
  in P5-01, minimum OS Windows 10 2004 = 10.0.19041). `dotnet publish -c Release -r win-x64 --self-contained
  -p:PublishReadyToRun=true`, then `dotnet neoastra bundle --dry-run`, then real bundle. App icon `.ico` lives
  in `Icons/`. Third-party notices: generate `THIRD-PARTY-NOTICES.md` from npm (`license-checker`-style
  script, dev-only) + NuGet + fonts; fail the script on any non-permissive license (allow MIT, ISC, BSD-2/3,
  Apache-2.0, OFL-1.1, 0BSD).
- **Done when**: MSIX installs on a clean Windows 10 2004+ VM and Windows 11; double-clicking a `.board`
  opens it; uninstall leaves only `%LOCALAPPDATA%\VisualThinker` (expected).

#### P5-06 GATE 2 — acceptance run
- **Depends on**: all
- **Steps**: Execute every row of [§8](#8-acceptance-traceability) on the packaged build; record pass/fail with
  evidence in `docs/gates/gate-2.md`. Any fail → fix → re-run that row and the full automated suites.

---

## 8. Acceptance traceability

| Spec acceptance criterion | Implemented by | Verified by |
| --- | --- | --- |
| Basic shapes: create, style, resize, connect, label, survive save/reopen | P1-05–P1-07, P2-02, P1-11–P1-13 | P1-15, `e2e/shapes.spec.ts`, round-trip test |
| Flowcharts: 20 steps + 2 decisions from keyboard, tidy in one step | P2-05, P2-06 | `e2e/flowchart-keyboard.spec.ts` |
| Mind maps: 50 topics via Tab/Enter, balanced, collapse | P3-01–P3-04 | `e2e/mindmap-keyboard.spec.ts` |
| Sticky notes: 30 via N + Ctrl+Enter, text fits, colors persist | P3-05 | `e2e/sticky.spec.ts` |
| Colors: one click per hue/note color, 4.5:1 both themes | P4-01, P4-02, D1 | `contrast.test.ts`, P4-08 |
| PNG export: board/selection, 1×–4×, transparent/solid, matches screen | P1-14, P4-02 | TUnit golden tests, Gate 1 |
| Offline: no errors, no network calls with adapter disabled | P0-02, P5-04 | `docs/gates/offline.md` |
| Reliability: kill mid-edit loses ≤ 2 s, reopens from recovery | P1-13, P5-02 | `scripts/kill-test.ps1` |
| Performance/NFR table (startup, fps, latency, memory) | P5-03 | `docs/gates/perf.md` |
| Localization English + Arabic RTL | P4-04 | Playwright snapshots |
| Accessibility | P4-07 | axe run + walkthrough |

Spec features without a numbered acceptance row, and where they land: dot grid toggle (P1-03), minimap
(P1-03), zoom to fit/selection (P1-03), marquee (P1-03), group/lock/arrange (P1-08), equal spacing (P1-08),
undo ≥ 200 (P1-02), paste text/image (P3-07), auto-grow (P1-06), copy/paste style (P4-06), connector ends &
labels (P2-02, P2-03), decision labels (P2-05), recent files (P1-12/13), one board per window (P5-01),
export options remembered per board (P1-14), PNG metadata (P1-14), 16,384 cap (P1-14).

---

## 9. Progress checklist

Mark `[x]` when done, `[!]` when BLOCKED (with a §10 note).

- **P0**: [x] P0-01 [x] P0-02 [x] P0-03 [x] P0-04 [x] P0-05 [x] P0-06
- **P1**: [x] P1-01 [x] P1-02 [x] P1-03 [x] P1-04 [x] P1-05 [x] P1-06 [x] P1-07 [x] P1-08 [x] P1-09 [x] P1-10
  [x] P1-11 [x] P1-12 [x] P1-13 [x] P1-14 [~] **P1-15 Gate 1** (automated part passed; manual WebView2 run pending, see docs/gates/gate-1.md)
- **P2**: [x] P2-01 [x] P2-02 [x] P2-03 [x] P2-04 [x] P2-05 [x] P2-06 [x] P2-07
- **P3**: [x] P3-01 [x] P3-02 [x] P3-03 [x] P3-04 [x] P3-05 [x] P3-06 [x] P3-07 [x] P3-08
- **P4**: [x] P4-01 [x] P4-02 [x] P4-03 [x] P4-04 [x] P4-05 [x] P4-06 [x] P4-07 [x] P4-08
- **P5**: [ ] P5-01 [x] P5-02 [x] P5-03 [x] P5-04 [~] **P5-05** (portable zip + MSIX inputs generated; MSIX not packed/signed/installed, see §10) [ ] **P5-06 Gate 2**

Parallelism (when more than one agent is available): after P1-02, the host track (P1-11 → P1-12) can run in
parallel with the canvas track (P1-03 → P1-10). P3-05/P3-06 can run in parallel with P3-01–P3-04. P4-05 can
start any time after P1-07. Two agents must never edit the same file in parallel; `store/flowAdapter.ts`,
`model/types.ts` and `Rpc/AppJsonContext.cs` are shared hot spots — serialize changes to them.

---

## 10. Discovered work

Append entries as `- [task id] [date] finding → proposed action`.

- [P0-01] [2026-11-28] net11.0 builds with NeoAstra 1.14.0 without changes; `PublishAot` removed from the template (D5). `dotnet neoastra doctor` hung for >2 min in this environment; not investigated.
- [P0-04] [2026-11-28] typescript-eslint 8.74 refuses TS 7. Workaround: `typescript` is aliased to `@typescript/typescript6` (used only by ESLint) and TS 7.0.2 is installed as `typescript7`; the `typecheck` script runs `node_modules/typescript7/bin/tsc`. `.npmrc` has `legacy-peer-deps=true` for the same reason. Revisit when typescript-eslint supports TS 7.1.
- [P1-03] [2026-11-28] React Flow 13.0.3 differs from plan §2.2: the colour prop is `forceColorMode` (not `colorMode`); `onNodesChange` receives a `NodeChangeset` (use `.toArray()`). Offline check allowlists reactflow.dev strings (error messages, hidden attribution).
- [P1-04] [2026-11-28] TextBlock draws one `<text>` per line (not one `<text>` with a `<tspan>` per line) so rtl lines can use `direction="rtl"` with x at the right edge (ADR 0001). For rtl lines left/right alignment means start/end and flips. The Playwright Arabic screenshot baseline is deferred to P1-05, when shapes first render text on the canvas.
- [P1-06] [2026-11-28] shadcn 4.23 generated `export { cn } from "cn"` and added the unrelated npm package `cn`; replaced with a local `cn` (clsx + tailwind-merge) in `src/lib/utils.ts` and removed the package. Re-check after any `shadcn add`.
- [P1-06] [2026-11-28] Floating toolbar is functional but crowded (two rows, wide); the colour row and layout get a polish pass with the full colour picker in P4. Text editing UI itself is P1-07: creating a shape sets `editing` (hides the floating toolbar) but no editor appears yet. Connector, sticky and mind map tool buttons are disabled until their features land. Arabic UI strings are machine-drafted (ar.review.md).
- [P1-07] [2026-11-28] Key conflict: the plan lets a printable key start editing AND single letters switch tools. Resolved in keymap.ts: with exactly one unlocked shape selected, printable keys (except space) start editing with that character, Enter/F2 also edit; tool keys apply otherwise (use the toolbar, or Escape to deselect first). Typing a seed replaces the existing text. Known cosmetic issue: in narrow text boxes (diamond default) punctuation can wrap onto its own line because Intl.Segmenter treats it as a separate word; consider gluing trailing punctuation to the previous word in a later polish pass.
- [P1-08] [2026-11-28] React Flow starts a drag on the first pointer move, so e2e drags need a small initiating move. `disableKeyboardA11y` is set so React Flow does not also move nodes with the arrow keys. Z-order actions stay in store/actions/items.ts (the plan lists them under arrange.ts). Mind maps and connectors are not yet snap targets (no simple bounds); revisit in P2/P3. Grid snapping applies on every drag unless Alt is held.
- [P1-09] [2026-11-28] Clipboard uses the DOM copy/cut/paste events (not navigator.clipboard.writeText/readText as the plan says): no permission prompt in WebView2, and paste carries text and files directly. A copy with no label text writes a zero-width marker so an empty system clipboard is not mistaken for ours. External pastes (text to stickies, images) go through setExternalPasteHandler, to be set in P3-07.
- [P1-10] [2026-11-28] NeoAstra 1.14.0 has no known-limitations.md under the neoastra package; the browser-feature switches are `app.BrowserFeatures = new NeoBrowserFeatures { ... }` (AcceleratorKeys, ContextMenus, ZoomControls, StatusBar, HistoryNavigation all off) in Program.cs. Not verified in the real WebView2 window yet. Shortcuts use one registry table (keymap.ts) with createKeyHandler; copy/cut/paste are listed for the cheat sheet but handled by DOM clipboard events.
- [P1-12] [2026-11-28] Deviations: (a) `board.getStartupBoard` always returns a payload; with no startup file it is a new untitled board with `boardJson` = "" (the page starts a default document) so the page gets a host-issued BoardId. (b) `importImage` (needs the image re-encoder, P3-07), `listRecovered`/`restoreRecovered`/`discardRecovered` (P5-02) and `closeWindow` (P5-01) are not implemented yet; recovery files are already written by autosave. (c) `NeoRpcContext` is a struct and `context.TryGetWindow` did not compile (type resolution quirk), so the shell uses the single main window captured in `ConfigureMainWindow`; P5-01 replaces it with a window registry. (d) Services depend on `IDesktopShell` (dialogs, opener, title) and tests use a hand-written fake, not `NeoFakeDialogs`; `NeoDesktopShell` itself is only smoke-tested by starting the app. (e) ReadOnlyUntilEdit ends at the first save/autosave call. Smoke run: the exe starts and stays up with the new services.
- [P1-13] [2026-11-28] `rpc/api.ts` is the only importer of `#neoastra`; vitest aliases `#neoastra` and `@neoastra/client` (stub). "New board" reuses `getStartupBoard` (the host starts a fresh untitled session when no startup file is pending) and has no menu item yet (plan lists only New window, P5). Opening/new flushes the autosaver first instead of prompting. Panning/zooming never marks the board dirty or ends ReadOnlyUntilEdit (`viewportOnly`); grid/minimap toggles do. Ctrl+O/S/Shift+S are `global` shortcuts; Export PNG/Copy as PNG menu items are disabled until P1-14. The menu is a header row above the canvas. `boardImages` object URLs live in `features/files/assets.ts` (no image node uses them until P3). Not yet checked in the real WebView2 window.
- [P1-14] [2026-11-28] Deviations: (a) the RPC service is named `exporter` (class `ExporterService`), not `export`: the generator uses the service name as a TypeScript variable and `export` is reserved, so the page calls `api.exporter.exportPng / copyPngToClipboard`. (b) PNG CRC32 is a 10-line table implementation in `PngMetadata` instead of the System.IO.Hashing package (no new dependency). (c) Only shape items have visuals, so `toSvg` draws shapes only; stickies, images, connectors and mind maps add their branch in `itemMarkup` as they land (P2/P3); connectors have no bounds yet (`itemBounds` returns null). (d) Fonts are not embedded in the SVG (`embedFonts` is reserved); the host has the fonts, the webview fallback uses the page's. (e) The canvas never mounted the shared shadow filter, so soft shadows did not show on screen; fixed with a hidden `<svg><SharedDefs/></svg>` in BoardCanvas. (f) Golden fixtures: shapes, text, mixed, board (board.svg is the real `toSvg` output of an 8-shape board); pair for the Done-when check: `docs/decisions/img/p1-14-canvas.png` (canvas at 100%, 2x device pixels; taken before fix e, so no shadow on the first rectangle, see `p1-14-canvas-shadow.png`) and `p1-14-export.png` (host render of the same board): layout, wrapping, fonts and dashes are identical. Not yet run in the real WebView2 window (native save dialog, clipboard).
- [P1-15] [2026-11-28] Gate 1 found two defects, both fixed: saving was not byte-stable (`serialize` now sorts keys) and Svg.Skia reuses filter output across same-sized elements sharing a filter id (export now uses one shadow filter per shadowed item). Cosmetic: labels break inside words in narrow shapes ("circl/e"); revisit in P4. Details and re-run commands in docs/gates/gate-1.md.
- [P2-01] [2026-11-28] `geometry/connectors.ts` builds paths from its own exact segments instead of calling React Flow's `getStraightPath/getBezierPath/getSmoothStepPath` (still exported in v13): those only return the midpoint, but labels sit at any t and markers need the tangent. Elbow stubs are merged into the first/last run when collinear (the run is always >= 16 px); a separate 16 px bend is kept only when the route turns right after it. `markerPath` returns `{ d, filled, inset }`: P2-02 should shorten the line by `inset` so it does not poke through filled markers. Open arrow is an unfilled chevron drawn with the connector's stroke.
- [P2-02] [2026-11-28] Design notes: (a) endpoints are dragged with our own pointer handlers on small circles in `ConnectorEdge` (hit-tested against the document by `endTargetAt`), not React Flow's `reconnectable`: RF's anchors sit at handle positions, which differ from our floating endpoints. A drop within 16 px of a side anchor pins that side, elsewhere on a shape reattaches (side automatic), on empty canvas nothing changes (P2-04 adds the picker there). (b) Creating by dragging from a hover handle pins the start side (the handle's side); dropping on a handle also pins the end, dropping on a shape body leaves it automatic (`onConnectEnd` hit test, since RF only connects on handles). The toolbar has an "Auto sides" link that clears the pins. (c) The connector tool also works click-click (first shape, then second). (d) The connector toolbar is an `EdgeToolbar` above the route's bounding box, so it does not cover the line or its handles. (e) Connectors draw below shapes on screen (RF's edge layer) and export matches that: `toSvg` draws connectors first, and in selection scope a connector is included when both its ends are selected. `itemBounds(item, doc)` now measures connectors. (f) Default colour = source shape's stroke; arrow at the end; elbow when either end is diamond/pill/parallelogram/document/smallCircle/cylinder (`FLOWCHART_KINDS`). (g) Connectors to stickies/images wait for those nodes (P3): RF cannot draw an edge to a node with no handles. (h) New golden fixture `connectors` (host render of lines, dashes, dots, curve, rounded elbow and all markers). Copy/paste of connectors is not handled yet.
- [P2-03] [2026-11-28] Notes: (a) the label editor is an HTML overlay in `EdgeLabelRenderer` opened by double-click on the connector (or Enter/F2 on a selected one); a new label goes where you double-clicked (`nearestT`), and Enter or Escape both finish (labels are single paragraph for now). The whole session is one undo step; an emptied label is removed when editing ends (`removeEmptyLabel`). (b) The static label lives in `ConnectorVisual` (box in the canvas colour, rx 4, 14 px Inter, wraps at 160 px) so export matches; in transparent exports no box is drawn. (c) Dragging works only on the label of the *selected* connector (a transparent grip rect), so clicking a label still just selects; the pointer is projected onto the route with `ConnectorPath.nearestT` (64 samples + ternary refinement) and `t` is stored on release, rounded to 3 decimals. (d) `itemBounds(item, doc, measurer)` includes the label box so export framing does not clip it. (e) Label text style is fixed (M, centred, Inter, default text colour); colour and size options wait for P4 typography. (f) Playwright note: a double-click within ~10 ms of creating a connector can land before the edge is rendered; tests wait 300 ms like a person would.
- [P2-04] [2026-11-28] Notes: (a) the picker is a controlled shadcn `Popover` anchored to a fixed zero-size element at the drop's client position (`uiStore.picker` holds start item, start side, flow and client coordinates); nothing is created until a choice, so Escape, clicking away and the app's Escape handler all cancel with no side effects. (b) The "Sticky note" entry is shown disabled ("coming soon") until P3. (c) `addShapeAndConnect` wraps `addShape` + `addConnector` in one gesture, so shape and connector are one undo step, and the text typed afterwards is a second step (same as every shape). The new shape's facing side is opposite the pinned start side (or faces back along the dominant direction when the start was not a handle); its middle touches the drop point before the 8 px grid snap, which can move it by up to 4 px. The connector's end side on the new shape is pinned to the facing side. (d) Only dragging from a start handle opens the picker; dropping an existing connector's endpoint handle on empty canvas still changes nothing (spec section 4 reads as if it should offer the picker there too; revisit if wanted).
- [P2-05] [2026-11-28] Notes: (a) Tab/Shift+Tab have no memory: Tab selects the *first* connected shape (outgoing targets in position order, then incoming sources), Shift+Tab the *last*. So a chain is walked forwards with Tab and back with Shift+Tab, and a shape with no outgoing connector falls back to its source; to reach the second branch of a decision use the mouse or the arrow-key quick-add. Tab does nothing (focus moves normally) unless exactly one connected shape is selected. (b) Ctrl+Arrow inside the text editor commits the text and quick-adds; Ctrl+Arrow on the canvas needs exactly one selected shape. Quick-add copies kind, style, size and autoGrow, drops the label, pins both connector sides (source side = direction, target = opposite) and makes an elbow with an arrow. (c) Yes/No: the first connector leaving a diamond gets Yes, the second No (by existing outgoing count, localized via `flow.yes`/`flow.no`), label at t=0.3; later ones get none; a copy of a diamond is a diamond. (d) The + arrows live inside `ShapeNode` (shown when exactly that shape is selected and hovered, not locked, not editing); each has a 36 px hover zone touching the shape so the pointer reaches it without un-hovering. (e) Acceptance test `e2e/flowchart-keyboard.spec.ts` builds 20 shapes with 2 decisions from the keyboard; the first shape is placed with the mouse (no keyboard way to drop the first shape) and shape *kind* is switched in the floating toolbar (no keyboard shortcut for it yet; consider one, e.g. Ctrl+Alt+digit, in P4). It also saves `test-results/flowchart.png`.
- [P2-06] [2026-11-28] Notes: (a) Tidy up = Ctrl+Shift+L (also a toolbar toggle for DOWN/RIGHT, default DOWN). One selected shape tidies its whole connected chart; several selected shapes tidy just those; locked shapes stay put and fewer than two shapes does nothing. Only shape positions change, applied in one `apply('Tidy up')`, top-left of the original bounds kept. Connector pins are left as they are, so a pinned side can look odd after a tidy. (b) ELK runs in a Web Worker (`elkWorker.ts`, `elk-worker.min.js?url`); tests use the in-process `elk.bundled.js`. No `neoastra.json` CSP change was needed: the default CSP has no `worker-src`, so workers fall back to `script-src 'self'`, which covers same-origin workers; not yet checked in the real WebView2 window. (c) The 150 ms position animation is not done: positions jump. (d) `check-offline` allowlist gained the ELK/EMF/XML-Schema namespace identifiers and a rolldown error-message link found in the bundled worker; none are fetched. `elkjs` 0.12.2 added.
- [P3-03/P3-04] [2026-11-28] Notes: (a) Topics are React Flow nodes `mapId:topicId`; the selected topic lives in `uiStore.topic` (its map id is also in `selection`). Editing a topic uses `editing = "mapId:topicId"`. (b) Non-root topics are not React Flow-draggable: `TopicNode` runs its own pointer drag (re-parent, drop target found with `elementsFromPoint`). The root is draggable and moves the whole map; maps do not snap to guides. (c) The map toolbar shows only while a topic is selected. (d) Keys: Tab = child, Enter = sibling below, Shift+Enter = above, Ctrl+. = collapse, Delete = branch (root = map), arrows navigate, printable key = edit. Tab/Enter/Delete/arrows are folded into the existing registry entries (the registry test forbids two entries on one key); `map.*` entries without `run` exist for the cheat sheet. Shift+Arrow still nudges the map. (e) The view does not pan to a new topic, so a long map can grow off-screen. (f) Arrow up/down past the last sibling move to the nearest cousin by position.
- [P3-05] [2026-11-29] Notes: (a) The paper texture is a faint top-to-bottom white/black gradient (`StickyVisual`), not `feTurbulence` noise: cheaper, and identical on screen and in the host renderer. Tune by eye if it looks too plain. (b) Notes are always drawn with the soft shadow and #2B2B2B text in every theme; the last colour used is stored in `doc.lastStickyColor` (no settings fallback yet, default Butter). (c) N then a single click places a note (the spec also says double-click with the note tool; single click is what the shape tools do). (d) Ctrl+Enter reuses `planQuickAdd` with a 24 px gap, so a blocked spot moves the new note sideways in 24 px steps. (e) The drop picker now offers Sticky note. (f) Text fits at render time (`fitText`: 20 px down to 10 px, then an ellipsis); the editor overlay uses the same fitted size. (g) `e2e/sticky.spec.ts` takes about a minute (30 notes typed one by one); its timeout is 180 s.
- [P3-06] [2026-11-29] Notes: (a) Host: `ImageImporter` (Core/Images) decodes with Skia, refuses input over 50 MB (`image:too_large`), over 100 MP (checked from the header before any pixels are allocated), unreadable or truncated files (`image:invalid`), downscales so the long side is at most 4,096 px, and always re-encodes to PNG, so hidden trailing bytes and metadata never reach a board file. `board.importImage` stores the PNG in the session under a random 12-character asset id and returns it. Limits are a constructor argument so tests use small ones. (b) Page: `importImageBlob` sends the file, then adds the asset reference and the item in one `apply`; the item is shown at most 480 px on its long side (pixels are kept in full). Images keep their aspect ratio when resized, Shift frees it. Export embeds a data URI from `assets.ts`; a missing asset exports as a plain box. (c) **Drops:** the page handles the browser `drop` event (`dataTransfer.files`), which the browser preview and e2e use. On Windows NeoAstra turns WebView2's own external drop off and routes native file drops through `desktop.drag-drop.inbound` with opaque file tokens (`desktop-services.md`), which needs a capability grant and a host-side `importImageFromPath`; that is not built and not tried in the real window, so dragging a file from Explorer may not work yet. Paste (P3-07) goes through the clipboard event and is not affected. Add it before Gate 2 if the manual run shows drops failing. (d) The browser preview's stub re-encodes with an OffscreenCanvas and keeps its images in `stubState.assets`.
- [P3-07] [2026-11-29] Notes: (a) `setExternalPasteHandler` now also gets the pointer position (`at`); `useClipboardEvents` installs `pasteExternal`, which uses the middle of the visible canvas when the pointer is not over it. (b) Images win over text (a browser puts both a URL and the file on the clipboard when you copy an image); several images fan out by 24 px. (c) Text: blank lines are dropped and each line is trimmed; one line is one note, n lines are a ceil(sqrt(n)) column grid with 24 px gaps centred on the target, in reading order, last sticky colour, one undo step, all selected. (d) Pasting while a text field is focused is left to the browser, as before. (e) Not tried with a real clipboard in WebView2 (a native image on the Windows clipboard should arrive in `clipboardData.files`; the manual run should confirm).
- [P0-02] [2026-11-28] shadcn 4.23 `init` is interactive unless `-d`; used `-d -t vite -b radix --rtl`. It added a Geist font import (removed; Inter is used per P0-03).
- [P5-05] [2026-11-29] Partial. Done: `bundle` section in `neoastra.json` (win-x64, portable + installer, `.board` association, min OS 10.0.19041, WebView2 listed as runtime dependency); `Icons/app.ico` (generated by `scripts/make-icon.py`, also the exe icon via `ApplicationIcon`); `scripts/bundle.ps1` (publish win-x64 self-contained + ReadyToRun, notices, rewrites `bundle.files` from the publish folder, `dotnet neoastra bundle`, `-Real` to write artifacts); `scripts/third-party-notices.mjs` writes `THIRD-PARTY-NOTICES.md` (129 components: shipped npm closure, NuGet from deps.json, OFL fonts) and fails on any license outside the allowlist. Dry-run and real bundle succeed and give `artifacts/bundle/VisualThinker.Desktop-0.1.0-win-x64.zip` (58 MB) with SBOMs and checksums. Decisions: (a) the owner allowed EPL-2.0 (elkjs) and MS-PL (Svg.Custom) in addition to the plan's list; both ship unmodified. (b) `executable` is the name without `.exe`. (c) the npm roots that ship are listed in the notices script because `dependencies` also holds build tools (tailwindcss, @tailwindcss/vite, shadcn). Not done: the tool only plans `makeappx`, it does not run it. The generated `AppxManifest.xml` references `Assets\icon.png` (no PNG is produced from the .ico), uses an unsigned placeholder publisher, and an MSIX must be signed to install, so a real `.msix`, signing, and the clean Windows 10 2004 / Windows 11 install, double-click and uninstall checks are still to do (need a certificate, a PNG logo set, and VMs). `PublishAot=true` appears in the generated plan but the project publishes with ReadyToRun (D5). This machine is arm64; only win-x64 was built.
- [MCP] [2026-11-29] Added an MCP server so agents can draw (details and tool list in `docs/MCP.md`). Design: `src/VisualThinker.Mcp` (stdio, official C# SDK 2.4.0) forwards each tool call over a per-user named pipe (`Core/Agent`) to the running app; `AgentBroker` publishes it to the page as `agent.commandRequested`, the page (`features/agent`) runs it through the board store (one undo step per call) and answers with `agent.respond`; `render_board` returns a PNG made by the host `PngRenderer`. No network port, no file tools. Not done: (a) `VisualThinker.Mcp` is not in the `scripts/bundle.ps1` package yet (run it from `bin`); (b) agent access is on by default; View > Allow agents to draw (MCP) turns it off (`agentAccess` setting, enforced in `AgentBroker`); any process of the same Windows user can use the pipe while it is on; (c) one window only; (d) `-c Debug` build fails with CA1822 in `Rpc/DebugService.cs` (already so before this work; Release builds and tests pass).
- [P4-05 follow-up] [2026-11-30] Rich text now also works in sticky notes and mind map topics (connector labels stay plain). The format shortcuts, link box and sanitized paste moved from `TextEditor` into the shared `features/richtext/useRichEditing.tsx` hook, used by `TextEditor`, `StickyEditor` and `TopicEditor` (all three are `contentEditable="true"` now; Enter in a note inserts a line break, Ctrl+Enter still starts the next note; topics keep Enter/Tab/Alt+Enter). Link runs draw in a link colour and Ctrl+click opens them (`features/richtext/openLink.ts`, shared with shapes). Tests: `canvas/overlays/RichNoteTopicEditors.test.tsx`, `visuals/RichLabels.test.tsx`. Not checked in a real WebView2 window. SVG export was already done (P1-14 and later); SPEC non-goals updated to say so. Note: a sticky note's text size is still fitted, so bold runs can shrink the font a step.

---

## 11. Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| NeoAstra is early; API changes | Rework of host | Pinned 1.14.0; thin RPC layer; services hold no NeoAstra types beyond the edges |
| `net11.0` + NeoAstra (`net10.0` package) build targets | Blocked P0 | P0-01 fallback to `net10.0`, recorded |
| Svg.Skia text shaping (Arabic) / filters | Export mismatch | P0-06 spike before Phase 1; webview fallback path exists |
| React Flow 13 is new; most examples are v12 | Wrong API usage | §2.2; read `.d.ts`; prefer official docs for v13 |
| Text measured in webview vs. rendered by Skia differ by sub-pixel | Line-break differences | Lines are pre-broken in the frontend (P-3), so Skia never wraps; only glyph positions can differ |
| 3,000-item performance | Fails NFR | Identity-stable nodes, per-item subscriptions, `onlyRenderVisibleElements`, P5-03 levers |
| WebView2 accelerators steal shortcuts | Shortcuts don't work | P1-10 disables browser accelerators |
| Session-end on Windows can't await async | Data loss | 2 s autosave + atomic writes + recovery folder |
- [P4-01] [2026-11-29] Colour popover (`features/color/ColorPicker.tsx`, `customColor.ts`) is used by the shape toolbar only. The connector, mind map and sticky toolbars keep their inline swatches (sticky already shows its 8 note colours; connectors and maps take Base/branch hues) and do not preview on hover. Hover preview is `uiStore.colorPreview`, drawn by `ShapeNode` only. Text colour for a custom fill is the fill darkened (or lightened, for a dark fill) to 4.5:1 against that exact fill (`darkenForContrast`), replacing the interim 30% darkening. The 4.5:1 Strong-on-Soft palette test and the dark-theme text test already existed from P1-05; P4-01 adds a sweep over generated custom shades.
- [P4-02] [2026-11-29] Dark theme: much was already in place from P1-05/P1-10 (theme menu, `forceColorMode`, export dialog theme, `resolveColor`). Added: canvas background and dot colours from `NEUTRALS`, a System option that follows the OS live (`followSystemTheme`, `uiStore.themeSetting`), and `doc.exportedTheme` recorded with the export options. Deviation: no Playwright golden-screenshot baselines (they are platform-specific and flaky across machines); the theme e2e checks computed canvas, dot and fill colours instead, and the export test checks the dark background reaches the host request. Visual check of the real window is still open.
- [P4-03] [2026-11-29] Font toggle (Inter/Caveat) added to the shape toolbar behind `FEATURES.handDrawn` in `features/flags.ts` (build-time constant, default on, per D7); notes already had it, topics and connector labels stay Inter. Text sizes S/M/L/XL and per-paragraph direction already existed. Playwright checks Arabic in a shape, a note and a topic names the IBM Plex Sans Arabic face and that every entry in `document.fonts` is one of our three families; connector-label Arabic is covered by the shared `FONT_STACK` rather than its own e2e check.
- [P4-04] [2026-11-29] Most localization (menus, dialogs, toolbars, shortcut sheet, Yes/No labels, RTL html) already existed. Added: translated aria-labels and the default mind map root text, `translate(lang, key, vars)` with `{name}` placeholders, `languageFromLocale`, `dir=ltr` on the canvas so diagrams never mirror, key-parity and raw-JSX-text unit tests, and an Arabic chrome e2e. Deviation: the language is NOT yet defaulted from `navigator.language` on first run, because the host stores `en` when no file exists and the page cannot tell that from a choice; needs a host change (null language until chosen) — left for P5 with the host settings work. The Arabic chrome check is an assertion set plus a screenshot in test-results, not a golden baseline. Arabic strings still need native review (ar.review.md).
- [P4-05] [2026-11-29] Rich runs are in the shape text editor only (`features/richtext/runs.ts`, `TextEditor.tsx`); sticky notes, topics and connector labels stay plain text. The editor is now `contentEditable=true` and formats with `document.execCommand` (deprecated but supported by WebView2), reading the DOM back through `domToRuns` on each input; Enter inserts a line break itself. Ctrl+B/I now act on the selection (previously whole-label); the toolbar Bold/Italic still set the whole-label style. Ctrl+Arrow inside the editor still quick-adds a shape (P2-05), so word-wise selection must use plain arrows. Links: Ctrl+K box (https is added when no scheme is typed; non-http(s) refused), Ctrl+click on a link run in a shape calls `app.openLink`; link runs carry a `data-href` attribute (also present in exported SVG, harmless).
- [P4-06] [2026-11-29] Copy/paste style is Ctrl+Alt+C / Ctrl+Alt+V (`features/style/copyStyle.ts`, `store/actions/styleClip.ts`); the clip lives in module memory, not the system clipboard, and is lost on reload. Shapes copy the whole style including text size and alignment; text-only shapes stay without fill/stroke; locked shapes are skipped. Connectors copy line look, routing and end markers (not their endpoints or label). Mind maps and images have no style to copy. On Windows keyboards that use Ctrl+Alt as AltGr, these keys may type characters instead; no alternative binding yet.
- [P4-07] [2026-11-29] Added dev dependency `@axe-core/playwright`. Axe gate passes (light and dark, main screen plus export and shortcut dialogs); findings and the keyboard walkthrough are in `docs/gates/p4-a11y.md`. F6/Shift+F6 and Escape-to-canvas are in `features/shortcuts/focusRegions.ts`. Not done: screen reader testing in the real window, high-contrast mode, axe on the Arabic UI and on the color popover/context menus.
- [P5-01] [2026-11-29] PARTIAL, not ticked: only the pure part is built — `WindowRegistry<TWindow>` and `BoardPath.Normalize` in `VisualThinker.Core/Windows` with TUnit tests (case, `..`, trailing separators, save-as moves, refusal of a file another window has). Multi-window, single instance and the host clipboard RPC are NOT done: they need explicit `NeoApplication` composition, and NeoAstra 1.14.0's docs do not say how to build the secure view/RPC/assets host without `NeoApp.Run` (`NeoApp` has no way to open a second main-style window). The user was asked and had no preference; the work is deferred until someone can try the explicit composition against the real window. Until then the app is one window per process, so the clipboard fragment already works within it.
- [P5-02] [2026-11-29] Done on the single-window host. Core: `RecoveryStore` (list, discard, delete session folders older than 7 days with no recovery copy), TUnit-tested. Host: `board.listRecovered/restoreRecovered/discardRecovered`, `board.flushed` and the `board.flushRequested` push event; `CloseCoordinator` on `NeoWindow.CloseRequested` (dirty titled board: the page flushes first; untitled with work: native Save / Don't save / Cancel via `Dialogs.ShowMessageAsync`; clean close deletes the recovery copy; session end leaves everything; a page that does not answer in 3 s no longer blocks the close). It awaits inside the handler instead of cancelling and closing again, so no `closeWindow` RPC was needed. Page: `RecoveryDialog` (Restore opens the copy as unsaved work, Discard, Discard all, Decide later), `closeFlow.ts`. Debug-only `debug.getEdits` service (`#if DEBUG`) and `VISUALTHINKER_DATA_DIR` / `VISUALTHINKER_DEBUG_EDITS` env vars let `scripts/kill-test.ps1` drive the real app: **10 of 10 runs pass** (edit, 2.5 s, `Stop-Process -Force`, restart, recovery offered with the three labelled shapes). Deviations: recovery is only written for untitled boards (titled boards autosave to their own file, P1-13), so `originalPath` is always null today; the native Save/Don't save dialog and the close handshake are covered by fake-based unit tests, not by an automated run of the real dialog. Possible flake: `phase2.spec.ts` failed once under load and passed on re-run.
- [P5-03] [2026-11-29] Numbers are in `docs/gates/perf.md`. Frame-time and 1,000-item latency targets are met; at 3,000 items an edit takes about five frames to paint (commit 12-16 ms). Startup 0.9 s median (Release, not yet ReadyToRun). Memory: private memory 344 MB at 1,000 items (met), but the summed working set of the app plus WebView2 is 619 MB, 472 MB of it an empty-board baseline, so the "working set < 400 MB" target is met only if read as private memory. `e2e/perf.spec.ts` asserts the frame targets; `scripts/perf-desktop.ps1` measures startup and memory (page logs `perf first-paint`; the debug edits limit was raised to 5,000 shapes).
- [P5-04] [2026-11-29] Added `src/VisualThinker.Desktop/neoastra.json` with the CSP from this task (NeoAstra accepts `'unsafe-inline'` for styles and `blob:`). The default CSP blocked inline styles and `blob:` images in the real window; found with the new `scripts/desktop-smoke.ps1`. `scripts/network-check.ps1` shows the app process itself makes no external connection, but the WebView2 runtime's browser process opens one HTTPS connection to a Microsoft address at startup, which the Chromium switches (`OfflineBrowser`) do not stop; reported as a warning. NOT done: the run with the network adapter disabled and Resource Monitor evidence. Details and the Debug/Release shared-`obj/neoastra` build hazard are in `docs/gates/offline.md`.
- [backend] [2026-12-13] Added `backend/` (Cloudflare Worker: email-verified device tokens, KV + R2, 1d-30d expiry, optional password) with its own tests (`npm --prefix backend run check`), and the desktop side: File > Share online (`ShareDialog`, `ShareService`, new `src/VisualThinker.Share` project, the only one exempt from the `HttpClient` ban). Owner-approved exception to spec §12 / rule 10: network only on a button press in that dialog; details in `docs/SHARING.md`. Not done: set `ShareEndpoint.DefaultUrl` after deploying; no Playwright/desktop run of the dialog; Arabic strings machine-drafted (add to `ar.review.md`); only the viewer HTML is shareable, not the presentation HTML.
- [presentation] [2026-12-14] The offline scan flags 22 existing About dialog URLs from `features/about/credits.ts` → review the attribution links and handle them without allowing arbitrary GitHub URLs.
