import { beforeEach, expect, test } from "vitest";
import { setMeasurerForTests } from "@/canvas/measurer";
import { emptyDocState } from "@/model/defaults";
import type { MindMapItem } from "@/model/types";
import { buildMindMap, importFlowchart, importMindMap } from "@/store/actions/importDoc";
import { useBoardStore } from "@/store/boardStore";
import { parseImport } from "./detect";
import { parseFlowchart, parseMermaidMindmap } from "./mermaid";
import { mapToMarkdown, parseOutline } from "./outline";
import { mapToTree, type OutlineNode } from "./tree";
import { mapToFreeMind, mapToOpml, parseFreeMind, parseOpml } from "./xml";

const sample: OutlineNode = {
  text: "Plan & <scope>",
  children: [
    { text: 'Goals "now"', children: [{ text: "Ship", children: [] }] },
    { text: "Risks", children: [] },
  ],
};

const asMap = (tree: OutlineNode): MindMapItem => buildMindMap(tree, 0, 0);

beforeEach(() => {
  setMeasurerForTests({ width: (t, f) => [...t].length * f.sizePx * 0.6 });
  useBoardStore.getState().load(emptyDocState());
});

test("an outline reads Markdown headings, bullets, numbered items and tasks", () => {
  const tree = parseOutline("# Root\n## A\n- a1\n  - a2\n- [x] a3\n## B\n1. b1\n");
  expect(tree).toEqual([
    {
      text: "Root",
      children: [
        { text: "A", children: [{ text: "a1", children: [{ text: "a2", children: [] }] }, { text: "a3", children: [] }] },
        { text: "B", children: [{ text: "b1", children: [] }] },
      ],
    },
  ]);
});

test("an outline copes with tabs, 4-space indents, skipped levels and code fences", () => {
  const tree = parseOutline("Root\n\tChild\n\t\tLeaf\n\t\t\t\t\tDeep\n```\nignored\n```\n    Back");
  expect(tree).toHaveLength(1);
  expect(tree[0]!.children.map((c) => c.text)).toEqual(["Child", "Back"]);
  expect(tree[0]!.children[0]!.children[0]!.children[0]!.text).toBe("Deep");
});

test("several top-level lines get a synthetic root; a single one is the root", () => {
  const many = parseImport("- one\n- two", "Imported map");
  expect(many.kind === "mindmap" && many.tree.text).toBe("Imported map");
  const one = parseImport("# Only\n- a", "Imported map");
  expect(one.kind === "mindmap" && one.tree.text).toBe("Only");
});

test("a mind map survives Markdown, OPML and FreeMind round trips", () => {
  const map = asMap(sample);
  expect(parseImport(mapToMarkdown(map), "x")).toMatchObject({ kind: "mindmap", tree: { text: "Plan & <scope>" } });
  expect(parseOpml(mapToOpml(map), "x")).toEqual(sample);
  expect(parseFreeMind(mapToFreeMind(map))).toEqual(sample);
  const viaOpml = parseImport(mapToOpml(map), "x");
  expect(viaOpml).toMatchObject({ kind: "mindmap", source: "opml" });
  expect(mapToTree(map)).toEqual(sample);
});

test("FreeMind rich-text nodes keep their plain text, and non-XML is rejected", () => {
  const mm = '<map><node><richcontent TYPE="NODE"><html><body><p>Hello   world</p></body></html></richcontent></node></map>';
  expect(parseFreeMind(mm)?.text).toBe("Hello world");
  expect(parseImport("<html><body/></html>", "x")).toEqual({ kind: "error", reason: "unreadable" });
  expect(parseImport("<opml><oops", "x")).toEqual({ kind: "error", reason: "unreadable" });
});

test("a Mermaid flowchart reads shapes, link kinds, labels, chains and groups", () => {
  const g = parseFlowchart(
    [
      "flowchart LR",
      "  A[Start] --> B{Ready?}",
      "  B -->|yes| C([Go]) -.-> D[(DB)]",
      "  B -- no --> E((Stop))",
      "  C --- F & G",
      "  %% a comment",
      "  style A fill:#f00",
    ].join("\n"),
  )!;
  expect(g.direction).toBe("LR");
  expect(g.nodes.map((n) => [n.id, n.text, n.kind])).toEqual([
    ["A", "Start", "rectangle"],
    ["B", "Ready?", "diamond"],
    ["C", "Go", "pill"],
    ["D", "DB", "cylinder"],
    ["E", "Stop", "circle"],
    ["F", "F", "rectangle"],
    ["G", "G", "rectangle"],
  ]);
  const edge = (from: string, to: string) => g.edges.find((e) => e.from === from && e.to === to);
  expect(edge("B", "C")).toMatchObject({ text: "yes", arrow: true, dashed: false });
  expect(edge("C", "D")).toMatchObject({ dashed: true, arrow: true });
  expect(edge("B", "E")).toMatchObject({ text: "no", arrow: true });
  expect(edge("C", "F")).toMatchObject({ arrow: false });
  expect(edge("C", "G")).toBeDefined();
  expect(g.skipped).toEqual([{ line: 7, column: 3, text: "style A fill:#f00" }]);
});

