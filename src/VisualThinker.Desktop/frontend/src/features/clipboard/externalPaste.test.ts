import { beforeEach, describe, expect, test, vi } from "vitest";
import { emptyDocState } from "@/model/defaults";
import type { StickyItem } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { setStickyColor } from "@/store/actions/sticky";
import { pasteExternal, textLines } from "./externalPaste";

const center = () => ({ x: 1000, y: 600 });
const notes = () =>
  Object.values(useBoardStore.getState().doc.items).filter((i): i is StickyItem => i.type === "sticky");
const text = (n: StickyItem) => n.label.map((r) => r.t).join("");

beforeEach(() => {
  useBoardStore.getState().load(emptyDocState());
  useUiStore.setState({ selection: new Set(), boardId: "b".repeat(32) });
});

describe("textLines", () => {
  test("splits on any line ending, trims, and drops blank lines", () => {
    expect(textLines("  one \r\n\r\n two\nthree\rfour  ")).toEqual(["one", "two", "three", "four"]);
    expect(textLines("   \n \n")).toEqual([]);
    expect(textLines("")).toEqual([]);
  });
});

describe("pasteExternal text", () => {
  test("a single line becomes one note centred on the pointer", () => {
    expect(pasteExternal({ text: "Buy milk", files: [] }, { x: 400, y: 300 }, center)).toBe(true);
    const [n] = notes();
    expect(text(n!)).toBe("Buy milk");
    expect([n!.w, n!.h]).toEqual([200, 200]);
    expect(Math.abs(n!.x + 100 - 400)).toBeLessThanOrEqual(4);
    expect(Math.abs(n!.y + 100 - 300)).toBeLessThanOrEqual(4);
  });

  test("with no pointer the notes land in the middle of the view", () => {
    pasteExternal({ text: "x", files: [] }, undefined, center);
    const [n] = notes();
    expect(Math.abs(n!.x + 100 - 1000)).toBeLessThanOrEqual(4);
  });

  test("several lines become one note each in a ceil(sqrt(n)) column grid with 24 px gaps, one undo step", () => {
    const lines = ["a", "b", "c", "d", "e"];
    pasteExternal({ text: lines.join("\n"), files: [] }, { x: 1000, y: 600 }, center);
    const all = notes();
    expect(all.map(text)).toEqual(lines);
    // 5 notes: 3 columns, 2 rows.
    const xs = [...new Set(all.map((n) => n.x))].sort((p, q) => p - q);
    const ys = [...new Set(all.map((n) => n.y))].sort((p, q) => p - q);
    expect(xs).toHaveLength(3);
    expect(ys).toHaveLength(2);
    expect(xs[1]! - xs[0]!).toBe(224);
    expect(xs[2]! - xs[1]!).toBe(224);
    expect(ys[1]! - ys[0]!).toBe(224);
    // Reading order: left to right, then down.
    expect([all[0]!.x, all[0]!.y]).toEqual([xs[0], ys[0]]);
    expect([all[3]!.x, all[3]!.y]).toEqual([xs[0], ys[1]]);
    expect(new Set(useUiStore.getState().selection)).toEqual(new Set(all.map((n) => n.id)));
    useBoardStore.getState().undo();
    expect(notes()).toHaveLength(0);
  });

  test("notes use the last colour used", () => {
    pasteExternal({ text: "first", files: [] }, { x: 0, y: 0 }, center);
    setStickyColor([notes()[0]!.id], "lilac");
    pasteExternal({ text: "p\nq", files: [] }, { x: 800, y: 0 }, center);
    expect(
      notes()
        .slice(1)
        .map((n) => n.color),
    ).toEqual(["lilac", "lilac"]);
  });

  test("perfect squares fill their grid: 4 lines are 2 x 2, 9 lines are 3 x 3", () => {
    pasteExternal({ text: "1\n2\n3\n4", files: [] }, undefined, center);
    expect(new Set(notes().map((n) => n.x)).size).toBe(2);
    useBoardStore.getState().load(emptyDocState());
    pasteExternal(
      { text: Array.from({ length: 9 }, (_, i) => `${i}`).join("\n"), files: [] },
      undefined,
      center,
    );
    expect(new Set(notes().map((n) => n.x)).size).toBe(3);
    expect(new Set(notes().map((n) => n.y)).size).toBe(3);
  });

  test("only whitespace is not handled", () => {
    expect(pasteExternal({ text: " \n\t\n", files: [] }, undefined, center)).toBe(false);
    expect(notes()).toHaveLength(0);
  });
});

describe("pasteExternal images", () => {
  test("an image file wins over text and is not turned into a note", () => {
    const file = new File(["x"], "pic.png", { type: "image/png" });
    // No host in the test: the import fails quietly. What matters is that the paste is taken and no note appears.
    const warn = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(pasteExternal({ text: "https://example.com/pic.png", files: [file] }, undefined, center)).toBe(
      true,
    );
    expect(notes()).toHaveLength(0);
    warn.mockRestore();
  });

  test("a non-image file with no text is not handled", () => {
    const file = new File(["x"], "doc.pdf", { type: "application/pdf" });
    expect(pasteExternal({ text: "", files: [file] }, undefined, center)).toBe(false);
  });
});
