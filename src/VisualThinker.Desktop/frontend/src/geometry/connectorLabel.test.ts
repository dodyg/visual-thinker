import { expect, test } from "vitest";
import { connectorPath } from "./connectors";
import { labelBox, LABEL_MAX_WIDTH, LABEL_PAD_X, LABEL_PAD_Y } from "./connectorLabel";
import type { Measurer } from "./text";

const m: Measurer = { width: (t, f) => [...t].length * f.sizePx * 0.5 };
const path = connectorPath("straight", { x: 0, y: 0 }, "right", { x: 400, y: 0 }, "left");

test("an empty label has no box", () => {
  expect(labelBox([], path, 0.5, m)).toBeNull();
  expect(labelBox([{ t: "" }], path, 0.5, m)).toBeNull();
});

test("the box is centred on the point at t and padded around the text", () => {
  const b = labelBox([{ t: "Yes" }], path, 0.5, m)!;
  const textW = 3 * 14 * 0.5; // 21
  expect(b.rect.w).toBeCloseTo(Math.ceil(textW) + 1 + 2 * LABEL_PAD_X, 6);
  expect(b.rect.x + b.rect.w / 2).toBeCloseTo(200, 6);
  expect(b.rect.y + b.rect.h / 2).toBeCloseTo(0, 6);
  expect(b.rect.h).toBeCloseTo(b.layout.height + 2 * LABEL_PAD_Y, 6);
  expect(b.textX).toBe(b.rect.x + LABEL_PAD_X);
});

test("moving t slides the box along the route", () => {
  const a = labelBox([{ t: "x" }], path, 0.25, m)!;
  const b = labelBox([{ t: "x" }], path, 0.75, m)!;
  expect(b.rect.x - a.rect.x).toBeCloseTo(200, 6);
});

test("long text wraps at the maximum width", () => {
  const b = labelBox([{ t: "word ".repeat(30) }], path, 0.5, m)!;
  expect(b.layout.lines.length).toBeGreaterThan(1);
  expect(b.rect.w).toBeLessThanOrEqual(LABEL_MAX_WIDTH + 2 * LABEL_PAD_X);
});
