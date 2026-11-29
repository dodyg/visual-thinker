// Subtle fill patterns for mind map topics. Plain SVG <pattern> so the canvas and export draw the same thing.
import type { TopicPattern } from "@/model/types";

export const TOPIC_PATTERNS: readonly TopicPattern[] = ["dots", "stripes", "crosshatch", "grid", "waves", "zigzag"];

/** How strongly the pattern shows over the fill. Kept low: it is a texture, not a decoration. */
export const PATTERN_OPACITY = 0.3;

/** A small preview of a pattern for pickers. */
export function PatternSwatch({ kind }: { kind: TopicPattern }) {
  const id = `swatch-${kind}`;
  return (
    <svg width={18} height={14} viewBox="0 0 18 14" aria-hidden>
      <defs>
        <PatternDef id={id} kind={kind} color="currentColor" />
      </defs>
      <rect x={1} y={1} width={16} height={12} rx={3} fill={`url(#${id})`} stroke="currentColor" strokeWidth={1} />
    </svg>
  );
}

/** The `<pattern>` element for a kind, drawn in `color`. Reference it with fill="url(#id)". */
export function PatternDef({ id, kind, color }: { id: string; kind: TopicPattern; color: string }) {
  const line = { stroke: color, strokeWidth: 1, fill: "none" } as const;
  switch (kind) {
    case "dots":
      return (
        <pattern id={id} width={8} height={8} patternUnits="userSpaceOnUse">
          <circle cx={4} cy={4} r={1.1} fill={color} />
        </pattern>
      );
    case "stripes":
      return (
        <pattern id={id} width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 0V7" stroke={color} strokeWidth={2} />
        </pattern>
      );
    case "crosshatch":
      return (
        <pattern id={id} width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 0V8M0 0H8" {...line} />
        </pattern>
      );
    case "grid":
      return (
        <pattern id={id} width={10} height={10} patternUnits="userSpaceOnUse">
          <path d="M10 0H0V10" {...line} />
        </pattern>
      );
    case "waves":
      return (
        <pattern id={id} width={12} height={7} patternUnits="userSpaceOnUse">
          <path d="M0 3.5Q3 0.5 6 3.5T12 3.5" {...line} />
        </pattern>
      );
    case "zigzag":
      return (
        <pattern id={id} width={8} height={7} patternUnits="userSpaceOnUse">
          <path d="M0 6L4 1L8 6" {...line} />
        </pattern>
      );
  }
}
