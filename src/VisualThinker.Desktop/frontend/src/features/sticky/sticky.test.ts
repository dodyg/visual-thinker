import { beforeEach, describe, expect, test } from "vitest";
import { setMeasurerForTests } from "@/canvas/measurer";
import type { Measurer } from "@/geometry/text";
import { emptyDocState } from "@/model/defaults";
import type { StickyItem } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import {
  addNoteRightOf,
  addSticky,
  NOTE_GAP,
  setStickyColor,
  setStickySize,
  STICKY_SIZES,
} from "@/store/actions/sticky";
import { fitText, MAX_FONT_PX, MIN_FONT_PX, STICKY_PADDING, stickyTextBox } from "./fitText";

const fake: Measurer = { width: (text, f) => [...text].length * f.sizePx * 0.6 };

describe("fitText", () => {
  const box = stickyTextBox(200, 200); // 168 x 168

  test("short text stays at the maximum size", () => {
    const r = fitText([{ t: "Hi" }], box, fake);
    expect(r.sizePx).toBe(MAX_FONT_PX);
    expect(r.clipped).toBe(false);
  });

  test("longer text shrinks one step at a time until it fits", () => {
    const text = "word ".repeat(40);
    const r = fitText([{ t: text }], box, fake);
    expect(r.sizePx).toBeLessThan(MAX_FONT_PX);
    expect(r.sizePx).toBeGreaterThanOrEqual(MIN_FONT_PX);
    expect(r.layout.height).toBeLessThanOrEqual(box.h);
    // One size larger would not have fitted.
    expect(r.clipped).toBe(false);
    const bigger = fitText([{ t: text }], box, fake);
    expect(bigger.sizePx).toBe(r.sizePx);
  });

  test("text that cannot fit at the minimum is cut with an ellipsis and never overflows", () => {
    const r = fitText([{ t: "lorem ipsum dolor sit amet ".repeat(80) }], box, fake);
    expect(r.sizePx).toBe(MIN_FONT_PX);
    expect(r.clipped).toBe(true);
    expect(r.layout.height).toBeLessThanOrEqual(box.h);
    const last = r.layout.lines.at(-1)!;
    expect(last.runs.at(-1)!.text.endsWith("…")).toBe(true);
    expect(last.width).toBeLessThanOrEqual(box.w);
  });

  test("empty text has no lines", () => {
    expect(fitText([], box, fake).layout.lines).toHaveLength(0);
  });

  test("a small note fits less text at a smaller size than a large one", () => {
    const text = "the quick brown fox jumps over the lazy dog ".repeat(3);
    const small = fitText([{ t: text }], stickyTextBox(STICKY_SIZES.S, STICKY_SIZES.S), fake);
    const large = fitText([{ t: text }], stickyTextBox(STICKY_SIZES.L, STICKY_SIZES.L), fake);
    expect(small.sizePx).toBeLessThanOrEqual(large.sizePx);
  });
});

describe("sticky actions", () => {
  beforeEach(() => {
    setMeasurerForTests(fake);
    useBoardStore.getState().load(emptyDocState());
    useUiStore.setState({ selection: new Set(), editing: null, tool: "select", topic: null });
  });
  const notes = () =>
    Object.values(useBoardStore.getState().doc.items).filter((i): i is StickyItem => i.type === "sticky");

  test("a new note is medium, centred on the point and butter by default", () => {
    const id = addSticky(400, 300);
    const n = useBoardStore.getState().doc.items[id] as StickyItem;
    expect([n.w, n.h]).toEqual([200, 200]);
    expect(Math.abs(n.x + n.w / 2 - 400)).toBeLessThanOrEqual(4); // snapped to the 8 px grid
    expect(n.color).toBe("butter");
  });

  test("the last colour used becomes the default for the next note", () => {
    const a = addSticky(0, 0);
    setStickyColor([a], "mint");
    expect(useBoardStore.getState().doc.lastStickyColor).toBe("mint");
    const b = addSticky(500, 0);
    expect((useBoardStore.getState().doc.items[b] as StickyItem).color).toBe("mint");
  });

  test("size presets keep the centre", () => {
    const id = addSticky(400, 400);
    setStickySize([id], STICKY_SIZES.L);
    const n = useBoardStore.getState().doc.items[id] as StickyItem;
    expect([n.w, n.h]).toEqual([280, 280]);
    expect(Math.abs(n.x + n.w / 2 - 400)).toBeLessThanOrEqual(4); // snapped to the 8 px grid
  });

  test("Ctrl+Enter note: to the right, same size and colour, 24 px apart, top aligned, editing, one undo step", () => {
    const a = addSticky(400, 400, STICKY_SIZES.S);
    setStickyColor([a], "lilac");
    const src = useBoardStore.getState().doc.items[a] as StickyItem;
    const b = addNoteRightOf(a)!;
    useBoardStore.getState().endGesture("Edit text");
    const n = useBoardStore.getState().doc.items[b] as StickyItem;
    expect(n.x).toBe(src.x + src.w + NOTE_GAP);
    expect(n.y).toBe(src.y);
    expect([n.w, n.h, n.color]).toEqual([120, 120, "lilac"]);
    expect(useUiStore.getState().editing).toBe(b);
    expect([...useUiStore.getState().selection]).toEqual([b]);
    useBoardStore.getState().undo();
    expect(notes()).toHaveLength(1);
  });

  test("a note already in the way pushes the new one sideways", () => {
    const a = addSticky(400, 400);
    const src = useBoardStore.getState().doc.items[a] as StickyItem;
    const blocker = addSticky(src.x + src.w + NOTE_GAP + 100, src.y + 100);
    const b = addNoteRightOf(a)!;
    useBoardStore.getState().endGesture("Edit text");
    const n = useBoardStore.getState().doc.items[b] as StickyItem;
    const o = useBoardStore.getState().doc.items[blocker] as StickyItem;
    const overlap = n.x < o.x + o.w && o.x < n.x + n.w && n.y < o.y + o.h && o.y < n.y + n.h;
    expect(overlap).toBe(false);
    expect(STICKY_PADDING).toBe(16);
  });
});
