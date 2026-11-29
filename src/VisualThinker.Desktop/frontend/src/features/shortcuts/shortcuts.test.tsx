import { act, fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ShortcutsDialog } from "@/components/ShortcutsDialog";
import { emptyDocState } from "@/model/defaults";
import { useBoardStore } from "@/store/boardStore";
import { addShape } from "@/store/actions/items";
import { useUiStore } from "@/store/uiStore";
import {
  SHORTCUTS,
  createKeyHandler,
  handleKey,
  setCanvasCommands,
  type KeyEvent,
  type Shortcut,
} from "./keymap";
import { displayKeys, matchKeys, parseKeys, type KeyLike } from "./match";

const ev = (key: string, extra: Partial<KeyLike> = {}): KeyLike => ({
  key,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...extra,
});

describe("matchKeys", () => {
  test("Mod is Ctrl or Cmd; modifiers must match exactly", () => {
    expect(matchKeys("Mod+Z", ev("z", { ctrlKey: true }))).toBe(true);
    expect(matchKeys("Mod+Z", ev("Z", { metaKey: true }))).toBe(true);
    expect(matchKeys("Mod+Z", ev("z"))).toBe(false);
    expect(matchKeys("Mod+Z", ev("z", { ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(matchKeys("Mod+Shift+Z", ev("z", { ctrlKey: true, shiftKey: true }))).toBe(true);
    expect(matchKeys("Mod+Z", ev("z", { ctrlKey: true, altKey: true }))).toBe(false);
    expect(matchKeys("Alt+X", ev("x", { altKey: true }))).toBe(true);
    expect(matchKeys("Ctrl+S", ev("s", { ctrlKey: true }))).toBe(true);
  });

  test("plain letters do not match with Shift; named keys match case-insensitively", () => {
    expect(matchKeys("R", ev("r"))).toBe(true);
    expect(matchKeys("R", ev("R", { shiftKey: true }))).toBe(false);
    expect(matchKeys("Delete", ev("Delete"))).toBe(true);
    expect(matchKeys("ArrowUp", ev("ArrowUp"))).toBe(true);
    expect(matchKeys("Shift+ArrowUp", ev("ArrowUp", { shiftKey: true }))).toBe(true);
    expect(matchKeys("ArrowUp", ev("ArrowUp", { shiftKey: true }))).toBe(false);
  });

  test("punctuation ignores Shift; digits match the physical key", () => {
    expect(matchKeys("?", ev("?", { shiftKey: true }))).toBe(true);
    expect(matchKeys("?", ev("?"))).toBe(true);
    expect(matchKeys("Shift+Digit1", { ...ev("!", { shiftKey: true }), code: "Digit1" })).toBe(true);
    expect(matchKeys("Shift+Digit1", { ...ev("1"), code: "Digit1" })).toBe(false);
    expect(matchKeys("Shift+Digit1", { ...ev("!", { shiftKey: true }), code: "Digit2" })).toBe(false);
    expect(matchKeys("Shift+Digit1", ev("!", { shiftKey: true }))).toBe(false); // no code
  });

  test("parse errors and the literal plus key", () => {
    expect(() => parseKeys("Hyper+X")).toThrow(/Unknown modifier/);
    expect(() => parseKeys("Mod+")).toThrow(/Missing key/);
    expect(parseKeys("Mod++")).toMatchObject({ mod: true, key: "+" });
    expect(matchKeys(parseKeys("Mod++"), ev("+", { ctrlKey: true }))).toBe(true);
  });

  test("display parts", () => {
    expect(displayKeys("Mod+Shift+Z")).toEqual(["Ctrl", "Shift", "Z"]);
    expect(displayKeys("Delete")).toEqual(["Del"]);
    expect(displayKeys("Escape")).toEqual(["Esc"]);
    expect(displayKeys("Shift+ArrowLeft")).toEqual(["Shift", "←"]);
    expect(displayKeys("Shift+Digit1")).toEqual(["Shift", "1"]);
    expect(displayKeys("Alt+Enter")).toEqual(["Alt", "Enter"]);
    expect(displayKeys("?")).toEqual(["?"]);
    expect(displayKeys("Home")).toEqual(["Home"]);
  });
});

describe("createKeyHandler contexts", () => {
  const input = document.createElement("input");
  const calls: string[] = [];
  const table: Shortcut[] = [
    {
      id: "c",
      keys: "K",
      when: "canvas",
      category: "edit",
      label: "sc.undo",
      run: () => void calls.push("canvas"),
    },
    {
      id: "e",
      keys: "L",
      when: "editing",
      category: "edit",
      label: "sc.undo",
      run: () => void calls.push("editing"),
    },
    {
      id: "g",
      keys: "Mod+S",
      when: "global",
      category: "general",
      label: "sc.undo",
      run: () => void calls.push("global"),
    },
    { id: "doc", keys: "M", when: "canvas", category: "edit", label: "sc.copy" }, // documentation only
    { id: "skip", keys: "N", when: "canvas", category: "edit", label: "sc.undo", run: () => false },
    {
      id: "after",
      keys: "N",
      when: "canvas",
      category: "edit",
      label: "sc.undo",
      run: () => void calls.push("after"),
    },
  ];
  const handler = createKeyHandler(table, (e) => e.key === "z");
  const at = (key: string, target: EventTarget | null, extra: Partial<KeyLike> = {}): KeyEvent => ({
    ...ev(key, extra),
    target,
  });
  beforeEach(() => void (calls.length = 0));

  test("canvas shortcuts are ignored in text fields, editing ones only work there, global ones work everywhere", () => {
    expect(handler(at("k", document.body))).toBe(true);
    expect(handler(at("k", input))).toBe(false);
    expect(handler(at("l", input))).toBe(true);
    expect(handler(at("l", document.body))).toBe(false);
    expect(handler(at("s", input, { ctrlKey: true }))).toBe(true);
    expect(handler(at("s", document.body, { ctrlKey: true }))).toBe(true);
    expect(calls).toEqual(["canvas", "editing", "global", "global"]);
  });

  test("entries without run only document; a run that returns false falls through to the next match", () => {
    expect(handler(at("m", document.body))).toBe(false);
    expect(handler(at("n", document.body))).toBe(true);
    expect(calls).toEqual(["after"]);
  });

  test("the fallback runs only outside text fields", () => {
    expect(handler(at("z", document.body))).toBe(true);
    expect(handler(at("z", input))).toBe(false);
    expect(createKeyHandler(table)(at("z", document.body))).toBe(false);
  });
});

describe("the registry", () => {
  test("ids are unique and every spec parses", () => {
    expect(new Set(SHORTCUTS.map((s) => s.id)).size).toBe(SHORTCUTS.length);
    for (const s of SHORTCUTS)
      for (const k of Array.isArray(s.keys) ? s.keys : [s.keys]) expect(() => parseKeys(k)).not.toThrow();
  });

  test("no two shortcuts with a run share the same key and context", () => {
    const seen = new Map<string, string>();
    for (const s of SHORTCUTS.filter((x) => x.run)) {
      for (const k of Array.isArray(s.keys) ? s.keys : [s.keys]) {
        const p = JSON.stringify(parseKeys(k)) + s.when;
        expect(seen.get(p), `${s.id} duplicates ${seen.get(p)}`).toBeUndefined();
        seen.set(p, s.id);
      }
    }
  });

  test("the spec's core shortcuts are present", () => {
    const keys = SHORTCUTS.flatMap((s) => (Array.isArray(s.keys) ? s.keys : [s.keys]));
    for (const k of ["V", "R", "O", "D", "T", "Delete", "Mod+D", "Mod+Z"]) expect(keys).toContain(k);
  });
});

describe("registry actions", () => {
  beforeEach(() => {
    useBoardStore.getState().load(emptyDocState());
    useUiStore.setState({
      selection: new Set(),
      editing: null,
      tool: "select",
      shortcutsOpen: false,
      enteredGroup: null,
    });
    setCanvasCommands(null);
  });
  afterEach(() => {
    cleanup();
    setCanvasCommands(null);
  });
  const press = (key: string, extra: Partial<KeyLike> = {}) =>
    handleKey({ ...ev(key, extra), target: document.body });

  test("zoom shortcuts call the canvas commands; without a canvas or selection they fall through", () => {
    expect(press("!", { shiftKey: true, code: "Digit1" } as Partial<KeyLike>)).toBe(false);
    const commands = { zoomToFit: vi.fn(), zoomToSelection: vi.fn(), showRect: vi.fn() };
    setCanvasCommands(commands);
    expect(handleKey({ ...ev("!", { shiftKey: true }), code: "Digit1", target: document.body })).toBe(true);
    expect(commands.zoomToFit).toHaveBeenCalled();
    expect(handleKey({ ...ev("@", { shiftKey: true }), code: "Digit2", target: document.body })).toBe(false);
    const id = addShape("rectangle", 0, 0);
    useUiStore.getState().setSelection([id]);
    expect(handleKey({ ...ev("@", { shiftKey: true }), code: "Digit2", target: document.body })).toBe(true);
    expect(commands.zoomToSelection).toHaveBeenCalled();
  });

  test("? opens the cheat sheet, except when typing it into a selected shape; Escape closes it", () => {
    expect(press("?", { shiftKey: true })).toBe(true);
    expect(useUiStore.getState().shortcutsOpen).toBe(true);
    press("Escape");
    expect(useUiStore.getState().shortcutsOpen).toBe(false);
    const id = addShape("rectangle", 0, 0);
    useUiStore.getState().setSelection([id]);
    expect(press("?", { shiftKey: true })).toBe(true);
    expect(useUiStore.getState()).toMatchObject({ shortcutsOpen: false, editing: id, editSeed: "?" });
  });

  test("group, ungroup and delete do nothing without a selection", () => {
    expect(press("g", { ctrlKey: true })).toBe(false);
    expect(press("g", { ctrlKey: true, shiftKey: true })).toBe(false);
    expect(press("Delete")).toBe(false);
  });
});

describe("ShortcutsDialog", () => {
  test("lists every category and shortcut with Kbd keys when open", () => {
    useUiStore.setState({ shortcutsOpen: true });
    render(<ShortcutsDialog />);
    const dialog = screen.getByTestId("shortcuts-dialog");
    expect(dialog.textContent).toContain("Tools");
    expect(dialog.textContent).toContain("Undo");
    expect(dialog.textContent).toContain("Zoom to fit");
    expect(dialog.querySelectorAll("kbd").length).toBeGreaterThan(15);
    // Nudge rows appear once each, not once per arrow key.
    expect(dialog.textContent!.match(/Nudge 1 px/g)).toHaveLength(1);
    act(() => useUiStore.getState().setShortcutsOpen(false));
    fireEvent.keyDown(document.body, { key: "Escape" });
    cleanup();
  });

  test("renders nothing when closed", () => {
    useUiStore.setState({ shortcutsOpen: false });
    render(<ShortcutsDialog />);
    expect(screen.queryByTestId("shortcuts-dialog")).toBeNull();
  });
});
