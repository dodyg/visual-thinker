// Outlines for mind map topics (pure geometry, shared by the canvas, the toolbar glyphs and export).
import type { TopicShape } from "@/model/types";

/** Picker order: plain styles, geometric, callouts and labels, organic. */
export const TOPIC_SHAPES: readonly TopicShape[] = [
  "pill",
  "box",
  "circle",
  "hexagon",
  "diamond",
  "speech",
  "thought",
  "note",
  "banner",
  "flag",
  "cloud",
  "bang",
  "badge",
  "heart",
  "star",
  "shield",
  "blob",
  "underline",
  "wavy",
  "double",
  "bracket",
  "brace",
  "plain",
];

/** Closed outlines: filled with the soft colour (or the solid root fill) and stroked. */
export const PATH_SHAPES: readonly TopicShape[] = [
  "hexagon",
  "diamond",
  "circle",
  "speech",
  "thought",
  "note",
  "banner",
  "flag",
  "cloud",
  "bang",
  "badge",
  "heart",
  "star",
  "shield",
  "blob",
];

/** Open strokes with no fill: they decorate the text rather than hold it. */
export const OPEN_SHAPES: readonly TopicShape[] = ["wavy", "double", "bracket", "brace"];

/** Space a shape reserves below its body (a callout's tail); text centres in the body above it. */
export function shapeInsetBottom(shape: TopicShape): number {
  return shape === "speech" ? 10 : shape === "thought" ? 14 : 0;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** A burst: `spikes` points on the ellipse, alternating with a ring at `inner` of the radius. */
function burst(w: number, h: number, spikes: number, inner: number): string {
  const cx = w / 2;
  const cy = h / 2;
  const parts: string[] = [];
  for (let n = 0; n < spikes * 2; n++) {
    const a = (n * Math.PI) / spikes - Math.PI / 2;
    const k = n % 2 === 0 ? 1 : inner;
    parts.push(`${n === 0 ? "M" : "L"}${r2(cx + Math.cos(a) * cx * k)} ${r2(cy + Math.sin(a) * cy * k)}`);
  }
  return parts.join("") + "Z";
}

/** Scallops: arcs bulging outwards between points spaced round an ellipse inset by the bump height. */
function scallops(w: number, h: number, spacing: number): string {
  const cx = w / 2;
  const cy = h / 2;
  const bump = Math.min(10, h * 0.2);
  const rx = cx - bump * 0.6;
  const ry = cy - bump * 0.6;
  const perimeter = 2 * Math.PI * Math.sqrt((rx * rx + ry * ry) / 2);
  const n = Math.max(8, Math.round(perimeter / spacing));
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (i * 2 * Math.PI) / n - Math.PI / 2;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as const;
  });
  let d = `M${r2(pts[0]![0])} ${r2(pts[0]![1])}`;
  for (let i = 1; i <= n; i++) {
    const [x0, y0] = pts[i - 1]!;
    const [x1, y1] = pts[i % n]!;
    const r = Math.hypot(x1 - x0, y1 - y0) * 0.62;
    d += `A${r2(r)} ${r2(r)} 0 0 1 ${r2(x1)} ${r2(y1)}`;
  }
  return d + "Z";
}

/** A smooth closed curve through the midpoints of a polygon (the polygon's corners act as control points). */
function smoothClosed(pts: readonly (readonly [number, number])[]): string {
  const n = pts.length;
  const mid = (i: number) => {
    const a = pts[i % n]!;
    const b = pts[(i + 1) % n]!;
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const;
  };
  const start = mid(n - 1);
  let d = `M${r2(start[0])} ${r2(start[1])}`;
  for (let i = 0; i < n; i++) {
    const c = pts[i]!;
    const m = mid(i);
    d += `Q${r2(c[0])} ${r2(c[1])} ${r2(m[0])} ${r2(m[1])}`;
  }
  return d + "Z";
}

