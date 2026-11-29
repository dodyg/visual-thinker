// Decides what a piece of text is (Mermaid, OPML, FreeMind or a plain outline) and parses it.
import { parseFlowchart, parseMermaidMindmap, type FlowGraph } from "./mermaid";
import { outlineToRoot } from "./outline";
import { countNodes, MAX_NODES, type OutlineNode } from "./tree";
import { parseFreeMind, parseOpml } from "./xml";

export type ImportResult =
  | { kind: "mindmap"; tree: OutlineNode; source: "outline" | "mermaid" | "opml" | "freemind" }
  | { kind: "flowchart"; graph: FlowGraph }
  | { kind: "error"; reason: "empty" | "unreadable" | "tooLarge" };

const firstLine = (text: string): string =>
  text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .find((l) => l.trim() !== "" && !l.trim().startsWith("%%"))
    ?.trim() ?? "";

/** `rootText` names the root when the text has several top-level items. */
export function parseImport(text: string, rootText: string): ImportResult {
  if (text.trim() === "") return { kind: "error", reason: "empty" };
  const head = firstLine(text);

  if (/^(flowchart|graph)\b/i.test(head)) {
    const graph = parseFlowchart(text);
    if (!graph) return { kind: "error", reason: "unreadable" };
    if (graph.nodes.length > MAX_NODES) return { kind: "error", reason: "tooLarge" };
    return { kind: "flowchart", graph };
  }

  let tree: OutlineNode | null;
  let source: "outline" | "mermaid" | "opml" | "freemind";
  let missing: "empty" | "unreadable" = "unreadable";
  if (head.startsWith("<")) {
    tree = parseOpml(text, rootText) ?? parseFreeMind(text);
    source = /<opml/i.test(text.slice(0, 400)) ? "opml" : "freemind";
  } else if (/^mindmap$/i.test(head)) {
    tree = parseMermaidMindmap(text);
    source = "mermaid";
  } else {
    tree = outlineToRoot(text, rootText);
    source = "outline";
    missing = "empty";
  }
  if (!tree) return { kind: "error", reason: missing };
  if (countNodes(tree) > MAX_NODES) return { kind: "error", reason: "tooLarge" };
  return { kind: "mindmap", tree, source };
}
