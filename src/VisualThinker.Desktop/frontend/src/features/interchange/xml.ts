// OPML and FreeMind are both XML trees; the parser is the webview's own DOMParser (no network, no external entities).
import type { MindMapItem } from "@/model/types";
import { mapToTree, toSingleRoot, type OutlineNode } from "./tree";

export const escapeXml = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function parse(xml: string): Element | null {
  const doc = new DOMParser().parseFromString(xml.replace(/^\uFEFF/, ""), "application/xml");
  if (doc.getElementsByTagName("parsererror").length > 0) return null;
  return doc.documentElement;
}

const kids = (el: Element, tag: string): Element[] => [...el.children].filter((c) => c.tagName.toLowerCase() === tag);

/** OPML: <outline text="..."> elements nested under <body>. Null when the text is not OPML. */
export function parseOpml(xml: string, rootText: string): OutlineNode | null {
  const root = parse(xml);
  if (!root || root.tagName.toLowerCase() !== "opml") return null;
  const body = kids(root, "body")[0];
  if (!body) return null;
  const walk = (el: Element): OutlineNode => ({
    text: (el.getAttribute("text") ?? el.getAttribute("title") ?? "").trim(),
    children: kids(el, "outline").map(walk),
  });
  const head = kids(root, "head")[0];
  const title = head ? kids(head, "title")[0]?.textContent?.trim() : undefined;
  return toSingleRoot(kids(body, "outline").map(walk), title || rootText);
}

export function mapToOpml(map: MindMapItem): string {
  const root = mapToTree(map);
  const line = (n: OutlineNode, depth: number): string => {
    const pad = "    ".repeat(depth + 1);
    const text = escapeXml(n.text);
    if (n.children.length === 0) return `${pad}<outline text="${text}"/>`;
    return `${pad}<outline text="${text}">\n${n.children.map((c) => line(c, depth + 1)).join("\n")}\n${pad}</outline>`;
  };
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    `  <head><title>${escapeXml(root.text || "Mind map")}</title></head>`,
    "  <body>",
    line(root, 0),
    "  </body>",
    "</opml>",
    "",
  ].join("\n");
}

/** FreeMind (.mm): <map><node TEXT="..."> nested. Rich-text nodes keep their plain text. */
export function parseFreeMind(xml: string): OutlineNode | null {
  const root = parse(xml);
  if (!root || root.tagName.toLowerCase() !== "map") return null;
  const first = kids(root, "node")[0];
  if (!first) return null;
  const walk = (el: Element): OutlineNode => {
    let text = el.getAttribute("TEXT") ?? "";
    if (text === "") {
      const rich = kids(el, "richcontent").find((r) => r.getAttribute("TYPE") === "NODE");
      text = rich?.textContent?.replace(/\s+/g, " ") ?? "";
    }
    return { text: text.trim(), children: kids(el, "node").map(walk) };
  };
  return walk(first);
}

export function mapToFreeMind(map: MindMapItem): string {
  const root = mapToTree(map);
  const line = (n: OutlineNode, depth: number): string => {
    const pad = "  ".repeat(depth + 1);
    const text = escapeXml(n.text);
    if (n.children.length === 0) return `${pad}<node TEXT="${text}"/>`;
    return `${pad}<node TEXT="${text}">\n${n.children.map((c) => line(c, depth + 1)).join("\n")}\n${pad}</node>`;
  };
  return `<map version="1.0.1">\n${line(root, 0)}\n</map>\n`;
}