test("a later definition names a node, and unreadable lines are reported not fatal", () => {
  const g = parseFlowchart("graph TD\nA --> B\nB[Second]\n??? nonsense")!;
  expect(g.nodes.find((n) => n.id === "B")?.text).toBe("Second");
  expect(g.skipped).toEqual([{ line: 4, column: 1, text: "??? nonsense" }]);
  expect(parseFlowchart("hello")).toBeNull();
});

test("diagnostics preserve physical lines and skipped statements have no side effects", () => {
  const graph = parseFlowchart([
    "", "%% comment; still a comment", "graph LR", 'A["One; 100%%"] --> B; A[Wrong] --> Z ???',
    "B -->", "???; ???", "B --> C %% ignore; Fake", "",
  ].join("\r\n"))!;
  expect(graph.skipped).toEqual([
    { line: 4, column: 24, text: "A[Wrong] --> Z ???" }, { line: 5, column: 1, text: "B -->" },
    { line: 6, column: 1, text: "???" }, { line: 6, column: 6, text: "???" },
  ]);
  expect(graph.nodes.map(n => n.text)).toEqual(["One; 100%%", "B", "C"]);
  expect(graph.edges.map(e => [e.from, e.to])).toEqual([["A", "B"], ["B", "C"]]);
});

test("an ignored Mermaid mind-map annotation identifies its source line", () => {
  expect(parseImport("mindmap\n  Root\n    ::icon(fa fa-book)", "x")).toMatchObject({
    kind: "mindmap", skipped: [{ line: 3, text: "::icon(fa fa-book)" }],
  });
});

test("a Mermaid mind map reads its indentation and shapes", () => {
  const tree = parseMermaidMindmap("mindmap\n  root((Centre))\n    Left\n      deep\n    Right[Boxed]\n")!;
  expect(tree.text).toBe("Centre");
  expect(tree.children.map((c) => c.text)).toEqual(["Left", "Boxed"]);
  expect(tree.children[0]!.children[0]!.text).toBe("deep");
});

test("an import over the size limit is refused", () => {
  const big = Array.from({ length: 5001 }, (_, i) => `- n${i}`).join("\n");
  expect(parseImport(big, "x")).toEqual({ kind: "error", reason: "tooLarge" });
  expect(parseImport("   ", "x")).toEqual({ kind: "error", reason: "empty" });
});

test("importMindMap adds one undoable map and importFlowchart adds shapes and connectors", async () => {
  importMindMap(sample, 10, 20);
  const { doc } = useBoardStore.getState();
  const map = Object.values(doc.items).find((i) => i.type === "mindmap") as MindMapItem;
  expect(Object.keys(map.topics)).toHaveLength(4);
  expect([map.x, map.y]).toEqual([10, 20]);
  useBoardStore.getState().undo();
  expect(Object.keys(useBoardStore.getState().doc.items)).toHaveLength(0);

  const graph = parseFlowchart("graph TD\nA[One] -->|go| B[Two]\nB --> C")!;
  const elk = {
    layout: (g: { children?: { id: string }[] }) =>
      Promise.resolve({ ...g, children: (g.children ?? []).map((c, i) => ({ ...c, x: i * 200, y: 0 })) }),
  };
  const made = await importFlowchart(elk as never, graph, 0, 0);
  expect(made).toEqual({ shapes: 3, connectors: 2 });
  const items = Object.values(useBoardStore.getState().doc.items);
  expect(items.filter((i) => i.type === "shape")).toHaveLength(3);
  expect(items.filter((i) => i.type === "connector")).toHaveLength(2);
  useBoardStore.getState().undo();
  expect(Object.keys(useBoardStore.getState().doc.items)).toHaveLength(0);
});