/** SVG path of an outline filling a w x h box; "" for shapes that are a rect, a plain underline or nothing. */
export function shapePath(shape: TopicShape, w: number, h: number): string {
  const cx = w / 2;
  const cy = h / 2;
  const X = (u: number) => r2(u * w);
  const Y = (v: number) => r2(v * h);
  switch (shape) {
    case "hexagon": {
      const i = Math.min(h / 2, w * 0.22);
      return `M${r2(i)} 0H${r2(w - i)}L${r2(w)} ${r2(cy)}L${r2(w - i)} ${r2(h)}H${r2(i)}L0 ${r2(cy)}Z`;
    }
    case "diamond":
      return `M${r2(cx)} 0L${r2(w)} ${r2(cy)}L${r2(cx)} ${r2(h)}L0 ${r2(cy)}Z`;
    case "circle":
      return `M0 ${r2(cy)}A${r2(cx)} ${r2(cy)} 0 1 1 ${r2(w)} ${r2(cy)}A${r2(cx)} ${r2(cy)} 0 1 1 0 ${r2(cy)}Z`;
    case "bang":
      return burst(w, h, 14, 0.8);
    case "badge":
      return burst(w, h, 20, 0.92);
    case "cloud":
      return scallops(w, h, 34);
    case "speech": {
      const tail = shapeInsetBottom("speech");
      const bh = h - tail;
      const r = Math.min(10, bh / 2);
      const t0 = Math.min(30, w * 0.3);
      return (
        `M${r2(r)} 0H${r2(w - r)}Q${r2(w)} 0 ${r2(w)} ${r2(r)}V${r2(bh - r)}Q${r2(w)} ${r2(bh)} ${r2(w - r)} ${r2(bh)}` +
        `H${r2(t0 + 10)}L${r2(t0 - 4)} ${r2(h)}L${r2(t0)} ${r2(bh)}H${r2(r)}Q0 ${r2(bh)} 0 ${r2(bh - r)}V${r2(r)}Q0 0 ${r2(r)} 0Z`
      );
    }
    case "thought": {
      const bh = h - shapeInsetBottom("thought");
      const dot = (x: number, y: number, rad: number) =>
        `M${r2(x - rad)} ${r2(y)}a${rad} ${rad} 0 1 0 ${rad * 2} 0a${rad} ${rad} 0 1 0 ${-rad * 2} 0Z`;
      return scallops(w, bh, 34) + dot(Math.min(26, w * 0.2), bh + 3, 4) + dot(Math.min(14, w * 0.1), h - 3, 2.5);
    }
    case "note": {
      const f = Math.min(14, h * 0.4, w * 0.3);
      return `M0 0H${r2(w - f)}L${r2(w)} ${r2(f)}V${r2(h)}H0ZM${r2(w - f)} 0V${r2(f)}H${r2(w)}`;
    }
    case "banner": {
      const n = Math.min(14, w * 0.15);
      return `M0 0H${r2(w)}L${r2(w - n)} ${r2(cy)}L${r2(w)} ${r2(h)}H0L${r2(n)} ${r2(cy)}Z`;
    }
    case "flag": {
      const n = Math.min(16, w * 0.18);
      return `M0 0H${r2(w)}L${r2(w - n)} ${r2(cy)}L${r2(w)} ${r2(h)}H0Z`;
    }
    case "heart":
      return (
        `M${X(0.5)} ${Y(1)}C${X(0.1)} ${Y(0.72)} 0 ${Y(0.5)} 0 ${Y(0.3)}C0 ${Y(0.12)} ${X(0.14)} 0 ${X(0.28)} 0` +
        `C${X(0.4)} 0 ${X(0.47)} ${Y(0.08)} ${X(0.5)} ${Y(0.2)}C${X(0.53)} ${Y(0.08)} ${X(0.6)} 0 ${X(0.72)} 0` +
        `C${X(0.86)} 0 ${X(1)} ${Y(0.12)} ${X(1)} ${Y(0.3)}C${X(1)} ${Y(0.5)} ${X(0.9)} ${Y(0.72)} ${X(0.5)} ${Y(1)}Z`
      );
    case "star": {
      const parts: string[] = [];
      for (let n = 0; n < 10; n++) {
        const a = (n * Math.PI) / 5 - Math.PI / 2;
        const k = n % 2 === 0 ? 1 : 0.5;
        parts.push(`${n === 0 ? "M" : "L"}${r2(cx + Math.cos(a) * cx * k)} ${r2(cy + Math.sin(a) * cy * k)}`);
      }
      return parts.join("") + "Z";
    }
    case "shield":
      return (
        `M${X(0.5)} 0C${X(0.65)} ${Y(0.1)} ${X(0.85)} ${Y(0.12)} ${X(1)} ${Y(0.12)}V${Y(0.5)}` +
        `C${X(1)} ${Y(0.78)} ${X(0.75)} ${Y(0.92)} ${X(0.5)} ${Y(1)}C${X(0.25)} ${Y(0.92)} 0 ${Y(0.78)} 0 ${Y(0.5)}` +
        `V${Y(0.12)}C${X(0.15)} ${Y(0.12)} ${X(0.35)} ${Y(0.1)} ${X(0.5)} 0Z`
      );
    case "blob": {
      // A soft rounded rectangle with uneven sides: corners and edge points act as control points.
      const pts = [
        [0.02 * w, 0.02 * h],
        [0.42 * w, 0],
        [w, 0.04 * h],
        [w, 0.45 * h],
        [0.97 * w, h],
        [0.58 * w, h],
        [0.03 * w, 0.96 * h],
        [0, 0.55 * h],
      ] as const;
      return smoothClosed(pts);
    }
    case "wavy": {
      const amp = 1.8;
      const step = 8;
      const y = h - 3;
      let d = `M0 ${r2(y)}`;
      for (let x = 0, up = true; x < w; x += step, up = !up) {
        const x1 = Math.min(x + step, w);
        d += `Q${r2((x + x1) / 2)} ${r2(y + (up ? -amp * 2 : amp * 2))} ${r2(x1)} ${r2(y)}`;
      }
      return d;
    }
    case "double":
      return `M0 ${r2(h - 5)}H${r2(w)}M0 ${r2(h - 1.5)}H${r2(w)}`;
    case "bracket": {
      const b = Math.min(7, w * 0.1);
      return `M${r2(b)} 1H1V${r2(h - 1)}H${r2(b)}M${r2(w - b)} 1H${r2(w - 1)}V${r2(h - 1)}H${r2(w - b)}`;
    }
    case "brace": {
      const b = Math.min(7, w * 0.08);
      const left = (x: number, dir: number) =>
        `M${r2(x + dir * b * 1.6)} 1Q${r2(x + dir * b)} 1 ${r2(x + dir * b)} ${r2(b * 1.2)}V${r2(cy - b)}` +
        `Q${r2(x + dir * b)} ${r2(cy)} ${r2(x)} ${r2(cy)}Q${r2(x + dir * b)} ${r2(cy)} ${r2(x + dir * b)} ${r2(cy + b)}` +
        `V${r2(h - b * 1.2)}Q${r2(x + dir * b)} ${r2(h - 1)} ${r2(x + dir * b * 1.6)} ${r2(h - 1)}`;
      return left(1, 1) + left(w - 1, -1);
    }
    default:
      return "";
  }
}
