import { beforeEach, describe, expect, test, vi } from "vitest";
import { defaultShapeStyle, emptyDocState } from "@/model/defaults";
import type { ConnectorItem, DocState, ImageItem, MindMapItem, ShapeItem, StickyItem } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import {
  PASTE_OFFSET,
  clearAppClipboard,
  copySelection,
  cutSelection,
  duplicateSelection,
  pasteFromClipboard,
  setExternalPasteHandler,
} from "@/store/actions/clipboard";
import { groupItems } from "@/store/actions/groups";
import { useUiStore } from "@/store/uiStore";
import { EMPTY_TEXT_MARKER, extractFragment, fragmentBounds, fragmentText, remapFragment } from "./clipboard";
import { handleClipboardEvent } from "./useClipboardEvents";

const shape = (id: string, x: number, y: number, text = ""): ShapeItem => ({
  id,
  type: "shape",
  kind: "rectangle",
  x,
  y,
  w: 160,
  h: 80,
  style: defaultShapeStyle(),
  label: text ? [{ t: text }] : [],
  autoGrow: false,
});
const sticky = (id: string, text: string): StickyItem => ({
  id,
  type: "sticky",
  x: 0,
  y: 300,
  w: 100,
  h: 100,
  color: "butter",
  label: [{ t: text }],
  font: "inter",
});
const connector = (id: string, from: string, to: string, label?: string): ConnectorItem => ({
  id,
  type: "connector",
  source: { itemId: from },
  target: { itemId: to },
  routing: "curved",
  start: "none",
  end: "arrow",
  stroke: "slate.strong",
  strokeWidth: 2,
  strokeStyle: "solid",
  ...(label ? { label: { text: [{ t: label }], t: 0.5 } } : {}),
});
const mindmap: MindMapItem = {
  id: "mm",
  type: "mindmap",
  x: 500,
  y: 500,
  layout: "balanced",
  rootId: "r",
  topics: {
    r: { id: "r", parentId: null, order: 0, label: [{ t: "Root" }] },
    c: { id: "c", parentId: "r", order: 0, label: [{ t: "Child" }] },
  },
};
const image: ImageItem = { id: "img", type: "image", x: 700, y: 0, w: 50, h: 50, assetId: "as1" };

function sampleDoc(): DocState {
  const d = emptyDocState();
  const all = [
    shape("a", 0, 0, "Alpha"),
    shape("b", 300, 0, "Beta"),
    shape("c", 600, 0),
    sticky("s", "Note"),
    connector("ab", "a", "b", "label"),
    connector("ac", "a", "c"),
    mindmap,
    image,
  ];
  for (const i of all) {
    d.items[i.id] = i;
    d.order.push(i.id);
  }
  d.assets.as1 = { id: "as1", file: "assets/as1.png", w: 10, h: 10 };
  d.assets.unused = { id: "unused", file: "assets/unused.png", w: 10, h: 10 };
  return d;
}

describe("extractFragment", () => {
  test("includes connectors only when both ends are copied, in z-order", () => {
    const f = extractFragment(sampleDoc(), ["b", "a"]);
    expect(f.items.map((i) => i.id)).toEqual(["a", "b", "ab"]);
  });

  test("skips unknown ids and a connector with one end outside", () => {
    expect(extractFragment(sampleDoc(), ["ghost"]).items).toEqual([]);
    expect(extractFragment(sampleDoc(), ["a"]).items.map((i) => i.id)).toEqual(["a"]);
  });

  test("includes the groups (with ancestors) of copied items and only the assets they use", () => {
    const d = sampleDoc();
    d.groups.inner = { id: "inner", parentId: "outer" };
    d.groups.outer = { id: "outer" };
    d.groups.other = { id: "other" };
    d.items.a!.groupId = "inner";
    d.items.b!.groupId = "other";
    const f = extractFragment(d, ["a", "img"]);
    expect(f.groups.map((g) => g.id).sort()).toEqual(["inner", "outer"]);
    expect(f.assets.map((a) => a.id)).toEqual(["as1"]);
    expect(extractFragment(d, ["a"]).assets).toEqual([]);
  });

  test("a missing asset or a missing group is skipped", () => {
    const d = sampleDoc();
    delete d.assets.as1;
    d.items.a!.groupId = "gone";
    const f = extractFragment(d, ["a", "img"]);
    expect(f.assets).toEqual([]);
    expect(f.groups).toEqual([]);
  });

  test("the fragment is a deep copy", () => {
    const d = sampleDoc();
    const f = extractFragment(d, ["a"]);
    (f.items[0] as ShapeItem).x = 999;
    expect((d.items.a as ShapeItem).x).toBe(0);
  });
});

