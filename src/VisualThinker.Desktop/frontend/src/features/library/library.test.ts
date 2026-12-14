import { beforeEach, expect, test } from "vitest";
import { setMeasurerForTests } from "@/canvas/measurer";
import { emptyDocState } from "@/model/defaults";
import { deserialize, serialize } from "@/model/serialize";
import { api } from "@/rpc/api";
import { addConnector } from "@/store/actions/connectors";
import { addShape, setLabel } from "@/store/actions/items";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { builtins } from "./catalog";
import { capture, place, thumbnail } from "./components";
import { filterEntries } from "./library";

const board = useBoardStore.getState;
const get = (id: string) => builtins.find((e) => e.id === id)!;
beforeEach(() => {
  setMeasurerForTests({ width: (t, f) => [...t].length * f.sizePx * 0.6 });
  board().load(emptyDocState());
  useUiStore.setState({ selection: new Set(), enteredGroup: null, editing: null, presentation: null });
});

test("catalog IDs are unique and recent and filtered results preserve their intended order", () => {
  expect(new Set(builtins.map((e) => e.id)).size).toBe(builtins.length);
  const ids = ["uml-class", "aws-ec2"];
  expect(filterEntries(builtins, "recent", "", [], ids).map((e) => e.id)).toEqual(ids);
  expect(filterEntries(builtins, "favorites", "compute AWS", ids, [])).toEqual([get("aws-ec2")]);
  expect(filterEntries(builtins, "all", "google cloud", [], [])).toHaveLength(16);
});

test("only known symbol IDs survive document validation", async () => {
  const [id] = await place(get("aws-ec2"), api, { x: 100, y: 100 });
  const json = serialize(board().doc, { name: "VisualThinker", version: "0.1.0" });
  expect(deserialize(json).state.items[id!]).toMatchObject({ symbol: "aws-ec2" });
  expect(deserialize(json.replace("aws-ec2", "unknown-icon")).state.items[id!]).not.toHaveProperty("symbol");
});

test("a reused class remains editable and independent of its source and library", async () => {
  const original = await place(get("uml-class"), api, { x: 100, y: 100 });
  const saved = capture("Customer", "Entities");
  const copy = await place(saved, api, { x: 500, y: 100 });
  expect(copy).toHaveLength(3);
  expect(board().doc.items[copy[0]!]!.groupId).not.toBe(board().doc.items[original[0]!]!.groupId);
  setLabel(copy[0]!, [{ t: "Supplier" }]);
  expect(board().doc.items[original[0]!]).toMatchObject({ label: [{ t: "Customer" }] });
  expect(saved.fragment.items[0]).toMatchObject({ label: [{ t: "Customer" }] });
  expect(decodeURIComponent(thumbnail(saved, "light")!)).toContain("Customer");
});

test("only internal connectors travel to another board and their bends move with them", async () => {
  const a = addShape("rectangle", 100, 100),
    b = addShape("rectangle", 400, 100),
    c = addShape("rectangle", 700, 100);
  const edge = addConnector({ itemId: a }, { itemId: b })!;
  addConnector({ itemId: b }, { itemId: c });
  board().apply("Bend", (d) => {
    const i = d.items[edge];
    if (i?.type === "connector") i.bend = { x: 200, y: 200 };
  });
  useUiStore.getState().setSelection([a, b]);
  const saved = capture("Pair", "Network");
  const first = board().doc.items[a];
  board().load(emptyDocState());
  const ids = await place(saved, api, { x: 800, y: 400 });
  expect(ids).toHaveLength(3);
  const moved = board().doc.items[ids[0]!];
  if (first?.type !== "shape" || moved?.type !== "shape") throw new Error("Missing shape");
  expect(board().doc.items[ids[2]!]).toMatchObject({
    source: { itemId: ids[0] },
    target: { itemId: ids[1] },
    bend: { x: 200 + moved.x - first.x, y: 200 + moved.y - first.y },
  });
  board().undo();
  expect(board().doc.order).toEqual([]);
});
