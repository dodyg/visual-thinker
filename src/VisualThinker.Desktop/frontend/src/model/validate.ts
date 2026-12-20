import { symbolById } from "@/features/library/symbols";
// Hand-written validation for board documents (no schema library).
// Rules: unknown fields are DROPPED (we rebuild every object from known fields); unknown item types are dropped
// with a warning; connectors whose ends reference missing items are dropped; numbers are clamped
// (w,h in [8, 20000]; |x|,|y| <= 1e6; opacity in [0.1, 1]).
import { defaultShapeStyle, emptyBoardDoc } from "./defaults";
import { TOPIC_PATTERNS } from "@/features/mindmap/patterns";
import { TOPIC_SHAPES } from "@/features/mindmap/shapes";
import { ICON_DATA } from "@/features/mindmap/iconData";
import { newId } from "./ids";
import type {
  AssetRef,
  BoardDoc,
  ColorRef,
  ConnectorEnd,
  ConnectorItem,
  EndMarker,
  ExportOptions,
  Group,
  Hue,
  ImageItem,
  Item,
  Label,
  MindMapItem,
  ShapeItem,
  ShapeKind,
  ShapeStyle,
  Side,
  SlidePlan,
  StickyColor,
  StickyItem,
  TextRun,
  TextStyle,
  Topic,
  TopicPattern,
  TopicShape,
  TopicText,
} from "./types";

export interface ValidationResult {
  doc: BoardDoc;
  warnings: string[];
}

type Rec = Record<string, unknown>;

const SIZES: readonly TextStyle["size"][] = ["S", "M", "L", "XL"];

const HUES: readonly Hue[] = [
  "white",
  "silver",
  "charcoal",
  "forest",
  "olive",
  "clay",
  "magenta",
  "slate",
  "coral",
  "tangerine",
  "sunflower",
  "sage",
  "teal",
  "sky",
  "indigo",
  "lavender",
  "rose",
  "cyan",
  "lime",
  "pink",
  "navy",
  "maroon",
  "brown",
  "gold",
  "mint",
  "turquoise",
  "peach",
  "violet",
  "plum",
  "steel",
  "crimson",
  "amber",
  "emerald",
  "ocean",
  "orchid",
  "ember",
];
const STICKY: readonly StickyColor[] = [
  "butter",
  "peach",
  "blush",
  "lilac",
  "sky",
  "mint",
  "pistachio",
  "paper",
];
const SHAPE_KINDS: readonly ShapeKind[] = [
  "rectangle",
  "roundedRectangle",
  "ellipse",
  "circle",
  "diamond",
  "triangle",
  "hexagon",
  "parallelogram",
  "cylinder",
  "text",
  "pill",
  "document",
  "smallCircle",
];
const SIDES: readonly Side[] = ["top", "right", "bottom", "left"];
const MARKERS: readonly EndMarker[] = ["none", "arrow", "triangle", "circle", "diamond"];
const COLOR_RE =
  /^(white|silver|slate|charcoal|coral|tangerine|sunflower|sage|teal|forest|olive|clay|sky|indigo|lavender|magenta|rose|cyan|lime|pink)\.(soft|base|strong)$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

function clamp(v: unknown, min: number, max: number, def: number): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return def;
  return Math.min(max, Math.max(min, v));
}

function pick<T extends string | number>(v: unknown, allowed: readonly T[], def: T): T {
  return allowed.includes(v as T) ? (v as T) : def;
}

function str(v: unknown, def = ""): string {
  return typeof v === "string" ? v : def;
}

function colorRef(v: unknown, def: ColorRef): ColorRef {
  if (typeof v !== "string") return def;
  if (v === "none" || COLOR_RE.test(v) || HEX_RE.test(v)) return v as ColorRef;
  return def;
}

function label(v: unknown): Label {
  if (!Array.isArray(v)) return [];
  const runs: TextRun[] = [];
  for (const r of v) {
    if (!isRec(r) || typeof r.t !== "string") continue;
    const run: TextRun = { t: r.t };
    if (r.b === true) run.b = true;
    if (r.i === true) run.i = true;
    if (r.s === true) run.s = true;
    if (typeof r.href === "string") run.href = r.href;
    runs.push(run);
  }
  return runs;
}