describe("fragmentText", () => {
  test("joins labels of shapes, notes, connector labels and mind map topics", () => {
    const f = extractFragment(sampleDoc(), ["a", "b", "s", "mm"]);
    expect(fragmentText(f).split("\n")).toEqual(["Alpha", "Beta", "Note", "label", "Root", "Child"]);
  });

  test("uses a marker when there is no text", () => {
    expect(fragmentText(extractFragment(sampleDoc(), ["c"]))).toBe(EMPTY_TEXT_MARKER);
  });
});

describe("remapFragment", () => {
  test("gives every item and group a fresh id and keeps references consistent", () => {
    const d = sampleDoc();
    d.groups.g = { id: "g" };
    d.groups.p = { id: "p" };
    d.groups.g.parentId = "p";
    d.items.a!.groupId = "g";
    d.items.b!.groupId = "p";
    const f = extractFragment(d, ["a", "b"]);
    let n = 0;
    const out = remapFragment(f, 16, 32, () => `n${++n}`);
    const [a, b, ab] = out.items as [ShapeItem, ShapeItem, ConnectorItem];
    expect(new Set([a.id, b.id, ab.id]).size).toBe(3);
    expect(["a", "b", "ab"]).not.toContain(a.id);
    expect(ab.source.itemId).toBe(a.id);
    expect(ab.target.itemId).toBe(b.id);
    expect(a).toMatchObject({ x: 16, y: 32 });
    expect(b).toMatchObject({ x: 316, y: 32 });
    const gIds = out.groups.map((g) => g.id);
    expect(gIds).not.toContain("g");
    expect(out.groups.find((g) => g.id === a.groupId)!.parentId).toBe(b.groupId);
    expect(out.groups.find((g) => g.id === b.groupId)!.parentId).toBeUndefined();
  });

  test("a group reference that is not part of the fragment is dropped; mind map topics keep their ids", () => {
    const d = sampleDoc();
    d.items.mm!.groupId = "elsewhere";
    const out = remapFragment(extractFragment(d, ["mm", "img"]), 5, 5);
    const mm = out.items[0] as MindMapItem;
    expect(mm.groupId).toBeUndefined();
    expect(Object.keys(mm.topics)).toEqual(["r", "c"]);
    expect(mm).toMatchObject({ x: 505, y: 505 });
    expect(out.assets).toEqual([{ id: "as1", file: "assets/as1.png", w: 10, h: 10 }]);
  });

  test("default id generator produces new ids", () => {
    const f = extractFragment(sampleDoc(), ["a"]);
    expect(remapFragment(f, 0, 0).items[0]!.id).not.toBe("a");
  });

  test("bounds cover movable items only", () => {
    expect(fragmentBounds(extractFragment(sampleDoc(), ["a", "b"]))).toEqual({ x: 0, y: 0, w: 460, h: 80 });
    expect(fragmentBounds(extractFragment(sampleDoc(), ["mm"]))).toEqual({ x: 500, y: 500, w: 0, h: 0 });
    expect(fragmentBounds({ items: [], groups: [], assets: [] })).toBeNull();
  });
});

