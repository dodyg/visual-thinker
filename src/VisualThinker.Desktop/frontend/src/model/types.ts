export type Id = string; // nanoid(12), URL-safe
export type Hue =
  | "white"
  | "silver"
  | "slate"
  | "charcoal"
  | "coral"
  | "tangerine"
  | "sunflower"
  | "sage"
  | "teal"
  | "forest"
  | "olive"
  | "clay"
  | "sky"
  | "indigo"
  | "lavender"
  | "magenta"
  | "rose"
  | "cyan"
  | "lime"
  | "pink"
  | "navy"
  | "maroon"
  | "brown"
  | "gold"
  | "mint"
  | "turquoise"
  | "peach"
  | "violet"
  | "plum"
  | "steel"
  | "crimson"
  | "amber"
  | "emerald"
  | "ocean"
  | "orchid"
  | "ember";
export type Shade = "soft" | "base" | "strong";
export type StickyColor = "butter" | "peach" | "blush" | "lilac" | "sky" | "mint" | "pistachio" | "paper";
/** 'sky.soft' | '#A1B2C3' (custom) | 'none' */
export type ColorRef = `${Hue}.${Shade}` | `#${string}` | "none";

export interface TextRun {
  t: string;
  b?: true;
  i?: true;
  s?: true;
  href?: string;
} // bold/italic/strike/link
export type Label = TextRun[]; // [] = empty
export interface TextStyle {
  size: "S" | "M" | "L" | "XL"; // 12/14/18/24 px
  align: "left" | "center" | "right";
  font: "inter" | "hand";
  bold?: true;
  italic?: true; // whole-label defaults; runs can override
  color?: ColorRef; // default derived from fill (Strong of the fill hue)
}

export type ShapeKind =
  | "rectangle"
  | "roundedRectangle"
  | "ellipse"
  | "circle"
  | "diamond"
  | "triangle"
  | "hexagon"
  | "parallelogram"
  | "cylinder"
  | "text" // basic set (10)
  | "pill"
  | "document"
  | "smallCircle"; // flowchart extras

export interface ShapeStyle {
  fill: ColorRef;
  stroke: ColorRef;
  strokeWidth: 1 | 2 | 3 | 4;
  strokeStyle: "solid" | "dashed" | "dotted";
  /** 0 = sharp ... 32 = very soft; 999 = fully round ends (the radius is clamped to half the shorter side). */
  cornerRadius: 0 | 4 | 8 | 16 | 24 | 32 | 999;
  shadow: "none" | "soft";
  opacity: number; // 0.1..1
  /** A subtle texture over the fill; unset is plain. */
  pattern?: TopicPattern;
  text: TextStyle;
}

interface ItemBase {
  id: Id;
  x: number;
  y: number;
  locked?: true;
  groupId?: Id;
}
export interface ShapeItem extends ItemBase {
  type: "shape";
  kind: ShapeKind;
  /** Stable identifier in the bundled architecture symbol catalog. */
  symbol?: string;
  w: number;
  h: number;
  style: ShapeStyle;
  label: Label;
  autoGrow: boolean;
}
export interface StickyItem extends ItemBase {
  type: "sticky";
  w: number;
  h: number;
  color: StickyColor;
  label: Label;
  font: "inter" | "hand";
}
export interface ImageItem extends ItemBase {
  type: "image";
  w: number;
  h: number;
  assetId: Id;
  opacity?: number;
}

export type Side = "top" | "right" | "bottom" | "left";
export type EndMarker = "none" | "arrow" | "triangle" | "circle" | "diamond";
export interface ConnectorEnd {
  itemId: Id;
  side?: Side /* present = pinned */;
  topicId?: Id;
}
export interface ConnectorItem {
  id: Id;
  type: "connector";
  groupId?: Id;
  source: ConnectorEnd;
  target: ConnectorEnd;
  routing: "straight" | "curved" | "elbow";
  start: EndMarker;
  end: EndMarker;
  stroke: ColorRef;
  strokeWidth: 1 | 2 | 3 | 4;
  strokeStyle: "solid" | "dashed" | "dotted";
  label?: { text: Label; t: number /* 0..1 along path, default 0.5 */ };
  /** A point the route is bent through (set by dragging the line); both ends stay attached. Unset = automatic route. */
  bend?: { x: number; y: number };
}