function textStyle(v: unknown): TextStyle {
  const r = isRec(v) ? v : {};
  const out: TextStyle = {
    size: pick(r.size, ["S", "M", "L", "XL"] as const, "M"),
    align: pick(r.align, ["left", "center", "right"] as const, "center"),
    font: pick(r.font, ["inter", "hand"] as const, "inter"),
  };
  if (r.bold === true) out.bold = true;
  if (r.italic === true) out.italic = true;
  if (r.color !== undefined) out.color = colorRef(r.color, "none");
  return out;
}

function shapeStyle(v: unknown): ShapeStyle {
  const r = isRec(v) ? v : {};
  const d = defaultShapeStyle();
  const pattern = TOPIC_PATTERNS.includes(r.pattern as TopicPattern) ? (r.pattern as TopicPattern) : undefined;
  return {
    fill: colorRef(r.fill, d.fill),
    stroke: colorRef(r.stroke, d.stroke),
    strokeWidth: pick(r.strokeWidth, [1, 2, 3, 4] as const, d.strokeWidth),
    strokeStyle: pick(r.strokeStyle, ["solid", "dashed", "dotted"] as const, d.strokeStyle),
    cornerRadius: pick(r.cornerRadius, [0, 4, 8, 16, 24, 32, 999] as const, d.cornerRadius),
    shadow: pick(r.shadow, ["none", "soft"] as const, d.shadow),
    opacity: clamp(r.opacity, 0.1, 1, 1),
    ...(pattern ? { pattern } : {}),
    text: textStyle(r.text),
  };
}

function base(r: Rec, id: string) {
  const out: { id: string; x: number; y: number; locked?: true; groupId?: string } = {
    id,
    x: clamp(r.x, -1e6, 1e6, 0),
    y: clamp(r.y, -1e6, 1e6, 0),
  };
  if (r.locked === true) out.locked = true;
  if (typeof r.groupId === "string") out.groupId = r.groupId;
  return out;
}

const size = (v: unknown, def: number) => clamp(v, 8, 20000, def);

function shape(r: Rec, id: string): ShapeItem {
  return {
    ...base(r, id),
    type: "shape",
    kind: pick(r.kind, SHAPE_KINDS, "rectangle"),
    ...(typeof r.symbol === "string" && symbolById.has(r.symbol) ? { symbol: r.symbol } : {}),
    w: size(r.w, 160),
    h: size(r.h, 80),
    style: shapeStyle(r.style),
    label: label(r.label),
    autoGrow: r.autoGrow === true,
  };
}

function sticky(r: Rec, id: string): StickyItem {
  return {
    ...base(r, id),
    type: "sticky",
    w: size(r.w, 160),
    h: size(r.h, 160),
    color: pick(r.color, STICKY, "butter"),
    label: label(r.label),
    font: pick(r.font, ["inter", "hand"] as const, "inter"),
  };
}

function image(r: Rec, id: string): ImageItem | null {
  if (typeof r.assetId !== "string") return null;
  const out: ImageItem = {
    ...base(r, id),
    type: "image",
    w: size(r.w, 160),
    h: size(r.h, 120),
    assetId: r.assetId,
  };
  if (r.opacity !== undefined) out.opacity = clamp(r.opacity, 0.1, 1, 1);
  return out;
}

function topic(r: Rec, id: string): Topic {
  const t: Topic = {
    id,
    parentId: typeof r.parentId === "string" ? r.parentId : null,
    order: clamp(r.order, -1e6, 1e6, 0),
    label: label(r.label),
  };
  if (HUES.includes(r.color as Hue)) t.color = r.color as Hue;
  if (r.collapsed === true) t.collapsed = true;
  if (TOPIC_PATTERNS.includes(r.pattern as TopicPattern)) t.pattern = r.pattern as TopicPattern;
  if (TOPIC_SHAPES.includes(r.shape as TopicShape)) t.shape = r.shape as TopicShape;
  if (typeof r.icon === "string" && r.icon in ICON_DATA) t.icon = r.icon;
  if (isRec(r.text)) {
    const x: TopicText = {};
    if (typeof r.text.bold === "boolean") x.bold = r.text.bold;
    if (r.text.italic === true) x.italic = true;
    if (r.text.strike === true) x.strike = true;
    if (SIZES.includes(r.text.size as TextStyle["size"])) x.size = r.text.size as TextStyle["size"];
    if (r.text.font === "inter" || r.text.font === "hand") x.font = r.text.font;
    if (Object.keys(x).length > 0) t.text = x;
  }
  return t;
}

