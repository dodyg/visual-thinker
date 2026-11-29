import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import ar from "./ar.json";
import en from "./en.json";
import { isRtl, languageFromLocale, translate } from "./i18n";

test("every key exists in both dictionaries and no Arabic value is empty", () => {
  expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
  for (const [k, v] of Object.entries(ar)) expect(v.trim(), k).not.toBe("");
});

test("placeholders in English survive in Arabic", () => {
  const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const k of Object.keys(en)) expect(holes((ar as Record<string, string>)[k]!), k).toBe(holes((en as Record<string, string>)[k]!));
});

test("translate falls back to English then to the key, and fills variables", () => {
  expect(translate("ar", "flow.yes")).toBe(ar["flow.yes"]);
  expect(translate("fr", "flow.yes")).toBe("Yes");
  expect(translate("en", "no.such.key")).toBe("no.such.key");
  expect(translate("en", "x {n}" as never, { n: 3 })).toBe("x {n}".replace("{n}", "3"));
});

test("Arabic is right to left; locales map to a supported language", () => {
  expect(isRtl("ar")).toBe(true);
  expect(isRtl("en")).toBe(false);
  expect(languageFromLocale("ar-EG")).toBe("ar");
  expect(languageFromLocale("en-US")).toBe("en");
  expect(languageFromLocale("fr")).toBe("en");
  expect(languageFromLocale(undefined)).toBe("en");
});

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === "ui" ? [] : sources(p);
    return /\.tsx$/.test(n) && !/\.test\./.test(n) ? [p] : [];
  });
}

test("no raw English text in JSX in components, canvas or features (use t())", () => {
  const offenders: string[] = [];
  for (const root of ["src/components", "src/canvas", "src/features"])
    for (const file of sources(root))
      readFileSync(file, "utf-8")
        .split(/\r?\n/)
        .forEach((line, i) => {
          if (/>\s*[A-Za-z][A-Za-z ,.'!?:-]{2,}\s*</.test(line) && !/=>|<[A-Za-z]+>[^<]*<\/[a-z]+>\s*[;,)]?\s*$/.test(line.replace(/\{[^}]*\}/g, "")))
            offenders.push(`${file}:${i + 1}: ${line.trim()}`);
        });
  expect(offenders).toEqual([]);
});
