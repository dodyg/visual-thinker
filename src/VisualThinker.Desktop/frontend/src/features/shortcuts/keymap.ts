import type { ShapeKind } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { nudge } from "@/store/actions/arrange";
import { duplicateSelection } from "@/store/actions/clipboard";
import { expandSelection, groupItems, ungroupItems } from "@/store/actions/groups";
import { deleteItems } from "@/store/actions/items";
import { useUiStore, type Tool } from "@/store/uiStore";

/** Tool keys. Only tools that exist so far are listed; the rest arrive with their features. */
export const TOOL_KEYS: Record<string, { tool: Tool; kind?: ShapeKind }> = {
  v: { tool: "select" },
  r: { tool: "shape", kind: "rectangle" },
  o: { tool: "shape", kind: "ellipse" },
  d: { tool: "shape", kind: "diamond" },
  t: { tool: "text", kind: "text" },
};

export function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    target.closest("input, textarea, select, [contenteditable]:not([contenteditable=false])") !== null
  );
}

function onlySelectedShape(): string | null {
  const { selection } = useUiStore.getState();
  if (selection.size !== 1) return null;
  const id = [...selection][0]!;
  const item = useBoardStore.getState().doc.items[id];
  return item?.type === "shape" && !item.locked ? id : null;
}

/** Handles one key press. Returns true when it was handled (caller should preventDefault). */
export function handleKey(
  e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey" | "target">,
): boolean {
  if (isEditableTarget(e.target)) return false;
  const ui = useUiStore.getState();
  const board = useBoardStore.getState();
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();

  if (mod && !e.altKey) {
    if (key === "z") {
      if (e.shiftKey) board.redo();
      else board.undo();
      return true;
    }
    if (key === "y") {
      board.redo();
      return true;
    }
    if (key === "d") {
      duplicateSelection();
      return true; // also stops the browser bookmark shortcut
    }
    if (key === "g" && ui.selection.size > 0) {
      const ids = expandSelection(board.doc, ui.selection, ui.enteredGroup);
      if (e.shiftKey) ungroupItems(ids);
      else {
        const gid = groupItems(ids);
        if (gid) ui.setSelection(ids);
      }
      return true;
    }
    return false;
  }
  if (e.altKey) return false;

  if (key.startsWith("arrow") && ui.selection.size > 0 && !ui.editing) {
    const step = e.shiftKey ? 10 : 1;
    const dx = key === "arrowleft" ? -step : key === "arrowright" ? step : 0;
    const dy = key === "arrowup" ? -step : key === "arrowdown" ? step : 0;
    nudge(ui.selection, dx, dy);
    return true;
  }

  if (key === "delete" || key === "backspace") {
    if (ui.editing || ui.selection.size === 0) return false;
    deleteItems(ui.selection);
    return true;
  }
  if (key === "escape") {
    if (ui.tool !== "select") ui.setTool("select");
    else ui.setSelection([]);
    return true;
  }
  // With exactly one shape selected, Enter/F2 edit its text and a printable character starts editing with that
  // character (so r, o, d, t, v type instead of switching tools; use the toolbar or deselect first).
  const only = onlySelectedShape();
  if (only && (key === "enter" || key === "f2")) {
    ui.startEditing(only);
    return true;
  }
  if (only && e.key.length === 1 && e.key !== " ") {
    ui.startEditing(only, e.key);
    return true;
  }
  if (!e.shiftKey) {
    const entry = TOOL_KEYS[key];
    if (entry) {
      ui.setTool(entry.tool, entry.kind);
      return true;
    }
  }
  return false;
}
