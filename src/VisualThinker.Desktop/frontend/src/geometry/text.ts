// Single text layout engine (principle P-3). Lines are broken here, never by the renderer, so the screen and
// the export draw identical lines. Pure: no React, no DOM except the optional canvasMeasurer.
import type { Label, TextStyle } from "@/model/types";

export type FontFamily = "inter" | "hand";

export interface FontSpec {
  family: FontFamily;
  sizePx: number;
  bold: boolean;
  italic: boolean;
}

export interface Measurer {
  width(text: string, font: FontSpec): number;
}

export interface LaidOutRun {
  text: string;
  font: FontSpec;
  strike: boolean;
  href?: string;
  /** Visual left edge of the run, relative to the layout box. */
  x: number;
}

export interface LaidOutLine {
  runs: LaidOutRun[];
  width: number;
  /** y of the text baseline relative to the layout box top. */
  baseline: number;
  dir: "ltr" | "rtl";
  /** Anchor for a `<text>` element: the left edge for ltr lines, the right edge for rtl lines (see ADR 0001). */
  x: number;
}

export interface TextLayout {
  lines: LaidOutLine[];
  height: number;
  width: number;
}

export const SIZE_PX = { S: 12, M: 14, L: 18, XL: 24 } as const;
export const LINE_HEIGHT = 1.3;

export const FONT_STACK: Record<FontFamily, string> = {
  inter: "Inter, 'IBM Plex Sans Arabic', sans-serif",
  hand: "Caveat, 'IBM Plex Sans Arabic', sans-serif",
};

/** CSS font shorthand; used by both the canvas measurer and (as attributes) by TextBlock. */
export function cssFont(f: FontSpec): string {
  return `${f.italic ? "italic " : ""}${f.bold ? 700 : 400} ${f.sizePx}px ${FONT_STACK[f.family]}`;
}

/** Measures with a canvas 2D context using the same font string the renderer uses. */
export function canvasMeasurer(): Measurer {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is not available.");
  return {
    width(text, font) {
      ctx.font = cssFont(font);
      return ctx.measureText(text).width;
    },
  };
}

const RTL_RE = new RegExp("[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFE]", "u"); // escapes kept as text
const LETTER_RE = /\p{L}/u;

/** Direction from the first strong character; defaults to ltr. */
export function detectDirection(text: string): "ltr" | "rtl" {
  for (const ch of text) {
    if (RTL_RE.test(ch)) return "rtl";
    if (LETTER_RE.test(ch)) return "ltr";
  }
  return "ltr";
}

interface Piece {
  bold: boolean;
  italic: boolean;
  strike: boolean;
  href: string | undefined;
}

interface Token {
  text: string;
  piece: Piece;
  width: number;
  space: boolean;
}

export interface LayoutOptions {
  /** Overrides the size from the style, e.g. the mind map root (20 px bold). */
  sizePx?: number;
  bold?: boolean;
}