function mindmap(r: Rec, id: string): MindMapItem | null {
  if (typeof r.rootId !== "string" || !isRec(r.topics)) return null;
  const topics: Record<string, Topic> = {};
  for (const [k, v] of Object.entries(r.topics)) if (isRec(v)) topics[k] = topic(v, k);
  if (!topics[r.rootId]) return null;
  return {
    ...base(r, id),
    type: "mindmap",
    layout: pick(r.layout, ["balanced", "balancedVertical", "right", "down"] as const, "balanced"),
    rootId: r.rootId,
    topics,
  };
}

function connectorEnd(v: unknown): ConnectorEnd | null {
  if (!isRec(v) || typeof v.itemId !== "string") return null;
  const e: ConnectorEnd = { itemId: v.itemId };
  if (SIDES.includes(v.side as Side)) e.side = v.side as Side;
  if (typeof v.topicId === "string") e.topicId = v.topicId;
  return e;
}

function connector(r: Rec, id: string): ConnectorItem | null {
  const source = connectorEnd(r.source);
  const target = connectorEnd(r.target);
  if (!source || !target) return null;
  const out: ConnectorItem = {
    id,
    type: "connector",
    source,
    target,
    routing: pick(r.routing, ["straight", "curved", "elbow"] as const, "curved"),
    start: pick(r.start, MARKERS, "none"),
    end: pick(r.end, MARKERS, "arrow"),
    stroke: colorRef(r.stroke, "slate.strong"),
    strokeWidth: pick(r.strokeWidth, [1, 2, 3, 4] as const, 2),
    strokeStyle: pick(r.strokeStyle, ["solid", "dashed", "dotted"] as const, "solid"),
  };
  if (typeof r.groupId === "string") out.groupId = r.groupId;
  if (isRec(r.label)) out.label = { text: label(r.label.text), t: clamp(r.label.t, 0, 1, 0.5) };
  if (isRec(r.bend) && Number.isFinite(r.bend.x) && Number.isFinite(r.bend.y))
    out.bend = { x: clamp(r.bend.x, -1e6, 1e6, 0), y: clamp(r.bend.y, -1e6, 1e6, 0) };
  return out;
}

function exportOptions(v: unknown): ExportOptions | undefined {
  if (!isRec(v)) return undefined;
  return {
    scope: pick(v.scope, ["board", "selection", "visible"] as const, "board"),
    scale: pick(v.scale, [1, 2, 3, 4] as const, 2),
    background: pick(v.background, ["canvas", "white", "transparent"] as const, "canvas"),
    theme: pick(v.theme, ["light", "dark"] as const, "light"),
    padding: pick(v.padding, [0, 16, 32, 64] as const, 32),
    grid: v.grid === true,
  };
}

const MAX_SLIDE_KEYS = 10_000;

/** A slide plan from untrusted input: lists of short strings, no repeats, bounded in size. */
function slidePlan(v: unknown): SlidePlan | undefined {
  if (!isRec(v)) return undefined;
  const keys = (list: unknown): string[] => {
    if (!Array.isArray(list)) return [];
    const out = new Set<string>();
    for (const k of list) {
      if (typeof k === "string" && k.length > 0 && k.length <= 200) out.add(k);
      if (out.size >= MAX_SLIDE_KEYS) break;
    }
    return [...out];
  };
  const plan: SlidePlan = { order: keys(v.order), hidden: keys(v.hidden) };
  if (v.transition === "cut" || v.transition === "slow" || v.transition === "glide") plan.transition = v.transition;
  const seen = new Set<string>();
  if (Array.isArray(v.frames)) for (const f of v.frames.slice(0, MAX_SLIDE_KEYS)) {
    if (!isRec(f) || typeof f.key !== "string" || !/^frame:[a-zA-Z0-9_-]{1,100}$/.test(f.key) ||
        seen.has(f.key) || typeof f.title !== "string" || !isRec(f.rect)) continue;
    seen.add(f.key);
    const { x, y, w, h } = f.rect;
    (plan.frames ??= []).push({ key: f.key, title: f.title.slice(0, 200), rect: {
      x: clamp(x,-1e6,1e6,0), y: clamp(y,-1e6,1e6,0), w: clamp(w,8,2e6,480), h: clamp(h,8,2e6,300),
    } });
  }
  seen.clear();
  if (Array.isArray(v.details)) for (const d of v.details.slice(0, MAX_SLIDE_KEYS)) {
    if (!isRec(d) || typeof d.key !== "string" || !d.key || d.key.length > 200 || seen.has(d.key)) continue;
    seen.add(d.key);
    (plan.details ??= []).push({ key: d.key, ...(d.spotlight === true && {spotlight:true}),
      ...(d.reveal === true && {reveal:true}), ...(typeof d.notes === "string" && {notes:d.notes.slice(0,10000)}) });
  }
  return plan.order.length || plan.hidden.length || plan.frames || plan.details || plan.transition ? plan : undefined;
}

