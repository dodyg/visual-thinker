import { FONT_STACK, type TextLayout } from "@/geometry/text";

export interface TextBlockProps {
  layout: TextLayout;
  /** Top-left of the layout box in the parent's coordinates. */
  x: number;
  y: number;
  /** Resolved hex colours (principle P-4); no CSS variables so export stays standalone. */
  color: string;
  linkColor?: string;
}

/**
 * Draws a laid-out label as SVG text. One `<text>` per line (so right-to-left lines can use
 * `direction="rtl"` with `x` at the right edge, see ADR 0001), with one `<tspan>` per run.
 * Used for the screen and for export (principle P-2).
 */
const r2 = (v: number) => Math.round(v * 100) / 100;

export function TextBlock({ layout, x, y, color, linkColor }: TextBlockProps) {
  return (
    <g fill={color} xmlSpace="preserve">
      {layout.lines.map((line, i) => (
        <text
          key={i}
          x={r2(x + line.x)}
          y={r2(y + line.baseline)}
          direction={line.dir === "rtl" ? "rtl" : undefined}
        >
          {line.runs.map((run, j) => (
            <tspan
              key={j}
              fontFamily={FONT_STACK[run.font.family]}
              fontSize={run.font.sizePx}
              fontWeight={run.font.bold ? 700 : 400}
              fontStyle={run.font.italic ? "italic" : "normal"}
              textDecoration={run.href ? "underline" : run.strike ? "line-through" : undefined}
              fill={run.href && linkColor ? linkColor : undefined}
              data-href={run.href}
            >
              {run.text}
            </tspan>
          ))}
        </text>
      ))}
    </g>
  );
}
