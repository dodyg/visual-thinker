// A tiny board (or an empty one) for the share dialog's tests.
import { DEFAULT_SIZES, defaultShapeStyleFor, emptyDocState } from "@/model/defaults";
import type { DocState } from "@/model/types";

export function defaultDocShape(withShape = true): DocState {
  const d = emptyDocState();
  if (withShape) {
    d.items.a = {
      id: "a",
      type: "shape",
      kind: "rectangle",
      x: 0,
      y: 0,
      ...DEFAULT_SIZES.rectangle,
      style: defaultShapeStyleFor("rectangle"),
      label: [{ t: "Hi" }],
      autoGrow: false,
    };
    d.order.push("a");
  }
  return d;
}
