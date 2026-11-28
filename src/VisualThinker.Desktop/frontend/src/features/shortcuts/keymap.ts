import type { StringKey } from "@/features/i18n/i18n";
import type { ShapeKind, Side } from "@/model/types";
import { getExportCommands } from "@/features/export/exportActions";
import { getFileCommands } from "@/features/files/fileCommands";
import { useBoardStore } from "@/store/boardStore";
import { nudge } from "@/store/actions/arrange";
import { duplicateSelection } from "@/store/actions/clipboard";
import { navigate } from "@/features/flowchart/navigation";
import { quickAddAndEdit } from "@/store/actions/quickAdd";
import { expandSelection, groupItems, ungroupItems } from "@/store/actions/groups";
import { deleteItems } from "@/store/actions/items";
import { useUiStore, type Tool } from "@/store/uiStore";
import { matchKeys, parseKeys, type KeyLike, type ParsedKeys } from "./match";

/**
 * Where a shortcut works: "canvas" (not while typing in a field), "editing" (only inside a text field) or "global"
 * (everywhere).
 */
export type When = "canvas" | "editing" | "global";

export type Category = "tools" | "edit" | "view" | "general";

export interface KeyEvent extends KeyLike {
  target: EventTarget | null;
}

export interface Shortcut {
  id: string;
  /** One spec or several, e.g. "Mod+Shift+Z". The first is shown in the cheat sheet. */
  keys: string | string[];
  when: When;
  category: Category;
  label: StringKey;
  /**
   * Runs the action. Return false when it does not apply right now, so the key falls through to the next match (or to
   * normal typing). Omit `run` for entries the browser handles itself (copy, cut, paste): they are listed only.
   */
  run?: (e: KeyEvent) => boolean | void;
}

/** Actions that need the React Flow instance; the canvas registers them (see BoardCanvas). */
export interface CanvasCommands {
  zoomToFit(): void;
  zoomToSelection(): void;
}
let canvasCommands: CanvasCommands | null = null;
export function setCanvasCommands(c: CanvasCommands | null): void {
  canvasCommands = c;
}

export const getCanvasCommands = (): CanvasCommands | null => canvasCommands;

export function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    target.closest("input, textarea, select, [contenteditable]:not([contenteditable=false])") !== null
  );
}

/** The single unlocked shape that is selected, if exactly one item is selected. */
export function onlySelectedShape(): string | null {
  const { selection } = useUiStore.getState();
  if (selection.size !== 1) return null;
  const id = [...selection][0]!;
  const item = useBoardStore.getState().doc.items[id];
  return item?.type === "shape" && !item.locked ? id : null;
}

/**
 * Tool keys. With exactly one shape selected a printable key starts editing instead (typing a first character), so
 * the tool shortcut steps aside by returning false.
 */
const tool = (id: string, key: string, t: Tool, kind: ShapeKind | undefined, label: StringKey): Shortcut => ({
  id,
  keys: key,
  when: "canvas",
  category: "tools",
  label,
  run: () => {
    if (onlySelectedShape()) return false;
    useUiStore.getState().setTool(t, kind);
  },
});

const arrow = (id: string, key: string, dx: number, dy: number, step: number): Shortcut => ({
  id,
  keys: step === 1 ? key : `Shift+${key}`,
  when: "canvas",
  category: "edit",
  label: step === 1 ? "sc.nudge" : "sc.nudgeFast",
  run: () => {
    const ui = useUiStore.getState();
    if (ui.selection.size === 0 || ui.editing) return false;
    nudge(ui.selection, dx * step, dy * step);
  },
});

/** Tab / Shift+Tab: select the next or previous connected shape; falls through when there is none. */
function stepConnected(direction: "next" | "previous"): boolean | void {
  const only = onlySelectedShape();
  if (!only) return false;
  const target = navigate(useBoardStore.getState().doc, only, direction);
  if (!target) return false;
  useUiStore.getState().setSelection([target]);
}

