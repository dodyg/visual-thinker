import { describe, expect, test } from "vitest";
import { OPEN_SHAPES, PATH_SHAPES, shapePath, TOPIC_SHAPES } from "./shapes";

describe("shapePath", () => {
  test.each(PATH_SHAPES)("%s is a closed path with finite numbers", (shape) => {
    const d = shapePath(shape, 120, 48);
    expect(d.startsWith("M")).toBe(true);
    expect(d).toContain("Z");
    expect(d).not.toMatch(/NaN|Infinity/);
  });
  test.each(OPEN_SHAPES)("%s is an open stroke with finite numbers", (shape) => {
    const d = shapePath(shape, 120, 48);
    expect(d.startsWith("M")).toBe(true);
    expect(d).not.toMatch(/NaN|Infinity/);
  });
  test("every picker shape is unique", () => expect(new Set(TOPIC_SHAPES).size).toBe(TOPIC_SHAPES.length));
});
