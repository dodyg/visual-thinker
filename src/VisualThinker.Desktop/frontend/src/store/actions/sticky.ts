import { planQuickAdd } from "@/features/flowchart/quickAdd";
import { attachRect, facingSide, placeWithSideAt } from "@/geometry/connectorLayout";
import type { Point } from "@/geometry/connectors";
import { newId } from "@/model/ids";
import type { Id, StickyColor, StickyItem } from "@/model/types";
import { useBoardStore } from "../boardStore";
import { useUiStore } from "../uiStore";
import { addConnector, type EndRef } from "./connectors";
import { snap } from "./items";

export const STICKY_SIZES = { S: 120, M: 200, L: 280 } as const;
export const DEFAULT_STICKY_COLOR: StickyColor = "butter";
/** Gap between a note and the one Ctrl+Enter adds beside it. */
export const NOTE_GAP = 24;

/** The colour a new note gets: the last one used, else butter. */
export const nextStickyColor = (): StickyColor =>
  useBoardStore.getState().doc.lastStickyColor ?? DEFAULT_STICKY_COLOR;

function makeNote(
  x: number,
  y: number,
  size: number,
  color: StickyColor,
  font: StickyItem["font"],
): StickyItem {
  return { id: newId(), type: "sticky", x, y, w: size, h: size, color, label: [], font };
}

/** Adds a note centred on (cx, cy), snapped to the grid, in the last used colour. Returns its id. */
export function addSticky(cx: number, cy: number, size: number = STICKY_SIZES.M): Id {
  const note = makeNote(snap(cx - size / 2), snap(cy - size / 2), size, nextStickyColor(), "inter");
  useBoardStore.getState().apply("Add note", (d) => {
    d.items[note.id] = note;
    d.order.push(note.id);
  });
  return note.id;
}

/**
 * Adds a note to the right of `fromId`, same size, colour and font, top aligned, 24 px apart (it moves sideways past
 * anything in the way, as quick-add does), then selects it and opens it for typing. Returns the new id.
 */
export function addNoteRightOf(fromId: Id): Id | null {
  const board = useBoardStore.getState();
  const src = board.doc.items[fromId];
  if (src?.type !== "sticky") return null;
  const at = planQuickAdd(board.doc, fromId, "right", NOTE_GAP);
  if (!at) return null;
  const note = makeNote(at.x, at.y, src.w, src.color, src.font);
  note.h = src.h;
  board.beginGesture();
  board.apply("Add note", (d) => {
    d.items[note.id] = note;
    d.order.push(note.id);
  });
  const ui = useUiStore.getState();
  ui.setSelection([note.id]);
  ui.startEditing(note.id);
  return note.id;
}

/** Sets the colour of notes and remembers it as the default for the next one (one undo step). */
export function setStickyColor(ids: Iterable<Id>, color: StickyColor): void {
  const set = new Set(ids);
  useBoardStore.getState().apply("Note colour", (d) => {
    for (const id of set) {
      const item = d.items[id];
      if (item?.type === "sticky") item.color = color;
    }
    d.lastStickyColor = color;
  });
}

/** Resizes notes to a preset (S 120, M 200, L 280), keeping their centres. */
export function setStickySize(ids: Iterable<Id>, size: number): void {
  const set = new Set(ids);
  useBoardStore.getState().apply("Note size", (d) => {
    for (const id of set) {
      const item = d.items[id];
      if (item?.type !== "sticky") continue;
      item.x = snap(item.x + (item.w - size) / 2);
      item.y = snap(item.y + (item.h - size) / 2);
      item.w = size;
      item.h = size;
    }
  });
}

export function setStickyFont(ids: Iterable<Id>, font: StickyItem["font"]): void {
  const set = new Set(ids);
  useBoardStore.getState().apply("Note font", (d) => {
    for (const id of set) {
      const item = d.items[id];
      if (item?.type === "sticky") item.font = font;
    }
  });
}

/**
 * A connector end was dropped on empty canvas and "sticky note" was picked: creates a medium note so its facing side
 * touches the drop point and joins it to the start item, as one undo step. Returns the note id (null when the start
 * item is gone).
 */
export function addStickyAndConnect(from: EndRef, drop: Point): Id | null {
  const board = useBoardStore.getState();
  const rect = attachRect(board.doc.items[from.itemId]);
  if (!rect) return null;
  const size = STICKY_SIZES.M;
  const side = facingSide(rect, from.side, drop);
  const at = placeWithSideAt(drop, { w: size, h: size }, side);
  board.beginGesture();
  try {
    const id = addSticky(snap(at.x) + size / 2, snap(at.y) + size / 2);
    addConnector(from, { itemId: id, side });
    return id;
  } finally {
    board.endGesture("Add note and connector");
  }
}

/** Gap between notes laid out in a grid. */
export const GRID_GAP = 24;

/**
 * Adds one medium note per label, laid out in a grid of ceil(sqrt(n)) columns with 24 px gaps, the whole grid centred
 * on `center`, in the last used colour. One undo step; the new notes end up selected. Returns their ids.
 */
export function addStickyNotes(labels: readonly string[], center: { x: number; y: number }): Id[] {
  const n = labels.length;
  if (n === 0) return [];
  const size = STICKY_SIZES.M;
  const cols = Math.ceil(Math.sqrt(n));
  const rows = Math.ceil(n / cols);
  const width = cols * size + (cols - 1) * GRID_GAP;
  const height = rows * size + (rows - 1) * GRID_GAP;
  const x0 = snap(center.x - width / 2);
  const y0 = snap(center.y - height / 2);
  const color = nextStickyColor();
  const notes = labels.map((text, i) => {
    const note = makeNote(
      x0 + (i % cols) * (size + GRID_GAP),
      y0 + Math.floor(i / cols) * (size + GRID_GAP),
      size,
      color,
      "inter",
    );
    note.label = [{ t: text }];
    return note;
  });
  useBoardStore.getState().apply(n === 1 ? "Paste note" : "Paste notes", (d) => {
    for (const note of notes) {
      d.items[note.id] = note;
      d.order.push(note.id);
    }
  });
  const ids = notes.map((x) => x.id);
  useUiStore.getState().setSelection(ids);
  return ids;
}
