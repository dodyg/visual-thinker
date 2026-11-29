import { describe, expect, test } from "vitest";
import { PATH_SHAPES, shapePath } from "./shapes";

describe("shapePath", () => {
  test.each(PATH_SHAPES)("%s is a closed path with finite numbers", (shape) => {
    const d = shapePath(shape, 120, 48);
    expect(d.startsWith("M")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
    expect(d).not.toMatch(/NaN|Infinity/);
  });
});
