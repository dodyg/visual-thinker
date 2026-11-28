import { describe, expect, test } from "vitest";
import type { ShapeKind } from "@/model/types";
import { shapePath } from "./shapes";

const KINDS: ShapeKind[] = [
  "rectangle",
  "roundedRectangle",
  "ellipse",
  "circle",
  "diamond",
  "triangle",
  "hexagon",
  "parallelogram",
  "cylinder",
  "text",
  "pill",
  "document",
  "smallCircle",
];

describe("shapePath", () => {
  test.each(KINDS)("%s at 160x80 matches its snapshot", (kind) => {
    expect(shapePath(kind, 160, 80, 8)).toMatchSnapshot();
  });

  test.each(KINDS)("%s has a text box inside the shape bounds", (kind) => {
    const { textBox } = shapePath(kind, 160, 80, 8);
    expect(textBox.x).toBeGreaterThanOrEqual(0);
    expect(textBox.y).toBeGreaterThanOrEqual(0);
    expect(textBox.x + textBox.w).toBeLessThanOrEqual(160.01);
    expect(textBox.y + textBox.h).toBeLessThanOrEqual(80.01);
    expect(textBox.w).toBeGreaterThan(0);
    expect(textBox.h).toBeGreaterThan(0);
  });

  test("text has no outline; every other kind has one", () => {
    expect(shapePath("text", 160, 40).d).toBe("");
    for (const k of KINDS.filter((k) => k !== "text")) expect(shapePath(k, 160, 80).d).not.toBe("");
  });

  test("rectangle ignores the corner radius, roundedRectangle uses it and clamps it", () => {
    expect(shapePath("rectangle", 100, 50, 16).d).toBe("M0 0H100V50H0Z");
    expect(shapePath("roundedRectangle", 100, 50, 16).d).toContain("A16 16");
    expect(shapePath("roundedRectangle", 100, 20, 16).d).toContain("A10 10"); // clamped to h/2
    expect(shapePath("roundedRectangle", 100, 50, 0).d).toBe("M0 0H100V50H0Z");
  });

  test("circle uses the smaller side; the text box for diamond is the central half", () => {
    expect(shapePath("circle", 160, 80).d).toContain("A40 40");
    expect(shapePath("diamond", 140, 100).textBox).toEqual({ x: 35, y: 25, w: 70, h: 50 });
  });

  test("cylinder cap height is min(20% of h, 24); the text box excludes the cap", () => {
    expect(shapePath("cylinder", 100, 100).textBox.y).toBe(20);
    expect(shapePath("cylinder", 100, 400).textBox.y).toBe(24);
  });

  test("pill is fully rounded; document box excludes the wave", () => {
    expect(shapePath("pill", 160, 64).d).toContain("A32 32");
    expect(shapePath("document", 160, 90).textBox.h).toBe(72);
  });
});
