import type { Draft } from "immer";
import { fittedHeight } from "@/geometry/autogrow";
import type { Measurer } from "@/geometry/text";
import { DEFAULT_SIZES, defaultShapeStyleFor } from "@/model/defaults";
import { newId } from "@/model/ids";
import type { DocState, Hue, Id, Label, ShapeItem, ShapeKind } from "@/model/types";
import { getMeasurer } from "@/canvas/measurer";
import { useBoardStore } from "../boardStore";

export const GRID = 8;
export const snap = (v: number, step = GRID) => Math.round(v / step) * step;

/** Grows every autoGrow shape among `ids` to fit its label, inside an existing recipe. */
export function growShapes(d: Draft<DocState>, ids: Iterable<Id>, m: Measurer): void {
  for (const id of ids) {
    const item = d.items[id];
    if (item?.type !== "shape" || !item.autoGrow) continue;
    const h = fittedHeight(item as ShapeItem, m);
    if (h !== item.h) item.h = h;
  }
}

/** Creates a shape centred on (cx, cy), snapped to 8 px, on top of the z-order. Returns its id. */
export function addShape(kind: ShapeKind, cx: number, cy: number, hue: Hue = "sky"): Id {
  const { w, h } = DEFAULT_SIZES[kind];
  const id = newId();
  const item: ShapeItem = {
    id,
    type: "shape",
    kind,
    x: snap(cx - w / 2),
    y: snap(cy - h / 2),
    w,
    h,
    style: defaultShapeStyleFor(kind, hue),
    label: [],
    autoGrow: true,
  };
  useBoardStore.getState().apply("Add shape", (d) => {
    d.items[id] = item;
    d.order.push(id);
  });
  return id;
}

export function deleteItems(ids: Iterable<Id>): void {
  const set = new Set(ids);
  if (set.size === 0) return;
  useBoardStore.getState().apply("Delete", (d) => {
    // Connectors attached to a deleted item go with it.
    for (const id of Object.keys(d.items)) {
      const it = d.items[id];
      if (it?.type === "connector" && (set.has(it.source.itemId) || set.has(it.target.itemId))) set.add(id);
    }
    for (const id of set) delete d.items[id];
    d.order = d.order.filter((id) => !set.has(id));
  });
}

export type Arrange = "front" | "forward" | "backward" | "back";

/** Reorders the z-order of the selected items, keeping their relative order. */
export function arrange(ids: Iterable<Id>, how: Arrange): void {
  const set = new Set(ids);
  useBoardStore.getState().apply("Arrange", (d) => {
    const order = d.order;
    const selected = order.filter((id) => set.has(id));
    if (selected.length === 0) return;
    if (how === "front" || how === "back") {
      const rest = order.filter((id) => !set.has(id));
      d.order = how === "front" ? [...rest, ...selected] : [...selected, ...rest];
      return;
    }
    const next = [...order];
    const dir = how === "forward" ? 1 : -1;
    const indices = how === "forward" ? [...next.keys()].reverse() : [...next.keys()];
    for (const i of indices) {
      const id = next[i]!;
      const j = i + dir;
      if (set.has(id) && j >= 0 && j < next.length && !set.has(next[j]!)) {
        [next[i], next[j]] = [next[j]!, next[i]!];
      }
    }
    d.order = next;
  });
}

export function setLabel(id: Id, label: Label, m: Measurer = getMeasurer()): void {
  useBoardStore.getState().apply("Edit text", (d) => {
    const item = d.items[id];
    if (item?.type !== "shape" && item?.type !== "sticky") return;
    item.label = label;
    growShapes(d, [id], m);
  });
}
