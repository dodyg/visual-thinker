import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { intersects, itemBounds, unionRects, type Rect } from "@/geometry/bounds";
import type { Measurer } from "@/geometry/text";
import { NEUTRALS } from "@/features/color/palette";
import type { DocState, ExportOptions, Id, Item } from "@/model/types";
import { layoutInDoc } from "@/geometry/connectorLayout";
import { ConnectorVisual } from "@/visuals/ConnectorVisual";
import { ShadowFilter } from "@/visuals/defs";
import { ShapeVisual } from "@/visuals/ShapeVisual";
import { StickyVisual } from "@/visuals/StickyVisual";
import { ImageVisual } from "@/visuals/ImageVisual";
import { absoluteRect, mapLayout } from "@/features/mindmap/geometry";
import { hiddenCount } from "@/features/mindmap/model";
import { badgeSideFor, MapEdgesVisual, TopicVisual } from "@/visuals/TopicVisual";

export interface SvgRequest {
  doc: DocState;
  options: ExportOptions;
  selection: ReadonlySet<Id>;
  /** The visible area in flow coordinates; used by the "visible" scope. */
  viewportRect?: Rect;
  measurer: Measurer;
  /** Where an image's pixels come from in the SVG (a data URI). Images without one are drawn as a plain box. */
  imageHref?: (assetId: string) => string | undefined;
  /** The board's background picture as a data URI; drawn over the canvas colour when the export uses the canvas background. */
  backdropHref?: string;
  /** Leaves out the canvas colour and picture, for a page that paints them behind the SVG itself. */
  omitBackground?: boolean;
  /** Reserved: fonts are not embedded yet (the host has them; the webview fallback uses the page's). */
  embedFonts?: boolean;
  /** Numeric layers let a presentation reveal items without embedding board IDs. */
  layers?: ReadonlyMap<Id, number>;
  topicLayers?: ReadonlyMap<Id, ReadonlyMap<Id,number>>;
}

export interface SvgResult {
  x: number;
  y: number;
  svg: string;
  /** Size in CSS px at scale 1, padding included (whole numbers). */
  width: number;
  height: number;
  /** `#rrggbb` or "transparent": what the host clears to. */
  background: string;
}

const GRID_GAP = 16;
const GRID_ID = "vt-export-grid";

function itemsInScope(req: SvgRequest): Item[] {
  const { doc, options, selection, viewportRect } = req;
  const all = doc.order.flatMap((id) => (doc.items[id] ? [doc.items[id]] : []));
  if (options.scope === "selection") {
    // A connector comes along when both items it joins are selected (or it is selected itself).
    return all.filter((i) =>
      i.type === "connector"
        ? selection.has(i.id) || (selection.has(i.source.itemId) && selection.has(i.target.itemId))
        : selection.has(i.id),
    );
  }
  if (options.scope === "visible" && viewportRect)
    return all.filter((i) => {
      const b = itemBounds(i, doc, req.measurer);
      return b !== null && intersects(b, viewportRect);
    });
  return all;
}

/** The area an export covers, before padding, or null when there is nothing to draw. */
export function exportBounds(req: SvgRequest): Rect | null {
  if (req.options.scope === "visible" && req.viewportRect) return req.viewportRect;
  return unionRects(itemsInScope(req).flatMap((i) => itemBounds(i, req.doc, req.measurer) ?? []));
}

/** Renders SVG elements inside an <svg> root (so React uses the SVG namespace and casing) and returns the inside. */
function svgMarkup(node: ReactNode): string {
  const wrapped = renderToStaticMarkup(<svg>{node}</svg>);
  return wrapped.slice(wrapped.indexOf(">") + 1, wrapped.lastIndexOf("</svg>"));
}

/**
 * Every shadowed item gets its own filter definition. Svg.Skia reuses a filter's rendered result for other elements of
 * the same size that reference the same filter id, which drew the wrong shape (found in Gate 1).
 */
const shadowIdOf = (item: Item) => `vt-shadow-${item.id}`;
const hasShadow = (item: Item) =>
  item.type === "sticky" || (item.type === "shape" && item.style.shadow === "soft");

