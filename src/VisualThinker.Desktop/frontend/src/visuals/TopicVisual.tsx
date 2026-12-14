import { OPEN_SHAPES, PATH_SHAPES, shapeInsetBottom, shapePath } from "@/features/mindmap/shapes";
import { PATTERN_OPACITY, PatternDef } from "@/features/mindmap/patterns";
import { createElement } from "react";
import { HUE_TABLE, NEUTRALS, type Theme } from "@/features/color/palette";
import { resolveColor, resolveTextColor } from "@/features/color/resolve";
import { branchEdges, taperedPath } from "@/features/mindmap/geometry";
import { topicIconSize, topicIconSpace, topicLevel, topicMetrics, topicShape, topicText } from "@/features/mindmap/layout";
import { ICON_DATA, type TopicIcon } from "@/features/mindmap/iconData";
import { branchHue } from "@/features/mindmap/model";
import type { Rect } from "@/geometry/bounds";
import { layoutText, type Measurer } from "@/geometry/text";
import type { ColorRef, Id, MindMapItem } from "@/model/types";
import { TextBlock } from "./TextBlock";


export interface TopicVisualProps {
  map: MindMapItem;
  topicId: Id;
  /** Size of the topic's box (from the layout). Drawn at (0, 0). */
  w: number;
  h: number;
  theme: Theme;
  measurer: Measurer;
  /** Hides the label while the HTML editor overlay is open. */
  hideText?: boolean;
  /** Number of topics hidden below a collapsed topic: draws the badge when above 0. */
  hidden?: number;
  /** Which side the badge sits on (the side facing away from the root). */
  badgeSide?: "left" | "right" | "bottom" | "top";
}

/**
 * The one drawing of a topic, used on screen and in export (principle P-2): the root is a bold pill, first-level
 * topics sit in a soft-filled rounded box, deeper topics are underlined text.
 */
export function TopicVisual({
  map,
  topicId,
  w,
  h,
  theme,
  measurer,
  hideText,
  hidden = 0,
  badgeSide = "right",
}: TopicVisualProps) {
  const topic = map.topics[topicId];
  if (!topic) return null;
  const level = topicLevel(map, topicId);
  const k = topicMetrics(map, topicId);
  const shape = topicShape(map, topicId);
  const open = OPEN_SHAPES.includes(shape);
  const boxed = shape !== "underline" && shape !== "plain" && !open;
  const inset = shapeInsetBottom(shape);
  const filled = level === "root" && boxed; // the root's box is a solid fill with light text
  const hue = branchHue(map, topicId);
  const soft = `${hue}.soft` as ColorRef;
  const base = resolveColor(`${hue}.base` as ColorRef, theme, "stroke")!;
  const s = topicText(map, topicId);
  const space = topicIconSpace(map, topicId);
  const iconSize = topicIconSize(map, topicId);
  const layout = layoutText(s.label, s.style, Math.max(1, w - 2 * k.padX - space), measurer, s.options);
  const rootFill = resolveColor((topic.color ? `${topic.color}.base` : "slate.strong") as ColorRef, theme, "stroke")!;
  const textColor = filled ? NEUTRALS[theme].canvas : resolveTextColor(soft, undefined, theme);
  const top = Math.max(0, (h - inset - layout.height) / 2);
  // A pattern textures the fill of the shapes that have one; the root's solid fill gets a light texture.
  const pattern = boxed ? topic.pattern : undefined;
  const patternColor = filled ? NEUTRALS[theme].canvas : base;
  const patternId = `vt-pat-${pattern}-${hue}-${theme}-${filled ? "f" : "s"}`;
  const textureShape = pattern ? (
    <>
      <defs>
        <PatternDef id={patternId} kind={pattern} color={patternColor} />
      </defs>
      {PATH_SHAPES.includes(shape) ? (
        <path d={shapePath(shape, w, h)} fill={`url(#${patternId})`} opacity={PATTERN_OPACITY} />
      ) : (
        <rect
          width={w}
          height={h}
          rx={shape === "pill" ? h / 2 : 10}
          fill={`url(#${patternId})`}
          opacity={PATTERN_OPACITY}
        />
      )}
    </>
  ) : null;

  return (
    <g>
      {boxed && PATH_SHAPES.includes(shape) && (
        <path
          d={shapePath(shape, w, h)}
          fill={filled ? rootFill : resolveColor(soft, theme, "fill")!}
          stroke={filled ? undefined : base}
          strokeWidth={filled ? undefined : 1.5}
          strokeLinejoin="round"
        />
      )}
      {boxed && !PATH_SHAPES.includes(shape) && (
        <rect
          width={w}
          height={h}
          rx={shape === "pill" ? h / 2 : 10}
          fill={filled ? rootFill : resolveColor(soft, theme, "fill")!}
          stroke={filled ? undefined : base}
          strokeWidth={filled ? undefined : 1.5}
        />
      )}
      {textureShape}
      {open && (
        <path
          d={shapePath(shape, w, h)}
          fill="none"
          stroke={base}
          strokeWidth={shape === "wavy" || shape === "double" ? 1.6 : 1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {shape === "underline" && <rect x={0} y={h - 2} width={w} height={2} rx={1} fill={base} />}
      {!hideText && layout.lines.length > 0 && (
        <TextBlock layout={layout} x={k.padX + space} y={top} color={textColor} linkColor={filled ? undefined : theme === "dark" ? HUE_TABLE.sky.base : HUE_TABLE.sky.strong} />
      )}
      {!hideText && topic.icon && topic.icon in ICON_DATA && (
        <TopicIconGlyph
          name={topic.icon as TopicIcon}
          x={k.padX}
          y={(h - inset - iconSize) / 2}
          size={iconSize}
          color={textColor}
        />
      )}
      {hidden > 0 && (
        <CollapsedBadge w={w} h={h} count={hidden} side={badgeSide} color={base} theme={theme} />
      )}
    </g>
  );
}

/** A lucide-style stroke icon (24x24 design grid) scaled to `size` at (x, y). */
function TopicIconGlyph({ name, x, y, size, color }: { name: TopicIcon; x: number; y: number; size: number; color: string }) {
  return (
    <g
      transform={`translate(${x} ${y}) scale(${size / 24})`}
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICON_DATA[name].map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }))}
    </g>
  );
}

