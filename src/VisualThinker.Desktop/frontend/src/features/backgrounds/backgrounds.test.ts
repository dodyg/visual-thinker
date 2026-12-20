import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import en from "@/features/i18n/en.json";
import { validateDoc } from "@/model/validate";
import { BACKGROUND_GROUPS, BACKGROUNDS, loadBackground, cachedBackground } from "./backgrounds";

const dir = join(__dirname, "images");

test("there are at least 30 backgrounds, each with a picture, a name and a group", () => {
  expect(BACKGROUNDS.length).toBeGreaterThanOrEqual(30);
  expect(new Set(BACKGROUNDS.map((b) => b.id)).size).toBe(BACKGROUNDS.length);
  expect(readdirSync(dir).filter((f) => f.endsWith(".svg")).length).toBe(BACKGROUNDS.length);
  for (const b of BACKGROUNDS) {
    expect(existsSync(join(dir, `${b.id}.svg`)), b.id).toBe(true);
    expect(readFileSync(join(dir, `${b.id}.svg`), "utf-8").startsWith("<svg"), b.id).toBe(true);
    expect((en as Record<string, string>)[`bg.${b.id}`], b.id).toBeTruthy();
    expect(BACKGROUND_GROUPS).toContain(b.group);
  }
  for (const g of BACKGROUND_GROUPS) expect((en as Record<string, string>)[`bg.group.${g}`], g).toBeTruthy();
});

test("a background loads as a data URI and is then cached; an unknown id loads nothing", async () => {
  const uri = await loadBackground(BACKGROUNDS[0]!.id);
  expect(uri).toMatch(/^data:image\/svg\+xml/);
  expect(cachedBackground(BACKGROUNDS[0]!.id)).toBe(uri);
  expect(await loadBackground("nope")).toBeNull();
});

test("the board file keeps a well-formed background id and drops a malformed one", () => {
  expect(validateDoc({ canvas: { background: "scene-hills" } }).doc.canvas.background).toBe("scene-hills");
  expect(validateDoc({ canvas: { background: "../x" } }).doc.canvas.background).toBeUndefined();
  expect(validateDoc({ canvas: { background: 5 } }).doc.canvas.background).toBeUndefined();
  expect(validateDoc({ canvas: {} }).doc.canvas.background).toBeUndefined();
});