/** The shortcut table: one entry per action. Unimplemented shortcuts are absent, not stubbed. */
export const SHORTCUTS: Shortcut[] = [
  tool("tool.select", "V", "select", undefined, "tool.select"),
  tool("tool.rectangle", "R", "shape", "rectangle", "tool.rectangle"),
  tool("tool.ellipse", "O", "shape", "ellipse", "tool.ellipse"),
  tool("tool.diamond", "D", "shape", "diamond", "tool.diamond"),
  tool("tool.connector", "L", "connector", undefined, "tool.connector"),
  tool("tool.text", "T", "text", "text", "tool.text"),
  {
    id: "edit.text",
    keys: ["Enter", "F2"],
    when: "canvas",
    category: "edit",
    label: "sc.editText",
    run: () => {
      const only = onlySelectedShape();
      if (only) {
        useUiStore.getState().startEditing(only);
        return;
      }
      const { selection } = useUiStore.getState();
      const id = selection.size === 1 ? [...selection][0]! : null;
      if (!id || useBoardStore.getState().doc.items[id]?.type !== "connector") return false;
      useUiStore.getState().startEditing(id); // a connector label
    },
  },
  {
    id: "flow.quickAdd",
    keys: ["Mod+ArrowUp", "Mod+ArrowRight", "Mod+ArrowDown", "Mod+ArrowLeft"],
    when: "canvas",
    category: "edit",
    label: "sc.quickAdd",
    run: (e) => {
      const only = onlySelectedShape();
      if (!only) return false;
      const side = { ArrowUp: "top", ArrowRight: "right", ArrowDown: "bottom", ArrowLeft: "left" }[e.key];
      if (!side) return false;
      quickAddAndEdit(only, side as Side);
    },
  },
  {
    id: "flow.next",
    keys: "Tab",
    when: "canvas",
    category: "edit",
    label: "sc.nextShape",
    run: () => stepConnected("next"),
  },
  {
    id: "flow.previous",
    keys: "Shift+Tab",
    when: "canvas",
    category: "edit",
    label: "sc.previousShape",
    run: () => stepConnected("previous"),
  },
  {
    id: "edit.undo",
    keys: "Mod+Z",
    when: "canvas",
    category: "edit",
    label: "sc.undo",
    run: () => void useBoardStore.getState().undo(),
  },
  {
    id: "edit.redo",
    keys: ["Mod+Shift+Z", "Mod+Y"],
    when: "canvas",
    category: "edit",
    label: "sc.redo",
    run: () => void useBoardStore.getState().redo(),
  },
  { id: "edit.copy", keys: "Mod+C", when: "canvas", category: "edit", label: "sc.copy" },
  { id: "edit.cut", keys: "Mod+X", when: "canvas", category: "edit", label: "sc.cut" },
  { id: "edit.paste", keys: "Mod+V", when: "canvas", category: "edit", label: "sc.paste" },
  {
    id: "edit.duplicate",
    keys: "Mod+D",
    when: "canvas",
    category: "edit",
    label: "sc.duplicate",
    run: () => void duplicateSelection(), // also stops the browser's bookmark shortcut
  },
  {
    id: "edit.delete",
    keys: ["Delete", "Backspace"],
    when: "canvas",
    category: "edit",
    label: "sc.delete",
    run: () => {
      const ui = useUiStore.getState();
      if (ui.editing || ui.selection.size === 0) return false;
      deleteItems(ui.selection);
    },
  },
  {
    id: "edit.group",
    keys: "Mod+G",
    when: "canvas",
    category: "edit",
    label: "sc.group",
    run: () => {
      const ui = useUiStore.getState();
      if (ui.selection.size === 0) return false;
      const ids = expandSelection(useBoardStore.getState().doc, ui.selection, ui.enteredGroup);
      if (groupItems(ids)) ui.setSelection(ids);
    },
  },
  {
    id: "edit.ungroup",
    keys: "Mod+Shift+G",
    when: "canvas",
    category: "edit",
    label: "sc.ungroup",
    run: () => {
      const ui = useUiStore.getState();
      if (ui.selection.size === 0) return false;
      ungroupItems(expandSelection(useBoardStore.getState().doc, ui.selection, ui.enteredGroup));
    },
  },
  arrow("nudge.left", "ArrowLeft", -1, 0, 1),
  arrow("nudge.right", "ArrowRight", 1, 0, 1),
  arrow("nudge.up", "ArrowUp", 0, -1, 1),
  arrow("nudge.down", "ArrowDown", 0, 1, 1),
  arrow("nudge.left10", "ArrowLeft", -1, 0, 10),
  arrow("nudge.right10", "ArrowRight", 1, 0, 10),
  arrow("nudge.up10", "ArrowUp", 0, -1, 10),
  arrow("nudge.down10", "ArrowDown", 0, 1, 10),
  {
    id: "general.escape",
    keys: "Escape",
    when: "canvas",
    category: "general",
    label: "sc.escape",
    run: () => {
      const ui = useUiStore.getState();
      if (ui.picker) ui.setPicker(null);
      else if (ui.shortcutsOpen) ui.setShortcutsOpen(false);
      else if (ui.tool !== "select") ui.setTool("select");
      else ui.setSelection([]);
    },
  },
  {
    id: "view.fit",
    keys: "Shift+Digit1",
    when: "canvas",
    category: "view",
    label: "sc.zoomFit",
    run: () => (canvasCommands ? void canvasCommands.zoomToFit() : false),
  },
  {
    id: "view.fitSelection",
    keys: "Shift+Digit2",
    when: "canvas",
    category: "view",
    label: "sc.zoomSelection",
    run: () => {
      if (!canvasCommands || useUiStore.getState().selection.size === 0) return false;
      canvasCommands.zoomToSelection();
    },
  },
  // File commands: global, so they work from text fields too; run() also stops the browser's own Ctrl+O / Ctrl+S.
  {
    id: "file.open",
    keys: "Mod+O",
    when: "global",
    category: "general",
    label: "file.open",
    run: () => void getFileCommands()?.open(),
  },
  {
    id: "file.save",
    keys: "Mod+S",
    when: "global",
    category: "general",
    label: "file.save",
    run: () => void getFileCommands()?.save(),
  },
  {
    id: "file.saveAs",
    keys: "Mod+Shift+S",
    when: "global",
    category: "general",
    label: "file.saveAs",
    run: () => void getFileCommands()?.saveAs(),
  },
  {
    id: "file.exportPng",
    keys: "Mod+Shift+E",
    when: "global",
    category: "general",
    label: "file.exportPng",
    run: () => void useUiStore.getState().setExportOpen(true),
  },
  {
    id: "file.copyPng",
    keys: "Mod+Shift+C",
    when: "canvas",
    category: "general",
    label: "file.copyPng",
    run: () => void getExportCommands()?.copyNow(),
  },
  {
    id: "general.shortcuts",
    keys: "?",
    when: "canvas",
    category: "general",
    label: "sc.cheatSheet",
    run: () => {
      if (onlySelectedShape()) return false; // typing "?" into a selected shape
      useUiStore.getState().setShortcutsOpen(true);
    },
  },
];

