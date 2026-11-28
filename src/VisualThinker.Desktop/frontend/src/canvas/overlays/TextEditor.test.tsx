import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { setMeasurerForTests } from "@/canvas/measurer";
import type { Measurer } from "@/geometry/text";
import { handleKey } from "@/features/shortcuts/keymap";
import { emptyDocState } from "@/model/defaults";
import type { ShapeItem } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { addShape } from "@/store/actions/items";
import { useUiStore } from "@/store/uiStore";
import { TextEditor, readEditorText } from "./TextEditor";

const fake: Measurer = { width: (t, f) => [...t].length * f.sizePx * 0.6 };
const get = (id: string) => useBoardStore.getState().doc.items[id] as ShapeItem;
const labelText = (id: string) =>
  get(id)
    .label.map((r) => r.t)
    .join("");

function open(id: string) {
  useUiStore.getState().startEditing(id);
  return render(<TextEditor item={get(id)} />);
}

beforeEach(() => {
  setMeasurerForTests(fake);
  useBoardStore.getState().load(emptyDocState());
  useUiStore.setState({ selection: new Set(), editing: null, editSeed: null, tool: "select" });
});
afterEach(cleanup);

describe("TextEditor", () => {
  test("typing updates the label and the whole session is one undo step", () => {
    const id = addShape("rectangle", 0, 0);
    const before = useBoardStore.getState().past.length;
    const view = open(id);
    const editor = screen.getByTestId("text-editor");
    for (const value of ["H", "He", "Hello"]) {
      editor.textContent = value;
      fireEvent.input(editor);
    }
    expect(labelText(id)).toBe("Hello");
    fireEvent.keyDown(editor, { key: "Escape" });
    expect(useUiStore.getState().editing).toBeNull();
    expect(useBoardStore.getState().past).toHaveLength(before + 1);
    useBoardStore.getState().undo();
    expect(labelText(id)).toBe("");
    view.unmount();
  });

  test("Escape keeps the text; clearing it empties the label", () => {
    const id = addShape("rectangle", 0, 0);
    open(id);
    const editor = screen.getByTestId("text-editor");
    editor.textContent = "keep";
    fireEvent.input(editor);
    fireEvent.keyDown(editor, { key: "Escape" });
    expect(labelText(id)).toBe("keep");
    cleanup();
    open(id);
    const again = screen.getByTestId("text-editor");
    expect(again.textContent).toBe("keep");
    again.textContent = "";
    fireEvent.input(again);
    fireEvent.blur(again);
    expect(get(id).label).toEqual([]);
  });

  test("blur commits and ends editing", () => {
    const id = addShape("rectangle", 0, 0);
    open(id);
    const editor = screen.getByTestId("text-editor");
    editor.textContent = "x";
    fireEvent.input(editor);
    fireEvent.blur(editor);
    expect(useUiStore.getState().editing).toBeNull();
    expect(useBoardStore.getState().gestureBase).toBeNull();
  });

  test("a seed character starts the text; Arabic text is stored as typed", () => {
    const id = addShape("rectangle", 0, 0);
    useUiStore.getState().startEditing(id, "q");
    render(<TextEditor item={get(id)} />);
    const editor = screen.getByTestId("text-editor");
    expect(editor.textContent).toBe("q");
    expect(labelText(id)).toBe("q");
    expect(useUiStore.getState().editSeed).toBeNull();
    editor.textContent = "مرحبا";
    fireEvent.input(editor);
    expect(labelText(id)).toBe("مرحبا");
    expect(editor.getAttribute("dir")).toBe("auto");
  });

  test("Ctrl+B and Ctrl+I toggle whole-label bold and italic; Ctrl+Z is swallowed", () => {
    const id = addShape("rectangle", 0, 0);
    open(id);
    const editor = screen.getByTestId("text-editor");
    fireEvent.keyDown(editor, { key: "b", ctrlKey: true });
    fireEvent.keyDown(editor, { key: "i", metaKey: true });
    expect(get(id).style.text).toMatchObject({ bold: true, italic: true });
    fireEvent.keyDown(editor, { key: "b", ctrlKey: true });
    expect(get(id).style.text.bold).toBeUndefined();
    const undo = fireEvent.keyDown(editor, { key: "z", ctrlKey: true });
    expect(undo).toBe(false); // default prevented
    fireEvent.keyDown(editor, { key: "Escape" });
  });

  test("readEditorText strips the trailing newline and falls back to textContent", () => {
    const el = document.createElement("div");
    el.textContent = "a\n";
    expect(readEditorText(el)).toBe("a");
    Object.defineProperty(el, "innerText", { value: "b\n\n" });
    expect(readEditorText(el)).toBe("b\n");
  });

  test("unmounting while editing still closes the gesture", () => {
    const id = addShape("rectangle", 0, 0);
    const view = open(id);
    expect(useBoardStore.getState().gestureBase).not.toBeNull();
    view.unmount();
    expect(useBoardStore.getState().gestureBase).toBeNull();
    expect(useUiStore.getState().editing).toBeNull();
  });
});

describe("entry points", () => {
  const key = (k: string, extra: Partial<Parameters<typeof handleKey>[0]> = {}) =>
    handleKey({
      key: k,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      altKey: false,
      target: document.body,
      ...extra,
    });

  test("Enter and F2 edit the only selected shape", () => {
    const id = addShape("rectangle", 0, 0);
    useUiStore.getState().setSelection([id]);
    expect(key("Enter")).toBe(true);
    expect(useUiStore.getState().editing).toBe(id);
    useUiStore.getState().setEditing(null);
    expect(key("F2")).toBe(true);
    expect(useUiStore.getState().editing).toBe(id);
  });

  test("a printable character starts editing with that character; space does not", () => {
    const id = addShape("rectangle", 0, 0);
    useUiStore.getState().setSelection([id]);
    expect(key("r")).toBe(true);
    expect(useUiStore.getState()).toMatchObject({ editing: id, editSeed: "r", tool: "select" });
    useUiStore.getState().setEditing(null);
    expect(key(" ")).toBe(false);
  });

  test("nothing starts editing with zero or several shapes selected, or a locked shape", () => {
    const a = addShape("rectangle", 0, 0);
    const b = addShape("rectangle", 300, 0);
    expect(key("Enter")).toBe(false);
    useUiStore.getState().setSelection([a, b]);
    expect(key("Enter")).toBe(false);
    expect(key("x")).toBe(false);
    useUiStore.getState().setSelection([a]);
    useBoardStore.getState().apply("lock", (d) => {
      (d.items[a] as ShapeItem).locked = true;
    });
    expect(key("Enter")).toBe(false);
  });

  test("tool keys still work with nothing selected", () => {
    expect(key("r")).toBe(true);
    expect(useUiStore.getState().tool).toBe("shape");
  });
});