export function layoutText(
  label: Label,
  style: TextStyle,
  maxWidth: number,
  m: Measurer,
  options: LayoutOptions = {},
): TextLayout {
  if (label.every((r) => r.t === "")) return { lines: [], height: 0, width: 0 };
  const sizePx = options.sizePx ?? SIZE_PX[style.size];
  const lineHeight = sizePx * LINE_HEIGHT;
  const limit = Math.max(maxWidth, 1);
  const fontFor = (p: Piece): FontSpec => ({ family: style.font, sizePx, bold: p.bold, italic: p.italic });

  // 1. Paragraphs of pieces (explicit \n forces a break).
  const paragraphs: { text: string; piece: Piece }[][] = [[]];
  for (const run of label) {
    const piece: Piece = {
      bold: run.b ?? options.bold ?? style.bold ?? false,
      italic: run.i ?? style.italic ?? false,
      strike: run.s ?? false,
      href: run.href,
    };
    const parts = run.t.split("\n");
    parts.forEach((part, i) => {
      if (i > 0) paragraphs.push([]);
      if (part !== "") paragraphs.at(-1)!.push({ text: part, piece });
    });
  }

  const words = new Intl.Segmenter(undefined, { granularity: "word" });
  const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

  const lines: LaidOutLine[] = [];
  let maxLineWidth = 0;

  const emit = (tokens: Token[], dir: "ltr" | "rtl") => {
    while (tokens.length > 0 && tokens.at(-1)!.space) tokens.pop();
    // Merge neighbouring tokens that share a piece, then re-measure the merged text (keeps kerning).
    const merged: { text: string; piece: Piece }[] = [];
    for (const t of tokens) {
      const last = merged.at(-1);
      if (last && last.piece === t.piece) last.text += t.text;
      else merged.push({ text: t.text, piece: t.piece });
    }
    const measured = merged.map((r) => ({ ...r, width: m.width(r.text, fontFor(r.piece)) }));
    const width = measured.reduce((s, r) => s + r.width, 0);
    // Left and right mean start and end: they flip for right-to-left lines.
    const align =
      dir === "rtl" && style.align !== "center" ? (style.align === "left" ? "right" : "left") : style.align;
    const offset = align === "left" ? 0 : align === "right" ? limit - width : (limit - width) / 2;
    const runs: LaidOutRun[] = [];
    let cursor = dir === "rtl" ? offset + width : offset; // rtl: runs go right to left
    for (const r of measured) {
      const x = dir === "rtl" ? cursor - r.width : cursor;
      cursor = dir === "rtl" ? x : x + r.width;
      const run: LaidOutRun = { text: r.text, font: fontFor(r.piece), strike: r.piece.strike, x };
      if (r.piece.href !== undefined) run.href = r.piece.href;
      runs.push(run);
    }
    const index = lines.length;
    lines.push({
      runs,
      width,
      baseline: index * lineHeight + lineHeight / 2 + sizePx * 0.35,
      dir,
      x: dir === "rtl" ? offset + width : offset,
    });
    maxLineWidth = Math.max(maxLineWidth, width);
  };

  for (const para of paragraphs) {
    const dir = detectDirection(para.map((p) => p.text).join(""));
    let tokens: Token[] = [];
    let contentWidth = 0; // width up to the last non-space token
    let trailing = 0; // width of spaces after it

    const push = (t: Token) => {
      tokens.push(t);
      if (t.space) trailing += t.width;
      else {
        contentWidth += trailing + t.width;
        trailing = 0;
      }
    };
    const breakLine = () => {
      emit(tokens, dir);
      tokens = [];
      contentWidth = 0;
      trailing = 0;
    };

    if (para.length === 0) {
      // Blank line: keep the vertical space.
      emit([], dir);
      continue;
    }
    for (const part of para) {
      const font = fontFor(part.piece);
      for (const seg of words.segment(part.text)) {
        const text = seg.segment;
        const space = /^\s+$/u.test(text);
        const width = m.width(text, font);
        if (space) {
          push({ text, piece: part.piece, width, space });
          continue;
        }
        if (tokens.some((t) => !t.space) && contentWidth + trailing + width > limit) breakLine();
        if (width <= limit) {
          push({ text, piece: part.piece, width, space });
          continue;
        }
        // A word wider than the box: break by grapheme.
        let chunk = "";
        for (const g of graphemes.segment(text)) {
          const next = chunk + g.segment;
          if (chunk !== "" && contentWidth + trailing + m.width(next, font) > limit) {
            push({ text: chunk, piece: part.piece, width: m.width(chunk, font), space: false });
            breakLine();
            chunk = g.segment;
          } else chunk = next;
        }
        if (chunk !== "") push({ text: chunk, piece: part.piece, width: m.width(chunk, font), space: false });
      }
    }
    breakLine();
  }

  return { lines, height: lines.length * lineHeight, width: maxLineWidth };
}