function itemMarkup(item: Item, req: SvgRequest): string {
  const theme = req.options.theme;
  switch (item.type) {
    case "shape":
      return svgMarkup(
        <ShapeVisual item={item} theme={theme} measurer={req.measurer} shadowId={shadowIdOf(item)} />,
      );
    case "image":
      return svgMarkup(<ImageVisual item={item} href={req.imageHref?.(item.assetId)} />);
    case "sticky":
      return svgMarkup(<StickyVisual item={item} measurer={req.measurer} shadowId={shadowIdOf(item)} />);
    case "connector": {
      const layout = layoutInDoc(req.doc, item, req.measurer);
      return layout
        ? svgMarkup(
            <ConnectorVisual
              connector={item}
              layout={layout}
              theme={theme}
              measurer={req.measurer}
              labelBackground={req.options.background === "transparent" ? null : undefined}
            />,
          )
        : "";
    }
    case "mindmap": {
      // Drawn in board coordinates (not translated by the caller): branches first, then the topics.
      const rel = mapLayout(item, req.measurer);
      const abs = new Map([...rel].map(([id, r]) => [id, absoluteRect(item, r)]));
      return svgMarkup(
        <>
          <MapEdgesVisual layers={req.topicLayers?.get(item.id)} map={item} rects={abs} theme={theme} />
          {[...rel].map(([id, r]) => (
            <g key={id} data-layer={req.topicLayers?.get(item.id)?.get(id)} transform={`translate(${item.x + r.x},${item.y + r.y})`}>
              <TopicVisual
                map={item}
                topicId={id}
                w={r.w}
                h={r.h}
                theme={theme}
                measurer={req.measurer}
                hidden={hiddenCount(item, id)}
                badgeSide={badgeSideFor(item, r)}
              />
            </g>
          ))}
        </>,
      );
    }
    default:
      return ""; // stickies, images, connectors and mind maps get their visuals in P2/P3
  }
}

/**
 * Serializes the export scope to a standalone SVG, from the board model and through the same visual components the
 * canvas uses (principle P-2). Returns null when the scope is empty.
 */
export function toSvg(req: SvgRequest): SvgResult | null {
  const bounds = exportBounds(req);
  if (!bounds || bounds.w <= 0 || bounds.h <= 0) return null;
  const { padding, theme, grid } = req.options;
  const x = Math.floor(bounds.x - padding);
  const y = Math.floor(bounds.y - padding);
  const width = Math.ceil(bounds.x + bounds.w + padding) - x;
  const height = Math.ceil(bounds.y + bounds.h + padding) - y;

  const canvasHex = NEUTRALS[theme].canvas;
  const background =
    req.options.background === "transparent"
      ? "transparent"
      : req.options.background === "white"
        ? "#FFFFFF"
        : canvasHex;

  const scoped = itemsInScope(req);
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="${x} ${y} ${width} ${height}">`,
    svgMarkup(
      <defs>
        {scoped.filter(hasShadow).map((i) => (
          <ShadowFilter key={i.id} id={shadowIdOf(i)} />
        ))}
      </defs>,
    ),
  ];
  if (grid) {
    const dot = NEUTRALS[theme].gridDot;
    parts.push(
      `<defs><pattern id="${GRID_ID}" width="${GRID_GAP}" height="${GRID_GAP}" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="${dot}"/></pattern></defs>`,
    );
  }
  if (background !== "transparent" && !req.omitBackground) {
    parts.push(`<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${background}"/>`);
  }
  if (req.options.background === "canvas" && req.backdropHref && !req.omitBackground)
    parts.push(
      `<image x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice" href="${req.backdropHref}" xlink:href="${req.backdropHref}"/>`,
    );
  if (grid)
    parts.push(`<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="url(#${GRID_ID})"/>`);
  const append = (item: Item, markup: string) => {
    const layer = req.layers?.get(item.id);
    parts.push(layer === undefined ? markup : `<g data-layer="${layer}">${markup}</g>`);
  };
  // Connectors go under the shapes, as on the canvas (React Flow draws its edge layer below the nodes).
  for (const item of scoped.filter((i) => i.type === "connector")) append(item, itemMarkup(item, req));
  for (const item of scoped) {
    if (item.type === "connector") continue;
    const markup = itemMarkup(item, req);
    if (item.type === "mindmap") append(item, markup);
    else if (markup && "x" in item) append(item, `<g transform="translate(${item.x},${item.y})">${markup}</g>`);
  }
  parts.push("</svg>");
  return { svg: parts.join(""), x, y, width, height, background };
}
