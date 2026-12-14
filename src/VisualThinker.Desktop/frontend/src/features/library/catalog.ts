import en from "@/features/i18n/en.json";
import { defaultShapeStyle, DEFAULT_SIZES, REPLACEMENT_KINDS } from "@/model/defaults";
import type { ShapeItem, ShapeKind } from "@/model/types";
import type { Fragment } from "@/features/clipboard/clipboard";
import { symbols, type SymbolDef } from "./symbols";

export interface Entry {
  id: string;
  category: SymbolDef["category"] | "uml" | "custom" | "basic";
  name: string;
  keywords: string;
  fragment: Fragment;
  collection?: string;
  /** Clean PNGs returned by the host, keyed by the source board's asset id. */
  images?: Record<string, string>;
}

function shape(id: string, kind: ShapeKind, w: number, h: number, text: string, x = 0, y = 0): ShapeItem {
  return {
    id,
    type: "shape",
    kind,
    w,
    h,
    x,
    y,
    style: defaultShapeStyle("slate"),
    label: [{ t: text }],
    autoGrow: true,
  };
}

function symbolEntry(def: SymbolDef): Entry {
  const node = shape("icon", "roundedRectangle", 136, 104, def.name);
  node.symbol = def.id;
  node.style.fill = node.style.stroke = "none";
  node.style.text.size = "S";
  return {
    id: def.id,
    name: def.name,
    category: def.category,
    keywords: def.keywords,
    fragment: { items: [node], groups: [], assets: [] },
  };
}

function template(
  id: string,
  name: string,
  items: ShapeItem[],
  category: "database" | "uml" | "basic" = "uml",
): Entry {
  const groups = items.length > 1 ? [{ id: "group" }] : [];
  for (const item of items) {
    if (groups.length) item.groupId = "group";
    item.style.strokeWidth = 1;
  }
  return { id, name, category, keywords: id.replaceAll("-", " "), fragment: { items, groups, assets: [] } };
}

// Compartments remain ordinary shapes so their fields and operations can be edited independently.
function compartments(title: string, fields: string, operations?: string) {
  const head = shape("title", "rectangle", 200, 46, title);
  head.style.text.bold = true;
  const rows = [head];
  for (const [id, label, y] of [
    ["fields", fields, 46],
    ["methods", operations, 110],
  ] as const) {
    if (!label) continue;
    const row = shape(id, "rectangle", 200, 64, label, 0, y);
    row.style.fill = "white.soft";
    row.style.text.align = "left";
    rows.push(row);
  }
  return rows;
}

export const builtins: Entry[] = [
  ...symbols.map(symbolEntry),
  template("uml-class", "Class", compartments("Customer", "− id: int\n− name: String", "+ save(): void")),
  template(
    "uml-interface",
    "Interface",
    compartments("«interface» Repository", "+ find(id): Customer\n+ save(customer): void"),
  ),
  template("uml-enum", "Enumeration", compartments("«enumeration» Status", "Pending\nComplete")),
  template("uml-use-case", "Use case", [shape("use", "ellipse", 170, 80, "Use case")]),
  template("uml-state", "State", [shape("state", "roundedRectangle", 152, 70, "State")]),
  template("uml-decision", "Decision", [shape("decision", "diamond", 140, 100, "Guard")]),
  template("uml-package", "Package", [
    shape("tab", "rectangle", 78, 26, ""),
    shape("body", "rectangle", 182, 90, "Package", 0, 26),
  ]),
  template("uml-component", "Component", [
    shape("body", "rectangle", 180, 96, "Component", 12),
    shape("top", "rectangle", 25, 16, "", 0, 22),
    shape("bottom", "rectangle", 25, 16, "", 0, 58),
  ]),
  template("db-entity", "Entity", compartments("Customers", "PK  customer_id\n      name"), "database"),
  template(
    "db-related",
    "Related table",
    compartments("Orders", "PK  order_id\nFK  customer_id"),
    "database",
  ),
  template("db-store", "Data store", [shape("store", "cylinder", 144, 104, "Database")], "database"),
  template("db-relation", "Relationship", [shape("link", "diamond", 148, 96, "Owns")], "database"),
  ...REPLACEMENT_KINDS.filter((k) => k !== "text").map((kind) => {
    const { w, h } = DEFAULT_SIZES[kind];
    const node = shape("shape", kind, w, h, "");
    node.label = [];
    const entry = template("basic-" + kind, en[`shape.${kind}`], [node], "basic");
    node.style = defaultShapeStyle();
    return entry;
  }),
];
