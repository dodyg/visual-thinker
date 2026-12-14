import type { BoardDoc, DocState, Hue, ShapeKind, ShapeStyle } from "./types";

export function defaultShapeStyle(hue: Hue = "sky"): ShapeStyle {
  return {
    fill: `${hue}.soft`,
    stroke: `${hue}.strong`,
    strokeWidth: 2,
    strokeStyle: "solid",
    cornerRadius: 8,
    shadow: "none",
    opacity: 1,
    text: { size: "M", align: "center", font: "inter" },
  };
}

export const DEFAULT_SIZES: Record<ShapeKind, { w: number; h: number }> = {
  rectangle: { w: 160, h: 80 },
  roundedRectangle: { w: 160, h: 80 },
  ellipse: { w: 160, h: 100 },
  circle: { w: 100, h: 100 },
  diamond: { w: 140, h: 100 },
  triangle: { w: 120, h: 100 },
  hexagon: { w: 160, h: 90 },
  parallelogram: { w: 170, h: 80 },
  cylinder: { w: 120, h: 100 },
  text: { w: 160, h: 40 },
  pill: { w: 160, h: 64 },
  document: { w: 160, h: 90 },
  smallCircle: { w: 40, h: 40 },
};

export const REPLACEMENT_KINDS = Object.keys(DEFAULT_SIZES) as ShapeKind[];

export function defaultShapeStyleFor(kind: ShapeKind, hue: Hue = "sky"): ShapeStyle {
  const style = defaultShapeStyle(hue);
  return kind === "text" ? { ...style, fill: "none", stroke: "none" } : style;
}

export function emptyDocState(): DocState {
  return {
    items: {},
    order: [],
    groups: {},
    assets: {},
    canvas: { grid: true, minimap: false, zoomControls: true, viewport: { x: 0, y: 0, zoom: 1 } },
  };
}

export function emptyBoardDoc(appName: string, appVersion: string): BoardDoc {
  return {
    schemaVersion: 1,
    app: { name: appName, version: appVersion },
    canvas: { grid: true, minimap: false, zoomControls: true, viewport: { x: 0, y: 0, zoom: 1 } },
    items: [],
    groups: [],
    assets: [],
  };
}
