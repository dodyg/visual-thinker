// Plain-text outlines: Markdown headings and bullet lists, numbered lists, or just indented lines.
import type { MindMapItem } from "@/model/types";
import { mapToTree, toSingleRoot, type OutlineNode } from "./tree";

const BULLET = /^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/;
const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const TASK = /^\[[ xX]\]\s+/;

/** Width of leading whitespace, a tab counting as 4 spaces. */
function indentOf(s: string): number {
  let n = 0;
  for (const ch of s) {
    if (ch === " ") n += 1;
    else if (ch === "\t") n += 4;
    else break;
  }
  return n;
}

interface Line {
  level: number;
  text: string;
}

function readLines(source: string): Line[] {
  const out: Line[] = [];
  let inFence = false;
  // Markdown mixes headings (depth 1-6) with bullets nested below them: bullets sit one level below the last heading.
  let headingDepth = 0;
  const indents: number[] = [];
  for (const raw of source.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (/^\s*```/.test(raw)) {
      inFence = !inFence;
      continue;
    }
    if (inFence || raw.trim() === "") continue;
    const h = HEADING.exec(raw);
    if (h) {
      headingDepth = h[1]!.length;
      indents.length = 0;
      out.push({ level: headingDepth - 1, text: h[2]!.trim() });
      continue;
    }
    const b = BULLET.exec(raw);
    const indent = indentOf(b ? b[1]! : raw);
    const text = (b ? b[2]! : raw.trim()).replace(TASK, "").trim();
    // Map each distinct indentation to a depth, so 2-space, 4-space and tab outlines all work.
    while (indents.length > 0 && indents[indents.length - 1]! > indent) indents.pop();
    if (indents.length === 0 || indents[indents.length - 1]! < indent) indents.push(indent);
    out.push({ level: headingDepth + indents.length - 1, text });
  }
  return out;
}

/** Parses an outline into its top-level nodes. Skipped levels (a child two deeper than its parent) are tolerated. */
export function parseOutline(source: string): OutlineNode[] {
  const top: OutlineNode[] = [];
  const stack: { level: number; node: OutlineNode }[] = [];
  for (const { level, text } of readLines(source)) {
    const node: OutlineNode = { text, children: [] };
    while (stack.length > 0 && stack[stack.length - 1]!.level >= level) stack.pop();
    const parent = stack[stack.length - 1];
    (parent ? parent.node.children : top).push(node);
    stack.push({ level, node });
  }
  return top;
}

export const outlineToRoot = (source: string, rootText: string): OutlineNode | null =>
  toSingleRoot(parseOutline(source), rootText);

/** Markdown: the root is a heading, everything below is a nested bullet list. */
export function mapToMarkdown(map: MindMapItem): string {
  const root = mapToTree(map);
  const out = [`# ${root.text || "Mind map"}`, ""];
  const walk = (n: OutlineNode, depth: number) => {
    for (const c of n.children) {
      out.push(`${"  ".repeat(depth)}- ${c.text}`);
      walk(c, depth + 1);
    }
  };
  walk(root, 0);
  return out.join("\n") + "\n";
}
