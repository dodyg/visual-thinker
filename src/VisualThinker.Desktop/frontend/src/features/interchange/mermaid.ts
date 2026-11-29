// A small, forgiving reader for Mermaid `flowchart` / `graph` and `mindmap` diagrams. It covers the common syntax
// (node shapes, link types, link labels, chains, `A & B` groups) and reports the lines it could not read instead of
// failing. Subgraphs are flattened: their nodes and links are read, the grouping box is not drawn.
import type { ShapeKind } from "@/model/types";
import type { OutlineNode } from "./tree";

export type Direction = "TD" | "LR";

export interface FlowNode {
  id: string;
  text: string;
  kind: ShapeKind;
}

export interface FlowEdge {
  from: string;
  to: string;
  text: string;
  dashed: boolean;
  arrow: boolean;
}

export interface FlowGraph {
  direction: Direction;
  nodes: FlowNode[];
  edges: FlowEdge[];
  /** Lines that were not understood (shown to the person, never fatal). */
  skipped: string[];
}

const stripQuotes = (s: string): string => {
  const t = s.trim();
  return t.length >= 2 && t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1) : t;
};

const cleanText = (s: string): string =>
  stripQuotes(s)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();

/** Opening and closing brackets of Mermaid node shapes; longer openers are listed first so `((` wins over `(`. */
const SHAPES: { open: string; close: string; kind: ShapeKind }[] = [
  { open: "(((", close: ")))", kind: "smallCircle" },
  { open: "((", close: "))", kind: "circle" },
  { open: "([", close: "])", kind: "pill" },
  { open: "[(", close: ")]", kind: "cylinder" },
  { open: "[[", close: "]]", kind: "rectangle" },
  { open: "{{", close: "}}", kind: "hexagon" },
  { open: "[/", close: "/]", kind: "parallelogram" },
  { open: "[\\", close: "\\]", kind: "parallelogram" },
  { open: "[/", close: "\\]", kind: "parallelogram" },
  { open: "[\\", close: "/]", kind: "parallelogram" },
  { open: "{", close: "}", kind: "diamond" },
  { open: "(", close: ")", kind: "roundedRectangle" },
  { open: ">", close: "]", kind: "document" },
  { open: "[", close: "]", kind: "rectangle" },
];

const ID = /^[A-Za-z0-9_À-￿][A-Za-z0-9_À-￿]*(?:-[A-Za-z0-9_À-￿]+)*/;

interface ReadNode {
  node: FlowNode;
  rest: string;
  hasText: boolean;
}

/** Reads `id`, `id[text]`, `id(text)`, `id{text}` ... at the start of `s`; returns the node and the rest. */
function readNode(s: string): ReadNode | null {
  const src = s.trimStart();
  const m = ID.exec(src);
  if (!m) return null;
  const id = m[0];
  let rest = src.slice(id.length);
  for (const shape of SHAPES) {
    if (!rest.startsWith(shape.open)) continue;
    // The closing bracket is the first occurrence outside quotes.
    let quoted = false;
    let end = -1;
    for (let i = shape.open.length; i < rest.length; i++) {
      if (rest[i] === '"') quoted = !quoted;
      if (!quoted && rest.startsWith(shape.close, i)) {
        end = i;
        break;
      }
    }
    if (end < 0) continue;
    const text = cleanText(rest.slice(shape.open.length, end));
    rest = rest.slice(end + shape.close.length).replace(/^:::[\w-]+/, "");
    return { node: { id, text: text || id, kind: shape.kind }, rest, hasText: true };
  }
  rest = rest.replace(/^:::[\w-]+/, "");
  return { node: { id, text: id, kind: "rectangle" }, rest, hasText: false };
}

interface Link {
  text: string;
  dashed: boolean;
  arrow: boolean;
  rest: string;
}

