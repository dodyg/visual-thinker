import {
  applyFilter,
  filterNodes,
  isItemHidden,
  NO_FILTER,
  type BoardFilter,
  type FilterResult,
} from "@/features/filter/filter";
import type { SvgResult } from "@/features/export/toSvg";
import type { Insertion } from "@/features/flowchart/insertion";
import { create } from "zustand";
import type { Guide } from "@/geometry/snapping";
import type { GapMarker } from "@/geometry/spacing";
import type { Slide } from "@/features/presentation/slides";
import type { ColorRef, Id, Item, ShapeKind, Side } from "@/model/types";
import { useBoardStore } from "./boardStore";

export interface ShapePickerState {
  from: Id;
  /** Side of the start item the connector left from (the handle dragged), when it was a handle. */
  side?: Side;
  /** Drop point in flow coordinates. */
  at: { x: number; y: number };
  /** Same point in client (screen) coordinates, to position the popover. */
  screen: { x: number; y: number };
}

export type Tool = "select" | "shape" | "connector" | "sticky" | "text" | "mindmap";
export type Theme = "light" | "dark";

/** Id of a topic's node and of its editing state: "mapId:topicId". */
export const topicKey = (mapId: Id, topicId: Id) => `${mapId}:${topicId}`;
export function parseTopicKey(key: string): { mapId: Id; topicId: Id } | null {
  const i = key.indexOf(":");
  return i > 0 ? { mapId: key.slice(0, i), topicId: key.slice(i + 1) } : null;
}
function topicExists(key: string, items: Record<Id, Item>): boolean {
  const p = parseTopicKey(key);
  const m = p ? items[p.mapId] : undefined;
  return !!p && m?.type === "mindmap" && !!m.topics[p.topicId];
}

/** A recovery copy as the host lists it. */
export interface RecoveredItem {
  boardId: string;
  displayName: string;
  savedUtc: string;
  originalPath: string | null;
}

/** A temporary colour for some shapes (P4-01). `fill`/`stroke` leave the shape's own value when undefined. */
export interface ColorPreview {
  ids: readonly Id[];
  fill?: ColorRef;
  stroke?: ColorRef;
}

/** Ephemeral UI state. Never part of the document or of undo history. */
export interface UiStore {
  tool: Tool;
  /** Kind drawn by the shape tool. */
  shapeKind: ShapeKind;
  selection: ReadonlySet<Id>;
  /** The selected mind map topic, if any. The map's own id is then also in `selection`. */
  topic: { mapId: Id; topicId: Id } | null;
  /** Link mode: the topic a cross-link is being drawn from; the next topic or shape clicked is its other end. */
  linkFrom: { mapId: Id; topicId: Id } | null;
  /** While a topic is dragged to re-parent it: the topic under the pointer (a drop target), if valid. */
  /** A topic drag: dropping over `overId` makes the dragged topic its child, or its sibling just before/after it. */
  topicDrop: { mapId: Id; dragId: Id; overId: Id | null; place: "child" | "before" | "after" } | null;
  /** Item being edited; a mind map topic is "mapId:topicId" (see topicKey). */
  editing: Id | null;
  /** Group whose members can be selected one by one (entered by double-click). */
  enteredGroup: Id | null;
  /** Text typed to start editing (the first character); consumed by the editor when it opens. */
  editSeed: string | null;
  /** Where along a connector a new label goes when its editor opens (set by double-click); null = the middle. */
  labelEditT: number | null;
  hoverId: Id | null;
  /** True after items were moved: the formatting toolbar stays hidden until the selection changes or is clicked. */
  toolbarHidden: boolean;
  /** Format panels: false shows the compact form (the common operations, no labels), true the full labelled panel. Remembered. */
  formatExpanded: boolean;
  setFormatExpanded(expanded: boolean): void;
  /** Alignment guides and equal-spacing markers shown while dragging. */
  guides: Guide[];
  gapMarkers: GapMarker[];
  insertion: Insertion | null;
  theme: Theme;
  /** The stored preference: light, dark or system (follows the OS). `theme` is what it resolves to. */
  themeSetting: string;
  /** Whether agents (MCP) may drive the board (a host setting; the host enforces it). */
  agentAccess: boolean;
  /** Bumps on every theme change, so components that read the canvas neutrals redraw even when light/dark did not change. */
  themeRevision: number;
  language: string;
  boardId: string | null;
  filePath: string | null;
  /** File name without extension (or "Untitled"); shown in the window title. */
  displayName: string;
  dirty: boolean;
  saveFailure: { operation: "autosave" | "save" | "saveAs"; detail: string } | null;
  searchOpen: boolean;
  filterOpen: boolean;
  /** Which nodes are shown (features/filter). A view setting: never saved in the board or undone. */
  filter: BoardFilter;
  /** The nodes that existed when the filter was last set; ones made since always show. */
  filterKnown: ReadonlySet<string>;
  setFilter(filter: BoardFilter): void;
  readOnlyUntilEdit: boolean;
  shortcutsOpen: boolean;
  aboutOpen: boolean;
  /** Recovery copies found at startup (a crashed session left them); null = none to offer. */
  recovered: RecoveredItem[] | null;
  setRecovered(items: RecoveredItem[] | null): void;
  /** Direction Tidy up lays a flowchart out in. */
  tidyDirection: "DOWN" | "RIGHT";
  setTidyDirection(d: "DOWN" | "RIGHT"): void;
  /** Colour hovered in the picker: drawn on those shapes instead of their own colours; never applied or undoable. */
  colorPreview: ColorPreview | null;
  setColorPreview(p: ColorPreview | null): void;
  /** Connector tool: the item chosen as the start, waiting for a click on the end. */
  connectorFrom: Id | null;
  /** A connector end was dropped on empty canvas: where, and what it started from. Null = no picker. */
  picker: ShapePickerState | null;
  setPicker(p: ShapePickerState | null): void;
  setTopic(t: { mapId: Id; topicId: Id } | null): void;
  setTopicDrop(d: UiStore["topicDrop"]): void;
  setLinkFrom(l: UiStore["linkFrom"]): void;
  exportOpen: boolean;
  setExportOpen(open: boolean): void;
  shareOpen: boolean;
  backgroundOpen: boolean;
  setBackgroundOpen(open: boolean): void;
  /** Whether the background picture moves slowly. A viewer's preference, not part of the board. Remembered. */
  backgroundMotion: boolean;
  setBackgroundMotion(on: boolean): void;
  setShareOpen(open: boolean): void;
  importOpen: boolean;
  setImportOpen(open: boolean): void;
  /** "Save changes?" prompt shown by File > New when the current board has unsaved work. */
  newConfirmOpen: boolean;
  setNewConfirmOpen(open: boolean): void;
  /** The side panel for ordering the presentation's slides. */
  slidesPanelOpen: boolean;
  setSlidesPanelOpen(open: boolean): void;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen(open: boolean): void;
  /** Presentation mode: the slides and the one on show. Null when not presenting. */
  presentation: { slides: Slide[]; index: number; step?: number; picture?: SvgResult; duration?: number } | null;
  setPresentation(p: UiStore["presentation"]): void;
  setShortcutsOpen(open: boolean): void;
  setAboutOpen(open: boolean): void;
  setTool(tool: Tool, shapeKind?: ShapeKind): void;
  setSelection(ids: Iterable<Id>): void;
  setEditing(id: Id | null): void;
  /** Starts editing an item, optionally seeding the text with the character that triggered it. */
  startEditing(id: Id, seed?: string): void;
}