function CollapsedBadge({
  w,
  h,
  count,
  side,
  color,
  theme,
}: {
  w: number;
  h: number;
  count: number;
  side: "left" | "right" | "bottom" | "top";
  color: string;
  theme: Theme;
}) {
  const r = 9;
  const cx = side === "right" ? w + r + 2 : side === "left" ? -r - 2 : w / 2;
  const cy = side === "bottom" ? h + r + 2 : side === "top" ? -r - 2 : h / 2;
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={color} />
      <text
        x={cx}
        y={cy + 3.5}
        textAnchor="middle"
        fontSize={10}
        fontWeight={700}
        fontFamily="Inter, sans-serif"
        fill={NEUTRALS[theme].canvas}
      >
        {count > 99 ? "99+" : count}
      </text>
    </g>
  );
}

/** The branch edges of a map, drawn in board coordinates (the caller supplies the absolute rectangles). */
export function MapEdgesVisual({
  layers,
  map,
  rects,
  theme,
}: {
  map: MindMapItem;
  rects: Map<Id, Rect>;
  layers?: ReadonlyMap<Id, number> | undefined;
  theme: Theme;
}) {
  return (
    <g>
      {branchEdges(map, rects).map(({ parentId, childId }) => (
        <path
          key={childId}
          data-layer={layers?.get(childId)}
          d={taperedPath(rects.get(parentId)!, rects.get(childId)!, map.layout === "down" || map.layout === "balancedVertical")}
          fill={resolveColor(`${branchHue(map, childId)}.base` as ColorRef, theme, "stroke")!}
        />
      ))}
    </g>
  );
}

/** Side of the badge for a topic: away from the root in left/right layouts, below in the down layout. */
export function badgeSideFor(map: MindMapItem, rect: Rect): "left" | "right" | "bottom" | "top" {
  if (map.layout === "down") return "bottom";
  if (map.layout === "balancedVertical") return rect.y + rect.h / 2 < 0 ? "top" : "bottom";
  return rect.x + rect.w / 2 < 0 ? "left" : "right";
}