/** A link: `-->` `---` `-.->` `==>` `--o` `--x`, with text as `-->|text|` or `-- text -->`. */
function readLink(s: string): Link | null {
  const src = s.trimStart();
  const spaced = /^(--|==|-\.)\s+(.+?)\s+(--+|==+|\.-+)([>ox]?)/.exec(src);
  if (spaced) {
    const [whole, open, text, , head] = spaced;
    return {
      text: cleanText(text!),
      dashed: open === "-.",
      arrow: head !== "",
      rest: src.slice(whole.length),
    };
  }
  const plain = /^<?(--+|==+|-\.+-+|-\.+)([>ox]?)/.exec(src);
  if (!plain) return null;
  const token = plain[1]!;
  const head = plain[2]!;
  let rest = src.slice(plain[0].length);
  let text = "";
  const label = /^\s*\|([^|]*)\|/.exec(rest);
  if (label) {
    text = cleanText(label[1]!);
    rest = rest.slice(label[0].length);
  }
  return { text, dashed: token.includes("."), arrow: head !== "", rest };
}

const IGNORED = /^(subgraph\b|end$|direction\b|classDef\b|class\b|style\b|linkStyle\b|click\b)/i;

/** Parses the text of a `flowchart` / `graph` diagram. Null when it does not start like one or has no nodes. */
export function parseFlowchart(source: string): FlowGraph | null {
  const rows = source
    .replace(/^\uFEFF/, "")
    .split(/\r?\n|;/)
    .map((l) => l.replace(/%%.*$/, "").trim())
    .filter((l) => l !== "");
  const header = /^(?:flowchart|graph)(?:\s+(TB|TD|BT|RL|LR))?\s*$/i.exec(rows[0] ?? "");
  if (!header) return null;
  const dir = (header[1] ?? "TD").toUpperCase();
  const graph: FlowGraph = { direction: dir === "LR" || dir === "RL" ? "LR" : "TD", nodes: [], edges: [], skipped: [] };
  const byId = new Map<string, FlowNode>();

  const remember = (n: FlowNode, hasText: boolean): string => {
    const known = byId.get(n.id);
    if (!known) {
      byId.set(n.id, n);
      graph.nodes.push(n);
    } else if (hasText) {
      known.text = n.text;
      known.kind = n.kind;
    }
    return n.id;
  };

  for (const row of rows.slice(1)) {
    if (IGNORED.test(row)) continue;
    let group: string[] = [];
    let rest = row;
    let ok = true;
    let pending: Link | null = null;
    while (rest.trim() !== "") {
      const ids: string[] = [];
      for (;;) {
        const read = readNode(rest);
        if (!read) {
          ok = false;
          break;
        }
        ids.push(remember(read.node, read.hasText));
        rest = read.rest;
        // `A & B --> C` is shorthand for every pairing.
        const amp = /^\s*&\s*/.exec(rest);
        if (!amp) break;
        rest = rest.slice(amp[0].length);
      }
      if (!ok) break;
      if (pending) {
        for (const from of group)
          for (const to of ids)
            graph.edges.push({ from, to, text: pending.text, dashed: pending.dashed, arrow: pending.arrow });
      }
      group = ids;
      if (rest.trim() === "") break;
      const link = readLink(rest);
      if (!link) {
        ok = false;
        break;
      }
      pending = link;
      rest = link.rest;
    }
    if (!ok) graph.skipped.push(row);
  }
  return graph.nodes.length > 0 ? graph : null;
}

/** Mermaid `mindmap`: indentation gives the depth; node text may be wrapped in a shape such as `id((text))`. */
export function parseMermaidMindmap(source: string): OutlineNode | null {
  const rows = source.replace(/^\uFEFF/, "").split(/\r?\n/);
  const start = rows.findIndex((r) => /^\s*mindmap\s*$/i.test(r));
  if (start < 0) return null;
  const top: OutlineNode[] = [];
  const stack: { indent: number; node: OutlineNode }[] = [];
  for (const raw of rows.slice(start + 1)) {
    const trimmed = raw.trim();
    if (trimmed === "" || trimmed.startsWith("%%") || trimmed.startsWith("::icon") || trimmed.startsWith(":::")) continue;
    const indent = raw.length - raw.trimStart().length;
    const read = readNode(trimmed);
    const text = read ? (read.hasText ? read.node.text : trimmed) : trimmed;
    const node: OutlineNode = { text: cleanText(text), children: [] };
    while (stack.length > 0 && stack[stack.length - 1]!.indent >= indent) stack.pop();
    (stack[stack.length - 1]?.node.children ?? top).push(node);
    stack.push({ indent, node });
  }
  if (top.length === 0) return null;
  return top.length === 1 ? top[0]! : { text: "Mind map", children: top };
}
