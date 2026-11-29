import type { ShapeKind } from "@/model/types";

/** Outline of each shape kind in a 20 x 20 box, drawn with the current text colour. */
function glyph(kind: ShapeKind) {
  switch (kind) {
    case "rectangle":
      return <rect x="2.5" y="5" width="15" height="10" />;
    case "roundedRectangle":
      return <rect x="2.5" y="5" width="15" height="10" rx="3" />;
    case "ellipse":
      return <ellipse cx="10" cy="10" rx="7.5" ry="5" />;
    case "circle":
      return <circle cx="10" cy="10" r="7" />;
    case "smallCircle":
      return <circle cx="10" cy="10" r="3.5" />;
    case "diamond":
      return <path d="M10 2.5 17.5 10 10 17.5 2.5 10Z" />;
    case "triangle":
      return <path d="M10 3 17.5 16.5h-15Z" />;
    case "hexagon":
      return <path d="M6 4h8l4 6-4 6H6l-4-6Z" />;
    case "parallelogram":
      return <path d="M6 5h11.5l-3.5 10H2.5Z" />;
    case "cylinder":
      return (
        <>
          <path d="M3.5 5v10c0 1.4 3 2.5 6.5 2.5s6.5-1.1 6.5-2.5V5" />
          <ellipse cx="10" cy="5" rx="6.5" ry="2.5" />
        </>
      );
    case "pill":
      return <rect x="2" y="6" width="16" height="8" rx="4" />;
    case "document":
      return <path d="M3 4.5h14v9.5c-2.3-1.6-4.7 1.6-7-.2s-4.7 1.8-7 .2Z" />;
    case "text":
      return <path d="M5 5h10M10 5v10M8 15h4" />;
  }
}

/** A small picture of a shape kind, for lists and menus. Decorative: the name next to it says what it is. */
export function ShapeIcon({ kind, className }: { kind: ShapeKind; className?: string }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
    >
      {glyph(kind)}
    </svg>
  );
}
