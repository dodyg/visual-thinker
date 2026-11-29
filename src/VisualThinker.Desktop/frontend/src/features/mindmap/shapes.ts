// Outlines for mind map topics (pure geometry, shared by the canvas, the toolbar glyphs and export).
import type { TopicShape } from "@/model/types";

export const TOPIC_SHAPES: readonly TopicShape[] = [
  "pill",
  "box",
  "circle",
  "hexagon",
  "cloud",
  "bang",
  "underline",
  "plain",
];

/** Shapes drawn as a closed path (the others are a rect, a line or nothing). */
export const PATH_SHAPES: readonly TopicShape[] = ["hexagon", "cloud", "bang", "circle"];

const r2 = (n: number) => Math.round(n * 100) / 100;

/** SVG path of an outline filling a w x h box. */
export function shapePath(shape: TopicShape, w: number, h: number): string {
  const cx = w / 2;
  const cy = h / 2;
  if (shape === "hexagon") {
    const i = Math.min(h / 2, w * 0.22);
    return `M${r2(i)} 0H${r2(w - i)}L${r2(w)} ${r2(cy)}L${r2(w - i)} ${r2(h)}H${r2(i)}L0 ${r2(cy)}Z`;
  }
  if (shape === "circle") {
    return `M0 ${r2(cy)}A${r2(cx)} ${r2(cy)} 0 1 1 ${r2(w)} ${r2(cy)}A${r2(cx)} ${r2(cy)} 0 1 1 0 ${r2(cy)}Z`;
  }
  if (shape === "bang") {
    const spikes = 14;
    const parts: string[] = [];
    for (let n = 0; n < spikes * 2; n++) {
      const a = (n * Math.PI) / spikes - Math.PI / 2;
      const k = n % 2 === 0 ? 1 : 0.8;
      parts.push(`${n === 0 ? "M" : "L"}${r2(cx + Math.cos(a) * cx * k)} ${r2(cy + Math.sin(a) * cy * k)}`);
    }
    return parts.join("") + "Z";
  }
  if (shape === "cloud") {
    // Scallops: arcs bulging outwards between points spaced round an ellipse inset by the bump height.
    const bump = Math.min(10, h * 0.2);
    const rx = cx - bump * 0.6;
    const ry = cy - bump * 0.6;
    const perimeter = 2 * Math.PI * Math.sqrt((rx * rx + ry * ry) / 2);
    const n = Math.max(8, Math.round(perimeter / 34));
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
  return "";
}
