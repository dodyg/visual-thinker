import type { ShapeItem, ShapeKind } from "@/model/types";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ShapeGeometry {
  /** SVG path data in local coordinates (0,0)-(w,h). Empty for the text kind (no outline). */
  d: string;
  /** Inner rectangle where the label goes. */
  textBox: Rect;
}

const n = (v: number) => Number(v.toFixed(2));

function roundedRect(w: number, h: number, r: number): string {
  const rr = n(Math.max(0, Math.min(r, w / 2, h / 2)));
  if (rr === 0) return `M0 0H${n(w)}V${n(h)}H0Z`;
  return (
    `M${rr} 0H${n(w - rr)}A${rr} ${rr} 0 0 1 ${n(w)} ${rr}V${n(h - rr)}A${rr} ${rr} 0 0 1 ${n(w - rr)} ${n(h)}` +
    `H${rr}A${rr} ${rr} 0 0 1 0 ${n(h - rr)}V${rr}A${rr} ${rr} 0 0 1 ${rr} 0Z`
  );
}

function ellipse(cx: number, cy: number, rx: number, ry: number): string {
  return `M${n(cx - rx)} ${n(cy)}A${n(rx)} ${n(ry)} 0 1 0 ${n(cx + rx)} ${n(cy)}A${n(rx)} ${n(ry)} 0 1 0 ${n(cx - rx)} ${n(cy)}Z`;
}

/** Text fits inside an ellipse when its box is the inscribed rectangle (1/sqrt(2) of each axis). */
function inscribed(cx: number, cy: number, rx: number, ry: number): Rect {
  const k = Math.SQRT1_2;
  return { x: n(cx - rx * k), y: n(cy - ry * k), w: n(2 * rx * k), h: n(2 * ry * k) };
}

const full = (w: number, h: number): Rect => ({ x: 0, y: 0, w, h });

/** Pure outline and text box for every shape kind. `cornerRadius` only affects roundedRectangle. */
export function shapePath(kind: ShapeKind, w: number, h: number, cornerRadius = 8): ShapeGeometry {
  switch (kind) {
    case "rectangle":
      return { d: roundedRect(w, h, 0), textBox: full(w, h) };
    case "roundedRectangle":
      return { d: roundedRect(w, h, cornerRadius), textBox: full(w, h) };
    case "pill":
      return { d: roundedRect(w, h, h / 2), textBox: { x: n(h / 4), y: 0, w: n(Math.max(0, w - h / 2)), h } };
    case "ellipse":
      return { d: ellipse(w / 2, h / 2, w / 2, h / 2), textBox: inscribed(w / 2, h / 2, w / 2, h / 2) };
    case "circle":
    case "smallCircle": {
      const r = Math.min(w, h) / 2;
      return { d: ellipse(w / 2, h / 2, r, r), textBox: inscribed(w / 2, h / 2, r, r) };
    }
    case "diamond":
      return {
        d: `M${n(w / 2)} 0L${n(w)} ${n(h / 2)}L${n(w / 2)} ${n(h)}L0 ${n(h / 2)}Z`,
        textBox: { x: n(w / 4), y: n(h / 4), w: n(w / 2), h: n(h / 2) },
      };
    case "triangle":
      return {
        d: `M${n(w / 2)} 0L${n(w)} ${n(h)}L0 ${n(h)}Z`,
        textBox: { x: n(w * 0.25), y: n(h * 0.5), w: n(w * 0.5), h: n(h * 0.45) },
      };
    case "hexagon": {
      const i = w * 0.2;
      return {
        d: `M${n(i)} 0L${n(w - i)} 0L${n(w)} ${n(h / 2)}L${n(w - i)} ${n(h)}L${n(i)} ${n(h)}L0 ${n(h / 2)}Z`,
        textBox: { x: n(i), y: 0, w: n(w - 2 * i), h },
      };
    }
    case "parallelogram": {
      const s = w * 0.2;
      return {
        d: `M${n(s)} 0L${n(w)} 0L${n(w - s)} ${n(h)}L0 ${n(h)}Z`,
        textBox: { x: n(s), y: 0, w: n(w - 2 * s), h },
      };
    }
    case "cylinder": {
      const cap = Math.min(h * 0.2, 24); // cap height
      const ry = cap / 2;
      const rx = w / 2;
      const body =
        `M0 ${n(ry)}A${n(rx)} ${n(ry)} 0 0 1 ${n(w)} ${n(ry)}V${n(h - ry)}` +
        `A${n(rx)} ${n(ry)} 0 0 1 0 ${n(h - ry)}Z`;
      const rim = `M0 ${n(ry)}A${n(rx)} ${n(ry)} 0 0 0 ${n(w)} ${n(ry)}`; // front edge of the top ellipse
      return { d: body + rim, textBox: { x: 0, y: n(cap), w, h: n(Math.max(0, h - cap - ry)) } };
    }
    case "document": {
      const a = Math.min(h * 0.1, 10); // wave amplitude
      return {
        d: `M0 0H${n(w)}V${n(h - a)}Q${n(w * 0.75)} ${n(h - 2 * a)} ${n(w * 0.5)} ${n(h - a)}T0 ${n(h - a)}Z`,
        textBox: { x: 0, y: 0, w, h: n(h - 2 * a) },
      };
    }
    case "text":
      return { d: "", textBox: full(w, h) };
  }
}

/** Reserve the upper part of an icon node for its graphic, including during text editing. */
export function itemGeometry(item: ShapeItem): ShapeGeometry {
  const geometry = shapePath(item.kind, item.w, item.h, item.style.cornerRadius);
  if (item.symbol) {
    const y = Math.min(item.h * 0.62, item.w * 0.75);
    geometry.textBox = { x: 0, y, w: item.w, h: item.h - y };
  }
  return geometry;
}
