import type { StringKey } from "@/features/i18n/i18n";
import type { ShapeKind, Side } from "@/model/types";
import { getExportCommands } from "@/features/export/exportActions";
import { getFileCommands } from "@/features/files/fileCommands";
import { useBoardStore } from "@/store/boardStore";
import { nudge } from "@/store/actions/arrange";
import { duplicateSelection } from "@/store/actions/clipboard";
import { cycleFocus } from "./focusRegions";
import { copyStyle, pasteStyle } from "@/store/actions/styleClip";
import { navigate } from "@/features/flowchart/navigation";
import { tidyUp } from "@/store/actions/tidy";
import {
  addTopicAndEdit,
  editTopic,
  navigateSelected,
  removeTopic,
  toggleTopicCollapse,
} from "@/store/actions/mindmap";
import { startPresentation } from "@/features/presentation/presentation";
import { quickAddAndEdit } from "@/store/actions/quickAdd";
import { expandSelection, groupItems, ungroupItems } from "@/store/actions/groups";
import { deleteItems } from "@/store/actions/items";
import { topicKey, useUiStore, type Tool } from "@/store/uiStore";
import type { ArrowKey } from "@/features/mindmap/keyboard";
import { displayKeys, matchKeys, parseKeys, type KeyLike, type ParsedKeys } from "./match";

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
  /** Moves the view to show an area of the board. */
  showRect(rect: { x: number; y: number; w: number; h: number }): void;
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

/** The single unlocked shape or sticky note that is selected: the item a typed character starts editing. */
export function onlySelectedEditable(): string | null {
  const { selection } = useUiStore.getState();
  if (selection.size !== 1) return null;
  const id = [...selection][0]!;
  const item = useBoardStore.getState().doc.items[id];
  return (item?.type === "shape" || item?.type === "sticky") && !item.locked ? id : null;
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
    if (onlySelectedEditable() || useUiStore.getState().topic) return false;
    useUiStore.getState().setTool(t, kind);
  },
});