export interface Topic {
  id: Id;
  parentId: Id | null;
  order: number;
  label: Label;
  color?: Hue;
  collapsed?: true;
  /** Text style overrides; anything unset follows the topic level's default. */
  text?: TopicText;
  /** A small icon drawn before the text (idea, flag, ...). */
  icon?: string;
  /** The topic's outline; unset follows the level (root pill, first level box, deeper underline). */
  shape?: TopicShape;
  /** A subtle texture over the topic's fill. */
  pattern?: TopicPattern;
}
export type TopicPattern = "dots" | "stripes" | "crosshatch" | "grid" | "waves" | "zigzag";
export type TopicShape =
  | "pill"
  | "box"
  | "circle"
  | "hexagon"
  | "diamond"
  | "speech"
  | "thought"
  | "note"
  | "banner"
  | "flag"
  | "cloud"
  | "bang"
  | "badge"
  | "heart"
  | "star"
  | "shield"
  | "blob"
  | "underline"
  | "wavy"
  | "double"
  | "bracket"
  | "brace"
  | "plain";
export interface TopicText {
  bold?: boolean;
  italic?: true;
  strike?: true;
  size?: TextStyle["size"];
  font?: TextStyle["font"];
}
export interface MindMapItem extends ItemBase {
  type: "mindmap";
  layout: "balanced" | "balancedVertical" | "right" | "down";
  rootId: Id;
  topics: Record<Id, Topic>;
}
// x,y = root topic center. Topic positions are COMPUTED, never stored.

export type Item = ShapeItem | StickyItem | ImageItem | ConnectorItem | MindMapItem;

export interface Group {
  id: Id;
  parentId?: Id;
} // nested groups allowed
export interface AssetRef {
  id: Id;
  file: string /* 'assets/<id>.png' */;
  w: number;
  h: number;
}

export interface ExportOptions {
  scope: "board" | "selection" | "visible";
  scale: 1 | 2 | 3 | 4;
  background: "canvas" | "white" | "transparent";
  theme: "light" | "dark";
  padding: 0 | 16 | 32 | 64;
  grid: boolean;
}

/** A chosen order for the presentation's slides, and the ones left out. Slides are named by key (see presentation/slides.ts). */
export interface SlideFrame {
  key: string;
  title: string;
  rect: { x: number; y: number; w: number; h: number };
}

export interface SlideDetails {
  key: string;
  notes?: string;
  spotlight?: boolean;
  reveal?: boolean;
}

export interface SlidePlan {
  frames?: SlideFrame[];
  details?: SlideDetails[];
  transition?: "cut" | "glide" | "slow";
  order: string[];
  hidden: string[];
}

export interface BoardDoc {
  schemaVersion: 1;
  app: { name: string; version: string };
  canvas: {
    grid: boolean;
    minimap: boolean;
    zoomControls: boolean;
    /** Id of a bundled background image (see features/backgrounds); absent means the plain canvas colour. */
    background?: string;
    viewport: { x: number; y: number; zoom: number };
  };
  exportOptions?: ExportOptions;
  exportedTheme?: "light" | "dark";
  lastStickyColor?: StickyColor;
  slidePlan?: SlidePlan;
  items: Item[]; // array order = z-order (last = top)
  groups: Group[];
  assets: AssetRef[];
}

/** In-memory store shape; `serialize.ts` converts to and from BoardDoc. */
export interface DocState {
  items: Record<Id, Item>;
  order: Id[];
  groups: Record<Id, Group>;
  assets: Record<Id, AssetRef>;
  canvas: BoardDoc["canvas"];
  exportOptions?: ExportOptions;
  exportedTheme?: "light" | "dark";
  lastStickyColor?: StickyColor;
  slidePlan?: SlidePlan;
}

export const CURRENT_SCHEMA_VERSION = 1 as const;