const FORMAT_EXPANDED_KEY = "vt.formatExpanded";

function readFormatExpanded(): boolean {
  try {
    return localStorage.getItem(FORMAT_EXPANDED_KEY) === "1";
  } catch {
    return false;
  }
}

const BACKGROUND_MOTION_KEY = "vt.backgroundMotion";

function readBackgroundMotion(): boolean {
  try {
    return localStorage.getItem(BACKGROUND_MOTION_KEY) !== "0";
  } catch {
    return true;
  }
}

export const useUiStore = create<UiStore>()((set) => ({
  tool: "select",
  shapeKind: "rectangle",
  selection: new Set<Id>(),
  topic: null,
  linkFrom: null,
  topicDrop: null,
  editing: null,
  enteredGroup: null,
  editSeed: null,
  labelEditT: null,
  hoverId: null,
  toolbarHidden: false,
  formatExpanded: readFormatExpanded(),
  setFormatExpanded: (formatExpanded) => {
    try {
      localStorage.setItem(FORMAT_EXPANDED_KEY, formatExpanded ? "1" : "0");
    } catch {
      /* storage unavailable: the choice lasts for this session only */
    }
    set({ formatExpanded });
  },
  guides: [],
  gapMarkers: [],
  insertion: null,
  theme: "light",
  themeSetting: "system",
  agentAccess: true,
  themeRevision: 0,
  language: "en",
  boardId: null,
  filePath: null,
  displayName: "Untitled",
  dirty: false,
  saveFailure: null,
  searchOpen: false,
  filterOpen: false,
  filter: NO_FILTER,
  filterKnown: new Set<string>(),
  setFilter: (filter) => {
    const { doc } = useBoardStore.getState();
    set({ filter, filterKnown: new Set(filterNodes(doc).map((n) => n.key)) });
    // Nothing hidden stays selected, so Delete and the formatting bars cannot act on what is not on screen.
    const ui = useUiStore.getState();
    ui.setSelection(ui.selection);
    const { hidden } = currentFilter();
    if (ui.topic && hidden.has(topicKey(ui.topic.mapId, ui.topic.topicId))) set({ topic: null });
    if (ui.linkFrom && hidden.has(topicKey(ui.linkFrom.mapId, ui.linkFrom.topicId))) set({ linkFrom: null });
  },
  readOnlyUntilEdit: false,
  shortcutsOpen: false,
  aboutOpen: false,
  tidyDirection: "DOWN",
  recovered: null,
  setRecovered: (recovered) => set({ recovered }),
  setTidyDirection: (tidyDirection) => set({ tidyDirection }),
  colorPreview: null,
  setColorPreview: (colorPreview) => set({ colorPreview }),
  connectorFrom: null,
  picker: null,
  setPicker: (picker) => set({ picker }),
  setTopic: (topic) => {
    if (topic && currentFilter().hidden.has(topicKey(topic.mapId, topic.topicId))) return;
    set(topic ? { topic, selection: new Set([topic.mapId]), toolbarHidden: false } : { topic: null });
  },
  setTopicDrop: (topicDrop) => set({ topicDrop }),
  setLinkFrom: (linkFrom) => set({ linkFrom }),
  exportOpen: false,
  setExportOpen: (open) => set({ exportOpen: open }),
  shareOpen: false,
  backgroundOpen: false,
  setBackgroundOpen: (open) => set({ backgroundOpen: open }),
  backgroundMotion: readBackgroundMotion(),
  setBackgroundMotion: (backgroundMotion) => {
    try {
      localStorage.setItem(BACKGROUND_MOTION_KEY, backgroundMotion ? "1" : "0");
    } catch {
      /* storage unavailable: the choice lasts for this session only */
    }
    set({ backgroundMotion });
  },
  setShareOpen: (open) => set({ shareOpen: open }),
  importOpen: false,
  setImportOpen: (open) => set({ importOpen: open }),
  newConfirmOpen: false,
  setNewConfirmOpen: (open) => set({ newConfirmOpen: open }),
  slidesPanelOpen: false,
  setSlidesPanelOpen: (open) => set({ slidesPanelOpen: open }),
  commandPaletteOpen: false,
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  presentation: null,
  setPresentation: (presentation) => set({ presentation }),
  setShortcutsOpen: (open) => set({ shortcutsOpen: open }),
  setAboutOpen: (open) => set({ aboutOpen: open }),
  setTool: (tool, shapeKind) =>
    set((s) => ({ tool, shapeKind: shapeKind ?? s.shapeKind, connectorFrom: null })),
  setSelection: (ids) => {
    const { items } = useBoardStore.getState().doc;
    const { hidden } = currentFilter();
    const shown = hidden.size
      ? [...ids].filter((id) => !isItemHidden(useBoardStore.getState().doc, hidden, id))
      : ids;
    const selection = soleConnector(new Set(shown), useUiStore.getState().selection, items);
    set((s) => {
      const topic = s.topic && selection.has(s.topic.mapId) ? s.topic : null;
      return selection.size === 0
        ? { selection, topic, enteredGroup: null, toolbarHidden: false }
        : { selection, topic, toolbarHidden: false };
    });
  },
  setEditing: (id) => set({ editing: id, editSeed: null }),
  startEditing: (id, seed) => set({ editing: id, editSeed: seed ?? null }),
}));