const arrow = (id: string, key: string, dx: number, dy: number, step: number): Shortcut => ({
  id,
  keys: step === 1 ? key : `Shift+${key}`,
  when: "canvas",
  category: "edit",
  label: step === 1 ? "sc.nudge" : "sc.nudgeFast",
  run: (e) => {
    const ui = useUiStore.getState();
    if (ui.selection.size === 0 || ui.editing) return false;
    if (ui.topic && step === 1) {
      navigateSelected(e.key as ArrowKey); // arrows move between topics instead of nudging the map
      return;
    }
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

/** Runs `fn` with the selected topic (not while editing); false when there is none, so the key falls through. */
const withTopic = (fn: (mapId: string, topicId: string, e: KeyEvent) => void) => (e: KeyEvent) => {
  const { topic, editing } = useUiStore.getState();
  if (!topic || editing) return false;
  fn(topic.mapId, topic.topicId, e);
};

const MIND_MAP_SHORTCUTS: Shortcut[] = [
  {
    id: "map.addSiblingAbove",
    keys: "Shift+Enter",
    when: "canvas",
    category: "edit",
    label: "sc.mapAddSiblingAbove",
    run: withTopic((m, t) => void addTopicAndEdit(m, t, "above")),
  },
  // Listed for the cheat sheet only: the keys themselves are handled inside Tab, Enter, Delete and the arrows.
  { id: "map.addChild", keys: "Tab", when: "canvas", category: "edit", label: "sc.mapAddChild" },
  { id: "map.addSibling", keys: "Enter", when: "canvas", category: "edit", label: "sc.mapAddSibling" },
  { id: "map.navigate", keys: "ArrowRight", when: "canvas", category: "edit", label: "sc.mapNavigate" },
  {
    id: "map.collapse",
    keys: "Mod+.",
    when: "canvas",
    category: "edit",
    label: "sc.mapCollapse",
    run: withTopic((m, t) => toggleTopicCollapse(m, t)),
  },
];

/** The shortcut table: one entry per action. Unimplemented shortcuts are absent, not stubbed. */
export const SHORTCUTS: Shortcut[] = [
  ...MIND_MAP_SHORTCUTS,
  tool("tool.select", "V", "select", undefined, "tool.select"),
  tool("tool.rectangle", "R", "shape", "rectangle", "tool.rectangle"),
  tool("tool.ellipse", "O", "shape", "ellipse", "tool.ellipse"),
  tool("tool.diamond", "D", "shape", "diamond", "tool.diamond"),
  tool("tool.connector", "L", "connector", undefined, "tool.connector"),
  tool("tool.mindmap", "M", "mindmap", undefined, "tool.mindmap"),
  tool("tool.sticky", "N", "sticky", undefined, "tool.sticky"),
  tool("tool.text", "T", "text", "text", "tool.text"),
  {
    id: "edit.text",
    keys: ["Enter", "F2"],
    when: "canvas",
    category: "edit",
    label: "sc.editText",
    run: (e) => {
      const only = onlySelectedEditable();
      if (only) {
        useUiStore.getState().startEditing(only);
        return;
      }
      const { selection, topic, editing } = useUiStore.getState();
      if (topic && !editing) {
        // Enter adds a sibling below (Shift+Enter above, see MIND_MAP_SHORTCUTS); F2 edits the topic text.
        if (e.key === "Enter") void addTopicAndEdit(topic.mapId, topic.topicId, "below");
        else editTopic(topic.mapId, topic.topicId);
        return;
      }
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
    id: "flow.tidy",
    keys: "Mod+Shift+L",
    when: "canvas",
    category: "edit",
    label: "sc.tidy",
    run: () => void tidyUp(),
  },
  {
    id: "flow.next",
    keys: "Tab",
    when: "canvas",
    category: "edit",
    label: "sc.nextShape",
    run: () => {
      const { topic, editing } = useUiStore.getState();
      if (topic && !editing) {
        void addTopicAndEdit(topic.mapId, topic.topicId, "child"); // mind map: add a child
        return;
      }
      return stepConnected("next");
    },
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
    id: "nav.focusNext",
    keys: "F6",
    when: "global",
    category: "general",
    label: "sc.focusNext",
    run: () => cycleFocus(1),
  },
  {
    id: "nav.focusPrev",
    keys: "Shift+F6",
    when: "global",
    category: "general",
    label: "sc.focusPrev",
    run: () => cycleFocus(-1),
  },
  {
    id: "edit.copyStyle",
    keys: "Mod+Alt+C",
    when: "canvas",
    category: "edit",
    label: "sc.copyStyle",
    run: () => copyStyle(),
  },
  {
    id: "edit.pasteStyle",
    keys: "Mod+Alt+V",
    when: "canvas",
    category: "edit",
    label: "sc.pasteStyle",
    run: () => pasteStyle() > 0,
  },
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
      if (ui.topic) {
        removeTopic(ui.topic.mapId, ui.topic.topicId); // a topic goes with its branch; the root takes the map
        return;
      }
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
      if (ui.linkFrom) ui.setLinkFrom(null);
      else if (ui.picker) ui.setPicker(null);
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
  {
    id: "view.present",
    keys: "F5",
    when: "canvas",
    category: "view",
    label: "present.start",
    run: () => void startPresentation(),
  },
  {
    id: "view.presentSelection",
    keys: "Shift+F5",
    when: "canvas",
    category: "view",
    label: "present.selection",
    run: () => void startPresentation(true),
  },
  {
    id: "view.find",
    keys: ["Mod+F"],
    when: "global",
    category: "view",
    label: "search.title",
    run: (e) => {
      if (e.target instanceof Element && e.target.closest('[role="dialog"]')) return false;
      useUiStore.setState({ searchOpen: true });
      document.getElementById("board-search")?.focus();
    },
  },
  // The palette opens from text fields with Ctrl+Shift+P; plain Ctrl+K is the link command inside a text field.
  {
    id: "general.palette",
    keys: ["Mod+K", "Mod+Shift+P"],
    when: "global",
    category: "general",
    label: "palette.title",
    run: (e) => {
      if (isEditableTarget(e.target) && !e.shiftKey) return false;
      const ui = useUiStore.getState();
      ui.setCommandPaletteOpen(!ui.commandPaletteOpen);
    },
  },
  // File commands: global, so they work from text fields too; run() also stops the browser's own Ctrl+O / Ctrl+S.
  {
    id: "file.new",
    keys: "Mod+N",
    when: "global",
    category: "general",
    label: "file.new",
    run: () => void getFileCommands()?.requestNew(),
  },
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
      if (onlySelectedEditable() || useUiStore.getState().topic) return false; // typing "?" into an item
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
  if (mod || e.key.length !== 1 || e.key === " ") return false;
  const { topic } = useUiStore.getState();
  if (topic) {
    useUiStore.getState().startEditing(topicKey(topic.mapId, topic.topicId), e.key);
    return true;
  }
  const only = onlySelectedEditable();
  if (!only) return false;
  useUiStore.getState().startEditing(only, e.key);
  return true;
}

/** Handles one key press. Returns true when it was handled (caller should preventDefault). */
export const handleKey = createKeyHandler(SHORTCUTS, typeToEdit);

/** The first key combination of a shortcut as text ("Ctrl+Shift+E"), for tooltips; null when there is none. */
export function shortcutHint(id: string): string | null {
  const s = SHORTCUTS.find((x) => x.id === id);
  if (!s) return null;
  return displayKeys(Array.isArray(s.keys) ? s.keys[0]! : s.keys).join("+");
}