describe("clipboard actions", () => {
  const board = () => useBoardStore.getState();
  const itemCount = () => Object.keys(board().doc.items).length;

  beforeEach(() => {
    board().load(sampleDoc());
    useUiStore.setState({ selection: new Set(), editing: null, enteredGroup: null });
    clearAppClipboard();
    setExternalPasteHandler(null);
  });

  test("copy returns the label text; nothing selected copies nothing", () => {
    expect(copySelection()).toBeNull();
    useUiStore.getState().setSelection(["a", "b"]);
    expect(copySelection()).toBe("Alpha\nBeta\nlabel");
  });

  test("paste of our own text inserts offset copies with new ids as one undo step, and selects them", () => {
    useUiStore.getState().setSelection(["a", "b"]);
    const text = copySelection()!;
    const before = itemCount();
    const past = board().past.length;
    expect(pasteFromClipboard({ text })).toBe("pasted");
    expect(itemCount()).toBe(before + 3);
    expect(board().past).toHaveLength(past + 1);
    // The pasted connector comes along but is not selected: a connector is only ever selected on its own.
    const sel = [...useUiStore.getState().selection];
    expect(sel).toHaveLength(2);
    const pasted = sel.map((id) => board().doc.items[id]!).filter((i) => i.type === "shape") as ShapeItem[];
    expect(pasted.map((s) => [s.x, s.y])).toEqual([
      [PASTE_OFFSET, PASTE_OFFSET],
      [300 + PASTE_OFFSET, PASTE_OFFSET],
    ]);
    board().undo();
    expect(itemCount()).toBe(before);
  });

  test("repeated pastes cascade by 16 px each", () => {
    useUiStore.getState().setSelection(["a"]);
    const text = copySelection()!;
    pasteFromClipboard({ text });
    pasteFromClipboard({ text });
    const second = board().doc.items[[...useUiStore.getState().selection][0]!] as ShapeItem;
    expect(second.x).toBe(PASTE_OFFSET * 2);
  });

  test("a keyboard paste over the canvas centres the copy on the pointer (first paste only)", () => {
    useUiStore.getState().setSelection(["a"]);
    const text = copySelection()!;
    pasteFromClipboard({ text }, { x: 1000, y: 500 });
    const first = board().doc.items[[...useUiStore.getState().selection][0]!] as ShapeItem;
    expect([first.x, first.y]).toEqual([920, 460]);
    pasteFromClipboard({ text }, { x: 1000, y: 500 });
    const second = board().doc.items[[...useUiStore.getState().selection][0]!] as ShapeItem;
    expect(second.x).toBe(PASTE_OFFSET * 2);
  });

  test("foreign text goes to the external handler; unhandled pastes are ignored", () => {
    useUiStore.getState().setSelection(["a"]);
    copySelection();
    expect(pasteFromClipboard({ text: "something else" })).toBe("ignored");
    const handler = vi.fn(() => true);
    setExternalPasteHandler(handler);
    expect(pasteFromClipboard({ text: "hello", files: [] })).toBe("external");
    expect(handler).toHaveBeenCalledWith({ text: "hello", files: [] }, undefined);
    // Our text together with files is not ours.
    const file = new File(["x"], "x.png");
    expect(pasteFromClipboard({ text: "Alpha", files: [file] })).toBe("external");
    setExternalPasteHandler(() => false);
    expect(pasteFromClipboard({ text: "hello" })).toBe("ignored");
  });

  test("nothing is pasted when nothing was copied", () => {
    expect(pasteFromClipboard({ text: "Alpha" })).toBe("ignored");
  });

  test("cut copies, then deletes the selection with attached connectors; undo restores", () => {
    useUiStore.getState().setSelection(["a"]);
    expect(cutSelection()).toBe("Alpha");
    expect(board().doc.items.a).toBeUndefined();
    expect(board().doc.items.ab).toBeUndefined();
    expect(board().doc.items.ac).toBeUndefined();
    expect(pasteFromClipboard({ text: "Alpha" })).toBe("pasted");
    expect(cutSelection()).toBe("Alpha"); // the pasted copy is selected
    board().undo();
    useUiStore.getState().setSelection([]);
    expect(cutSelection()).toBeNull();
  });

  test("copying a whole group selects every member; duplicate keeps the group structure", () => {
    groupItems(["a", "b"]);
    useUiStore.getState().setSelection(["a"]);
    const text = copySelection()!;
    expect(text).toContain("Beta");
    const ids = duplicateSelection();
    const copies = ids.map((id) => board().doc.items[id]!).filter((i) => i.type === "shape");
    expect(copies).toHaveLength(2);
    const g = copies[0]!.groupId!;
    expect(g).toBeTruthy();
    expect(copies[1]!.groupId).toBe(g);
    expect(Object.keys(board().doc.groups)).toHaveLength(2);
  });

  test("duplicate offsets 16 px, selects the copy, leaves the clipboard alone, needs a selection", () => {
    expect(duplicateSelection()).toEqual([]);
    useUiStore.getState().setSelection(["c"]); // connectors only reference c; the shape itself is copied
    const [id] = duplicateSelection();
    expect(board().doc.items[id!]).toMatchObject({ x: 616, y: 16 });
    expect([...useUiStore.getState().selection]).toEqual([id]);
    expect(pasteFromClipboard({ text: EMPTY_TEXT_MARKER })).toBe("ignored");
    useUiStore.getState().setSelection(["ac"]); // a connector alone has no end items inside
    expect(duplicateSelection()).toEqual([]);
    expect(copySelection()).toBeNull();
  });

  test("pasting an image copy keeps the shared asset", () => {
    useUiStore.getState().setSelection(["img"]);
    const text = copySelection()!;
    pasteFromClipboard({ text });
    expect(Object.keys(board().doc.assets).sort()).toEqual(["as1", "unused"]);
    useBoardStore.getState().apply("drop asset", (d) => void delete d.assets.as1);
    pasteFromClipboard({ text });
    expect(board().doc.assets.as1).toBeDefined();
  });
});

