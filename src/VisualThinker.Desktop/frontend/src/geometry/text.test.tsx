import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import type { Label, TextStyle } from "@/model/types";
import { TextBlock } from "@/visuals/TextBlock";
import { cssFont, detectDirection, layoutText, type Measurer } from "./text";

/** Every character is 0.6 x the font size wide. */
const fake: Measurer = { width: (text, f) => [...text].length * f.sizePx * 0.6 };
const style = (over: Partial<TextStyle> = {}): TextStyle => ({
  size: "M",
  align: "left",
  font: "inter",
  ...over,
});
const L = (t: string): Label => [{ t }];
const texts = (l: ReturnType<typeof layoutText>) => l.lines.map((x) => x.runs.map((r) => r.text).join(""));

// M = 14 px, so a character is 8.4 px wide and "aaaa " fits in 50 px (4 chars = 33.6).
describe("layoutText wrapping", () => {
  test("wraps at word boundaries and trims trailing spaces", () => {
    const out = layoutText(L("aaaa bbbb cccc"), style(), 50, fake);
    expect(texts(out)).toEqual(["aaaa", "bbbb", "cccc"]);
    expect(out.height).toBeCloseTo(3 * 14 * 1.3);
  });

  test("keeps words together when they fit", () => {
    expect(texts(layoutText(L("aa bb cc"), style(), 100, fake))).toEqual(["aa bb cc"]);
  });

  test("breaks a word wider than the box by grapheme", () => {
    const out = layoutText(L("abcdefghijkl"), style(), 50, fake);
    expect(texts(out)).toEqual(["abcde", "fghij", "kl"]);
    expect(out.lines.every((l) => l.width <= 50)).toBe(true);
  });

  test("breaks a long word that follows other text on the same line", () => {
    expect(texts(layoutText(L("ab abcdefghijkl"), style(), 50, fake))).toEqual([
      "ab",
      "abcde",
      "fghij",
      "kl",
    ]);
  });

  test("explicit newlines force breaks and blank lines keep their height", () => {
    const out = layoutText(L("a\n\nb"), style(), 200, fake);
    expect(texts(out)).toEqual(["a", "", "b"]);
  });

  test("newline inside a multi-run label", () => {
    const out = layoutText([{ t: "a\nb", b: true }, { t: " c" }], style(), 200, fake);
    expect(texts(out)).toEqual(["a", "b c"]);
  });

  test("empty label has no lines", () => {
    const out = layoutText([], style(), 100, fake);
    expect(out).toEqual({
      lines: [{ runs: [], width: 0, baseline: expect.any(Number), dir: "ltr", x: 0 }],
      height: 18.2,
      width: 0,
    });
  });

  test("a non-positive width is treated as 1 and still terminates", () => {
    expect(layoutText(L("ab"), style(), 0, fake).lines.length).toBe(2);
  });
});

describe("layoutText runs and fonts", () => {
  test("styles come from runs, falling back to the style", () => {
    const out = layoutText(
      [
        { t: "a", b: true },
        { t: "b", i: true, s: true },
        { t: "c", href: "https://x.test" },
      ],
      style({ italic: true }),
      500,
      fake,
    );
    const [a, b, c] = out.lines[0]!.runs;
    expect(a!.font).toMatchObject({ bold: true, italic: true });
    expect(b).toMatchObject({ strike: true, font: { bold: false, italic: true } });
    expect(c).toMatchObject({ href: "https://x.test", strike: false });
  });

  test("adjacent text of the same run is merged into one run", () => {
    expect(layoutText(L("one two three"), style(), 500, fake).lines[0]!.runs).toHaveLength(1);
  });

  test("size options override the style", () => {
    const out = layoutText(L("a"), style({ bold: true }), 100, fake, { sizePx: 20, bold: true });
    expect(out.lines[0]!.runs[0]!.font).toMatchObject({ sizePx: 20, bold: true });
    expect(out.height).toBeCloseTo(26);
  });

  test("sizes S, L and XL", () => {
    expect(layoutText(L("a"), style({ size: "S" }), 100, fake).height).toBeCloseTo(12 * 1.3);
    expect(layoutText(L("a"), style({ size: "L" }), 100, fake).height).toBeCloseTo(18 * 1.3);
    expect(layoutText(L("a"), style({ size: "XL" }), 100, fake).height).toBeCloseTo(24 * 1.3);
  });

  test("css font string includes style, weight, size and the fallback stack", () => {
    expect(cssFont({ family: "hand", sizePx: 18, bold: true, italic: true })).toBe(
      "italic 700 18px Caveat, 'IBM Plex Sans Arabic', sans-serif",
    );
    expect(cssFont({ family: "inter", sizePx: 14, bold: false, italic: false })).toMatch(/^400 14px Inter/);
  });
});

describe("alignment and direction", () => {
  const width = 4 * 8.4;
  test("left, center and right place ltr lines", () => {
    expect(layoutText(L("aaaa"), style({ align: "left" }), 100, fake).lines[0]!.x).toBe(0);
    expect(layoutText(L("aaaa"), style({ align: "center" }), 100, fake).lines[0]!.x).toBeCloseTo(
      (100 - width) / 2,
    );
    expect(layoutText(L("aaaa"), style({ align: "right" }), 100, fake).lines[0]!.x).toBeCloseTo(100 - width);
  });

  test("detects direction from the first strong character", () => {
    expect(detectDirection("مرحبا")).toBe("rtl");
    expect(detectDirection("123 abc")).toBe("ltr");
    expect(detectDirection("  123 مرحبا")).toBe("rtl");
    expect(detectDirection("")).toBe("ltr");
    expect(detectDirection("12")).toBe("ltr");
  });

  test("rtl lines anchor at the right edge and flip start and end alignment", () => {
    const text = "مرحبا";
    const w = 5 * 8.4;
    const start = layoutText(L(text), style({ align: "left" }), 100, fake).lines[0]!;
    expect(start.dir).toBe("rtl");
    expect(start.x).toBeCloseTo(100); // 'left' means start, which is the right edge in rtl
    const end = layoutText(L(text), style({ align: "right" }), 100, fake).lines[0]!;
    expect(end.x).toBeCloseTo(w);
    const mid = layoutText(L(text), style({ align: "center" }), 100, fake).lines[0]!;
    expect(mid.x).toBeCloseTo((100 - w) / 2 + w);
  });

  test("rtl runs are placed right to left", () => {
    const out = layoutText([{ t: "مرحبا" }, { t: " عالم", b: true }], style({ align: "left" }), 200, fake);
    const [first, second] = out.lines[0]!.runs;
    expect(first!.x).toBeGreaterThan(second!.x);
  });
});

describe("TextBlock", () => {
  test("renders one text element per line with runs, rtl direction and decorations", () => {
    const layout = layoutText(
      [{ t: "مرحبا" }, { t: "\nplain " }, { t: "link", href: "https://x.test" }, { t: " gone", s: true }],
      style(),
      300,
      fake,
    );
    const html = renderToStaticMarkup(
      <TextBlock layout={layout} x={10} y={20} color="#112233" linkColor="#0000ff" />,
    );
    expect(html.match(/<text /g)).toHaveLength(2);
    expect(html).toContain('direction="rtl"');
    expect(html).toContain('text-decoration="underline"');
    expect(html).toContain('text-decoration="line-through"');
    expect(html).toContain('fill="#0000ff"');
    expect(html).toContain('fill="#112233"');
  });
});
