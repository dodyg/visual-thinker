import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vitest";

// vitest runs with the frontend folder as cwd.
const fontsDir = resolve(process.cwd(), "../../../fonts");

test("fonts.css references every TTF in /fonts", () => {
  const css = readFileSync(resolve(process.cwd(), "src/styles/fonts.css"), "utf8");
  const files = readdirSync(fontsDir).filter((f) => f.endsWith(".ttf"));
  expect(files.length).toBeGreaterThan(0);
  for (const f of files) expect(css).toContain(`@fonts/${f}`);
});
