import { create } from "zustand";
import type { Guide } from "@/geometry/snapping";
import type { GapMarker } from "@/geometry/spacing";
import type { Id, ShapeKind, Side } from "@/model/types";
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

/** Ephemeral UI state. Never part of the document or of undo history. */
export interface UiStore {
  tool: Tool;
  /** Kind drawn by the shape tool. */
  shapeKind: ShapeKind;
  selection: ReadonlySet<Id>;
  editing: Id | null;
  /** Group whose members can be selected one by one (entered by double-click). */
  enteredGroup: Id | null;
  /** Text typed to start editing (the first character); consumed by the editor when it opens. */
  editSeed: string | null;
  /** Where along a connector a new label goes when its editor opens (set by double-click); null = the middle. */
  labelEditT: number | null;
  hoverId: Id | null;
  /** Alignment guides and equal-spacing markers shown while dragging. */
  guides: Guide[];
  gapMarkers: GapMarker[];
  theme: Theme;
  language: string;
  boardId: string | null;
  filePath: string | null;
  /** File name without extension (or "Untitled"); shown in the window title. */
  displayName: string;
  dirty: boolean;
  readOnlyUntilEdit: boolean;
  shortcutsOpen: boolean;
  /** Connector tool: the item chosen as the start, waiting for a click on the end. */
  connectorFrom: Id | null;
  /** A connector end was dropped on empty canvas: where, and what it started from. Null = no picker. */
  picker: ShapePickerState | null;
  setPicker(p: ShapePickerState | null): void;
  exportOpen: boolean;
  setExportOpen(open: boolean): void;
  setShortcutsOpen(open: boolean): void;
  setTool(tool: Tool, shapeKind?: ShapeKind): void;
  setSelection(ids: Iterable<Id>): void;
  setEditing(id: Id | null): void;
  /** Starts editing an item, optionally seeding the text with the character that triggered it. */
  startEditing(id: Id, seed?: string): void;
}

export const useUiStore = create<UiStore>()((set) => ({
  tool: "select",
  shapeKind: "rectangle",
  selection: new Set<Id>(),
  editing: null,
  enteredGroup: null,
  editSeed: null,
  labelEditT: null,
  hoverId: null,
  guides: [],
  gapMarkers: [],
  theme: "light",
  language: "en",
  boardId: null,
  filePath: null,
  displayName: "Untitled",
  dirty: false,
  readOnlyUntilEdit: false,
  shortcutsOpen: false,
  connectorFrom: null,
  picker: null,
  setPicker: (picker) => set({ picker }),
  exportOpen: false,
  setExportOpen: (open) => set({ exportOpen: open }),
  setShortcutsOpen: (open) => set({ shortcutsOpen: open }),
  setTool: (tool, shapeKind) =>
    set((s) => ({ tool, shapeKind: shapeKind ?? s.shapeKind, connectorFrom: null })),
  setSelection: (ids) => {
    const selection = new Set(ids);
    set(selection.size === 0 ? { selection, enteredGroup: null } : { selection });
  },
  setEditing: (id) => set({ editing: id, editSeed: null }),
  startEditing: (id, seed) => set({ editing: id, editSeed: seed ?? null }),
}));

/** Prunes selection, editing and hover when their items disappear from the document. */
export function pruneUiState(): void {
  const { items } = useBoardStore.getState().doc;
  const ui = useUiStore.getState();
  const kept = [...ui.selection].filter((id) => id in items);
  const patch: Partial<UiStore> = {};
  if (kept.length !== ui.selection.size) patch.selection = new Set(kept);
  if (ui.editing && !(ui.editing in items)) patch.editing = null;
  if (ui.hoverId && !(ui.hoverId in items)) patch.hoverId = null;
  if (Object.keys(patch).length > 0) useUiStore.setState(patch);
}

useBoardStore.subscribe((state, prev) => {
  if (state.doc.items !== prev.doc.items) pruneUiState();
});
