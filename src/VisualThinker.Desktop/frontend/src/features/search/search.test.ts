import { expect, test } from "vitest";
import { defaultShapeStyle, emptyDocState } from "@/model/defaults";
import { findMatches } from "./search";

test("search joins formatted runs and includes notes and connector labels in board order", () => {
  const doc = emptyDocState();
  const label = [{ t: "cafe" }, { t: "\u0301", b: true as const }];
  const box = { x: 0, y: 0, w: 160, h: 80, label };
  doc.items.a = {
    ...box,
    id: "a",
    type: "shape",
    kind: "rectangle",
    autoGrow: false,
    style: defaultShapeStyle(),
  };
  doc.items.b = { ...box, id: "b", type: "sticky", color: "butter", font: "inter" };
  doc.items.c = {
    id: "c",
    type: "connector",
    source: { itemId: "a" },
    target: { itemId: "b" },
    routing: "straight",
    start: "none",
    end: "arrow",
    stroke: "sky.base",
    strokeWidth: 1,
    strokeStyle: "solid",
    label: { text: label, t: 0.7 },
  };
  doc.order = ["b", "c", "a"];
  expect(findMatches(doc, " CAFÉ ")).toMatchObject(doc.order.map((itemId) => ({ itemId, snippet: "café" })));
  expect(findMatches(doc, "  ")).toEqual([]);
  expect(findMatches(doc, "missing")).toEqual([]);
});