interface Compiled {
  shortcut: Shortcut;
  specs: ParsedKeys[];
}

function compile(table: Shortcut[]): Compiled[] {
  return table.map((shortcut) => ({
    shortcut,
    specs: (Array.isArray(shortcut.keys) ? shortcut.keys : [shortcut.keys]).map(parseKeys),
  }));
}

/**
 * Builds the key handler for a shortcut table. A matching shortcut is skipped when its `when` does not fit the event's
 * target; the first one whose `run` does not return false wins. Returns true when the key was handled (the caller
 * should `preventDefault`). Entries without `run` are documentation only.
 */
export function createKeyHandler(table: Shortcut[], fallback?: (e: KeyEvent) => boolean) {
  const compiled = compile(table);
  return (e: KeyEvent): boolean => {
    const editable = isEditableTarget(e.target);
    for (const { shortcut, specs } of compiled) {
      if (!shortcut.run) continue;
      if (shortcut.when === "canvas" && editable) continue;
      if (shortcut.when === "editing" && !editable) continue;
      if (!specs.some((s) => matchKeys(s, e))) continue;
      if (shortcut.run(e) !== false) return true;
    }
    return !editable && fallback ? fallback(e) : false;
  };
}

/** Typing a printable character on a single selected shape starts editing with that character. */
function typeToEdit(e: KeyEvent): boolean {
  const mod = e.ctrlKey || e.metaKey || e.altKey;
  const only = onlySelectedShape();
  if (!only || mod || e.key.length !== 1 || e.key === " ") return false;
  useUiStore.getState().startEditing(only, e.key);
  return true;
}

/** Handles one key press. Returns true when it was handled (caller should preventDefault). */
export const handleKey = createKeyHandler(SHORTCUTS, typeToEdit);
