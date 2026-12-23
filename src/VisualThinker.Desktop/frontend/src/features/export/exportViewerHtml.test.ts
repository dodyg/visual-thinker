import { expect, test } from "vitest";
import { buildViewerHtml } from "./exportViewerHtml";

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600"><rect width="800" height="600"/></svg>';
const build = (extra = {}) => buildViewerHtml({ svg, title: "My <board>", background: "#ffffff", dark: false, rtl: false, ...extra });

test("the page is standalone: one document, no external files", () => {
  const html = build();
  expect(html.startsWith("<!doctype html>")).toBe(true);
  expect(html).not.toMatch(/(?:src|href)="https?:/);
  expect(html).not.toMatch(/<link\b/);
});

test("it has the board, zoom controls and a mini map", () => {
  const html = build();
  expect(html).toContain('<svg id="board"');
  expect(html).not.toMatch(/<svg id="board"[^>]*\swidth=/);
  expect(html).toContain('<rect width="800" height="600"/>');
  for (const id of ["in", "out", "fit", "map", "mapbtn"]) expect(html).toContain(`id="${id}"`);
});

test("the title is escaped, and direction and colours follow the board", () => {
  expect(build()).toContain("<title>My &lt;board&gt;</title>");
  expect(build()).toContain('<meta name="title" content="My &lt;board&gt;">');
  expect(build({ rtl: true })).toContain('<html lang="en" dir="rtl">');
  expect(build({ dark: true, background: "#1e1e22" })).toContain("--bg:#1e1e22;--fg:#e8e8ea");
});

test("a background picture covers the window and the mini map, not just the board", () => {
  const html = build({ backdrop: "data:image/png;base64,AAAA" });
  expect(html).toContain('--backdrop:url("data:image/png;base64,AAAA");');
  expect(html).toMatch(/body\{background:var\(--bg\) var\(--backdrop,none\) center\/cover/);
  expect(html).toMatch(/#map\{[^}]*var\(--backdrop,none\) center\/cover/);
  expect(build()).not.toContain("--backdrop:");
});