/** What the filter hides right now. */
export function currentFilter(): FilterResult {
  const { filter, filterKnown, editing } = useUiStore.getState();
  return applyFilter(useBoardStore.getState().doc, filter, filterKnown, editing);
}

/**
 * A connector is only ever selected on its own (it has its own toolbar and handles, and moving or grouping it with
 * shapes means nothing). When a selection mixes them, the connector that was just added wins; otherwise the
 * connectors that were already selected are dropped in favour of the items that were just added.
 */
export function soleConnector(next: Set<Id>, prev: ReadonlySet<Id>, items: Record<Id, Item>): Set<Id> {
  const isConnector = (id: Id) => items[id]?.type === "connector";
  const connectors = [...next].filter(isConnector);
  if (connectors.length === 0 || (connectors.length === 1 && next.size === 1)) return next;
  const others = [...next].filter((id) => !isConnector(id));
  const newItems = others.filter((id) => !prev.has(id));
  const newConnectors = connectors.filter((id) => !prev.has(id));
  // Only a connector was just picked (a click, Shift+click): it replaces what was selected.
  if (newItems.length === 0 && newConnectors.length > 0)
    return new Set([newConnectors[newConnectors.length - 1]!]);
  // Items were picked (a click, a marquee, a paste): connectors do not come along.
  if (others.length > 0) return new Set(others);
  return new Set([newConnectors[newConnectors.length - 1] ?? connectors[0]!]);
}

/** Prunes selection, editing and hover when their items disappear from the document. */
export function pruneUiState(): void {
  const { items } = useBoardStore.getState().doc;
  const ui = useUiStore.getState();
  const kept = [...ui.selection].filter((id) => id in items);
  const patch: Partial<UiStore> = {};
  if (kept.length !== ui.selection.size) patch.selection = new Set(kept);
  if (ui.editing && !(ui.editing in items) && !topicExists(ui.editing, items)) patch.editing = null;
  if (ui.topic) {
    const m = items[ui.topic.mapId];
    if (m?.type !== "mindmap" || !m.topics[ui.topic.topicId]) patch.topic = null;
  }
  if (ui.hoverId && !(ui.hoverId in items)) patch.hoverId = null;
  if (Object.keys(patch).length > 0) useUiStore.setState(patch);
}

useBoardStore.subscribe((state, prev) => {
  if (state.doc.items !== prev.doc.items) pruneUiState();
});
