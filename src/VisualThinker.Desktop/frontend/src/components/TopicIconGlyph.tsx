import { createElement } from "react";
import { ICON_DATA } from "@/features/mindmap/iconData";

/** A mind map topic icon, drawn in the surrounding text colour. */
export function TopicIconGlyph({ name, size }: { name: string; size: number }) {
  const shapes = ICON_DATA[name as keyof typeof ICON_DATA] ?? [];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {shapes.map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }))}
    </svg>
  );
}
