import { beforeEach, describe, expect, test } from "vitest";
import { defaultShapeStyle, emptyDocState } from "@/model/defaults";
import type { ShapeItem } from "@/model/types";
import { useBoardStore } from "./boardStore";
import { HISTORY_LIMIT } from "./history";
import { useUiStore } from "./uiStore";

function shape(id: string): ShapeItem {
  return {
    id,
    type: "shape",
    kind: "rectangle",
    x: 0,
    y: 0,
    w: 160,
    h: 80,
    style: defaultShapeStyle(),
    label: [],
    autoGrow: false,
  };
}

const add = (id: string) =>
  useBoardStore.getState().apply("Add", (d) => {
    d.items[id] = shape(id);
    d.order.push(id);
  });

const moveTo = (id: string, x: number) =>
  useBoardStore.getState().apply("Move", (d) => {
    const it = d.items[id];
    if (it && it.type !== "connector") it.x = x;
  });

const xOf = (id: string) => {
  const it = useBoardStore.getState().doc.items[id];
  return it && it.type !== "connector" ? it.x : undefined;
};

beforeEach(() => {
  useBoardStore.getState().load(emptyDocState());
  useUiStore.setState({ selection: new Set(), editing: null, hoverId: null });
});

describe("history", () => {
  test("250 applies then 250 undos restore the initial doc", () => {
    const initial = useBoardStore.getState().doc;
    for (let i = 0; i < 250; i++) add(`s${i}`);
    expect(Object.keys(useBoardStore.getState().doc.items)).toHaveLength(250);
    for (let i = 0; i < 250; i++) useBoardStore.getState().undo();
    expect(useBoardStore.getState().doc).toEqual(initial);
  });

  test("history is capped at the limit", () => {
    for (let i = 0; i < HISTORY_LIMIT + 20; i++) add(`s${i}`);
    expect(useBoardStore.getState().past).toHaveLength(HISTORY_LIMIT);
  });

  test("a gesture of 60 drag frames is one undo step", () => {
    add("a");
    const s = useBoardStore.getState();
    s.beginGesture();
    s.beginGesture(); // nested begin is ignored
    for (let i = 1; i <= 60; i++) moveTo("a", i);
    s.endGesture("Move");
    expect(xOf("a")).toBe(60);
    expect(useBoardStore.getState().past).toHaveLength(2);
    useBoardStore.getState().undo();
    expect(xOf("a")).toBe(0);
  });

  test("a gesture that changes nothing records nothing; endGesture without begin is a no-op", () => {
    add("a");
    const before = useBoardStore.getState().past.length;
    useBoardStore.getState().endGesture("x");
    useBoardStore.getState().beginGesture();
    useBoardStore.getState().endGesture("x");
    expect(useBoardStore.getState().past).toHaveLength(before);
  });

  test("undo and redo are ignored during a gesture and when empty", () => {
    useBoardStore.getState().undo();
    useBoardStore.getState().redo();
    add("a");
    useBoardStore.getState().beginGesture();
    useBoardStore.getState().undo();
    expect(Object.keys(useBoardStore.getState().doc.items)).toEqual(["a"]);
    useBoardStore.getState().endGesture("x");
    useBoardStore.getState().undo();
    useBoardStore.getState().beginGesture();
    useBoardStore.getState().redo();
    expect(useBoardStore.getState().future).toHaveLength(1);
    useBoardStore.getState().endGesture("x");
  });

  test("redo restores, and a new apply clears the redo stack", () => {
    add("a");
    useBoardStore.getState().undo();
    useBoardStore.getState().redo();
    expect(useBoardStore.getState().doc.items.a).toBeDefined();
    useBoardStore.getState().undo();
    expect(useBoardStore.getState().future).toHaveLength(1);
    add("b");
    expect(useBoardStore.getState().future).toHaveLength(0);
  });

  test("an apply that changes nothing is not recorded and does not bump revision", () => {
    add("a");
    const { revision, past } = useBoardStore.getState();
    useBoardStore.getState().apply("Noop", () => {});
    expect(useBoardStore.getState().revision).toBe(revision);
    expect(useBoardStore.getState().past).toBe(past);
  });

  test("revision increments on apply, silent apply, undo and redo; load resets", () => {
    add("a");
    expect(useBoardStore.getState().revision).toBe(1);
    useBoardStore.getState().applySilent((d) => {
      d.canvas.viewport.zoom = 2;
    });
    expect(useBoardStore.getState().revision).toBe(2);
    expect(useBoardStore.getState().past).toHaveLength(1); // silent: no undo step
    useBoardStore.getState().applySilent(() => {}); // no change
    expect(useBoardStore.getState().revision).toBe(2);
    useBoardStore.getState().undo();
    useBoardStore.getState().redo();
    expect(useBoardStore.getState().revision).toBe(4);
    useBoardStore.getState().load(emptyDocState());
    expect(useBoardStore.getState().revision).toBe(0);
    expect(useBoardStore.getState().past).toHaveLength(0);
  });
});

describe("ui state pruning", () => {
  test("selection, editing and hover are pruned when items disappear", () => {
    add("a");
    add("b");
    useUiStore.getState().setSelection(["a", "b"]);
    useUiStore.setState({ editing: "a", hoverId: "a" });
    useBoardStore.getState().apply("Delete", (d) => {
      delete d.items.a;
      d.order = d.order.filter((id) => id !== "a");
    });
    const ui = useUiStore.getState();
    expect([...ui.selection]).toEqual(["b"]);
    expect(ui.editing).toBeNull();
    expect(ui.hoverId).toBeNull();
  });

  test("setEditing sets the editing id; unrelated doc changes leave UI state alone", () => {
    add("a");
    useUiStore.getState().setEditing("a");
    useBoardStore.getState().applySilent((d) => {
      d.canvas.grid = false;
    });
    expect(useUiStore.getState().editing).toBe("a");
  });
});

describe("connector selection", () => {
  const addConnector = (id: string, from: string, to: string) =>
    useBoardStore.getState().apply("Add connector", (d) => {
      d.items[id] = {
        id,
        type: "connector",
        source: { itemId: from },
        target: { itemId: to },
        routing: "straight",
        start: "none",
        end: "arrow",
        stroke: "slate.strong",
        strokeWidth: 2,
        strokeStyle: "solid",
      };
      d.order.push(id);
    });
  const selected = () => [...useUiStore.getState().selection].sort();

  beforeEach(() => {
    add("a");
    add("b");
    add("c");
    addConnector("k1", "a", "b");
    addConnector("k2", "b", "c");
  });

  test("selecting a connector while items are selected leaves only the connector", () => {
    useUiStore.getState().setSelection(["a", "b"]);
    useUiStore.getState().setSelection(["a", "b", "k1"]);
    expect(selected()).toEqual(["k1"]);
  });

  test("adding items while a connector is selected drops the connector", () => {
    useUiStore.getState().setSelection(["k1"]);
    useUiStore.getState().setSelection(["k1", "a"]);
    expect(selected()).toEqual(["a"]);
  });

  test("a marquee over items and connectors selects the items; connectors alone select one", () => {
    useUiStore.getState().setSelection(["a", "b", "c", "k1", "k2"]);
    expect(selected()).toEqual(["a", "b", "c"]);
    useUiStore.getState().setSelection([]);
    useUiStore.getState().setSelection(["k1", "k2"]);
    expect(selected()).toEqual(["k2"]);
  });

  test("several non-connector items still select together", () => {
    useUiStore.getState().setSelection(["a", "b", "c"]);
    expect(selected()).toEqual(["a", "b", "c"]);
  });
});