function asset(v: unknown): AssetRef | null {
  if (!isRec(v) || typeof v.id !== "string" || typeof v.file !== "string") return null;
  return { id: v.id, file: v.file, w: size(v.w, 1), h: size(v.h, 1) };
}

/** Builds a clean BoardDoc from untrusted input at the CURRENT schema version. */
export function validateDoc(raw: unknown): ValidationResult {
  const warnings: string[] = [];
  if (!isRec(raw)) throw new Error("Board file is not a JSON object.");

  const app = isRec(raw.app)
    ? { name: str(raw.app.name, "unknown"), version: str(raw.app.version, "0") }
    : undefined;
  const doc = emptyBoardDoc(app?.name ?? "unknown", app?.version ?? "0");

  if (isRec(raw.canvas)) {
    const vp = isRec(raw.canvas.viewport) ? raw.canvas.viewport : {};
    doc.canvas = {
      grid: raw.canvas.grid !== false,
      minimap: raw.canvas.minimap === true,
      zoomControls: raw.canvas.zoomControls !== false,
      viewport: {
        x: clamp(vp.x, -1e7, 1e7, 0),
        y: clamp(vp.y, -1e7, 1e7, 0),
        zoom: clamp(vp.zoom, 0.1, 4, 1),
      },
    };
    // Kept as written (even an id this version does not know), so a newer app's choice survives a round trip.
    if (typeof raw.canvas.background === "string" && /^[a-z0-9-]{1,64}$/.test(raw.canvas.background))
      doc.canvas.background = raw.canvas.background;
  }
  const eo = exportOptions(raw.exportOptions);
  if (eo) doc.exportOptions = eo;
  if (raw.exportedTheme === "light" || raw.exportedTheme === "dark") doc.exportedTheme = raw.exportedTheme;
  const plan = slidePlan(raw.slidePlan);
  if (plan) doc.slidePlan = plan;
  if (STICKY.includes(raw.lastStickyColor as StickyColor))
    doc.lastStickyColor = raw.lastStickyColor as StickyColor;

  const seen = new Set<string>();
  const items: Item[] = [];
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  for (const it of rawItems) {
    if (!isRec(it)) {
      warnings.push("Dropped an item that is not an object.");
      continue;
    }
    let id = str(it.id);
    if (id === "" || seen.has(id)) id = newId();
    let out: Item | null;
    switch (it.type) {
      case "shape":
        out = shape(it, id);
        break;
      case "sticky":
        out = sticky(it, id);
        break;
      case "image":
        out = image(it, id);
        break;
      case "mindmap":
        out = mindmap(it, id);
        break;
      case "connector":
        out = connector(it, id); // end references are checked below, once all items are known
        break;
      default:
        warnings.push(`Dropped item with unknown type "${String(it.type)}".`);
        continue;
    }
    if (!out) {
      warnings.push(`Dropped malformed ${String(it.type)} item.`);
      continue;
    }
    seen.add(id);
    items.push(out);
  }
  const ids = new Set(items.filter((i) => i.type !== "connector").map((i) => i.id));
  const topicOk = (e: { itemId: string; topicId?: string }) => {
    if (e.topicId === undefined) return true;
    const owner = items.find((o) => o.id === e.itemId);
    return owner?.type === "mindmap" && owner.topics[e.topicId] !== undefined;
  };
  doc.items = items.filter((i) => {
    if (i.type !== "connector") return true;
    const ok = ids.has(i.source.itemId) && ids.has(i.target.itemId) && topicOk(i.source) && topicOk(i.target);
    if (!ok) warnings.push("Dropped a connector with a missing endpoint.");
    return ok;
  });

  const groups: Group[] = [];
  for (const g of Array.isArray(raw.groups) ? raw.groups : []) {
    if (!isRec(g) || typeof g.id !== "string") continue;
    const out: Group = { id: g.id };
    if (typeof g.parentId === "string") out.parentId = g.parentId;
    groups.push(out);
  }
  doc.groups = groups;

  const assets: AssetRef[] = [];
  for (const a of Array.isArray(raw.assets) ? raw.assets : []) {
    const out = asset(a);
    if (out) assets.push(out);
  }
  doc.assets = assets;
  return { doc, warnings };
}