describe("handleClipboardEvent", () => {
  const board = () => useBoardStore.getState();

  const fakeEvent = (
    data: Record<string, string> = {},
    files: File[] = [],
    target: EventTarget | null = document.body,
  ) => {
    const store: Record<string, string> = { ...data };
    return {
      target,
      preventDefault: vi.fn(),
      clipboardData: {
        getData: (t: string) => store[t] ?? "",
        setData: (t: string, v: string) => void (store[t] = v),
        files,
      },
      store,
    };
  };

  beforeEach(() => {
    board().load(sampleDoc());
    useUiStore.setState({ selection: new Set(), editing: null, enteredGroup: null });
    clearAppClipboard();
    setExternalPasteHandler(null);
  });

  test("copy writes the text and prevents the default; copy with no selection does nothing", () => {
    const empty = fakeEvent();
    handleClipboardEvent("copy", empty as never, () => null);
    expect(empty.preventDefault).not.toHaveBeenCalled();
    useUiStore.getState().setSelection(["a"]);
    const e = fakeEvent();
    handleClipboardEvent("copy", e as never, () => null);
    expect(e.store["text/plain"]).toBe("Alpha");
    expect(e.preventDefault).toHaveBeenCalled();
  });

  test("cut removes the items; paste inserts at the pointer", () => {
    useUiStore.getState().setSelection(["b"]);
    const cut = fakeEvent();
    handleClipboardEvent("cut", cut as never, () => null);
    expect(board().doc.items.b).toBeUndefined();
    const paste = fakeEvent({ "text/plain": cut.store["text/plain"]! });
    handleClipboardEvent("paste", paste as never, () => ({ x: 800, y: 400 }));
    const id = [...useUiStore.getState().selection][0]!;
    expect(board().doc.items[id]).toMatchObject({ x: 720, y: 360 });
    expect(paste.preventDefault).toHaveBeenCalled();
  });

  test("foreign paste with no handler is left to the browser; events from text fields are ignored", () => {
    const foreign = fakeEvent({ "text/plain": "hello" });
    handleClipboardEvent("paste", foreign as never, () => null);
    expect(foreign.preventDefault).not.toHaveBeenCalled();
    const input = document.createElement("input");
    useUiStore.getState().setSelection(["a"]);
    const e = fakeEvent({}, [], input);
    handleClipboardEvent("copy", e as never, () => null);
    expect(e.preventDefault).not.toHaveBeenCalled();
    const noData = { target: document.body, preventDefault: vi.fn(), clipboardData: null };
    handleClipboardEvent("paste", noData as never, () => null);
    handleClipboardEvent("copy", noData as never, () => null);
    expect(noData.preventDefault).not.toHaveBeenCalled();
  });
});
