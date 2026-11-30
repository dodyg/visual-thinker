import { expect, test } from "vitest";
import { buildPresentationHtml } from "./exportHtml";

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600"><rect width="800" height="600"/></svg>';
const slides = [
  { title: "Overview", rect: { x: 0, y: 0, w: 800, h: 600 } },
  { title: "</script><b>Bad & \"quoted\"", rect: { x: 100, y: 100, w: 480, h: 300 } },
];
const build = (extra = {}) =>
  buildPresentationHtml({ svg, slides, title: "My <board>", background: "#ffffff", dark: false, rtl: false, ...extra });

test("the page is standalone: one document, no external files", () => {
  const html = build();
  expect(html.startsWith("<!doctype html>")).toBe(true);
  expect(html).not.toMatch(/(?:src|href)="https?:/);
  expect(html).not.toMatch(/<link\b/);
});

test("the board SVG fills the page and keeps its content", () => {
  const html = build();
  expect(html).toContain('<svg id="board"');
  expect(html).not.toMatch(/<svg id="board"[^>]*\swidth=/);
  expect(html).toContain('viewBox="0 0 800 600"');
  expect(html).toContain('<rect width="800" height="600"/>');
});

test("titles cannot break out of the markup or the script", () => {
  const html = build();
  expect(html).toContain("<title>My &lt;board&gt;</title>");
  const json = /<script id="slides" type="application\/json">([\s\S]*?)<\/script>/.exec(html)![1]!;
  expect(json).not.toContain("</");
  const parsed = JSON.parse(json) as Array<{ title: string; rect: { w: number } }>;
  expect(parsed.map((s) => s.title)).toEqual(["Overview", slides[1]!.title]);
  expect(parsed[1]!.rect.w).toBe(480);
});

test("direction and colours follow the board", () => {
  expect(build({ rtl: true })).toContain('dir="rtl"');
  expect(build({ dark: true, background: "#1e1e22" })).toContain("--bg:#1e1e22;--fg:#e8e8ea");
});
