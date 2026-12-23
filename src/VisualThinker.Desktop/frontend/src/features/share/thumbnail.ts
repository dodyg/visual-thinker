// The picture chat apps show for a shared link. It is drawn here, sent inside the page as a meta tag, and the share
// server takes it out and serves it as the link's preview image.
import { getMeasurer } from "@/canvas/measurer";
import { cachedBackground } from "@/features/backgrounds/backgrounds";
import { currentOptions } from "@/features/export/exportActions";
import { toSvg } from "@/features/export/toSvg";
import { assetDataUri } from "@/features/files/assets";
import { presentationDoc } from "@/features/presentation/deck";
import { useBoardStore } from "@/store/boardStore";

export const THUMBNAIL_W = 1200;
export const THUMBNAIL_H = 630;
const MARGIN = 48;

async function decode(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

/** The board as a 1200x630 JPEG data URI, or undefined when it cannot be drawn (the link then has no picture). */
export async function boardThumbnail(kind: "diagram" | "presentation"): Promise<string | undefined> {
  const board = useBoardStore.getState().doc;
  // A presentation leaves hidden items out of its page, so its preview must not show them either.
  const doc = kind === "presentation" ? presentationDoc(board) : board;
  const options = { ...currentOptions(), scope: "board" as const, padding: 0 as const, grid: false, background: "canvas" as const };
  try {
    const built = toSvg({ doc, options, selection: new Set(), measurer: getMeasurer(), imageHref: assetDataUri, omitBackground: true });
    if (!built) return undefined;
    const canvas = document.createElement("canvas");
    canvas.width = THUMBNAIL_W;
    canvas.height = THUMBNAIL_H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    ctx.fillStyle = built.background;
    ctx.fillRect(0, 0, THUMBNAIL_W, THUMBNAIL_H);

    const backdrop = cachedBackground(board.canvas.background);
    if (backdrop) {
      const picture = await decode(backdrop);
      const k = Math.max(THUMBNAIL_W / picture.width, THUMBNAIL_H / picture.height);
      const w = picture.width * k;
      const h = picture.height * k;
      ctx.drawImage(picture, (THUMBNAIL_W - w) / 2, (THUMBNAIL_H - h) / 2, w, h);
    }

    // A data URI rather than a blob: the SVG is self-contained and there is no URL to release.
    const diagram = await decode(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(built.svg)}`);
    const k = Math.min((THUMBNAIL_W - MARGIN * 2) / built.width, (THUMBNAIL_H - MARGIN * 2) / built.height, 2);
    const w = built.width * k;
    const h = built.height * k;
    ctx.drawImage(diagram, (THUMBNAIL_W - w) / 2, (THUMBNAIL_H - h) / 2, w, h);

    const out = canvas.toDataURL("image/jpeg", 0.85);
    return out.startsWith("data:image/jpeg;base64,") ? out : undefined;
  } catch {
    return undefined;
  }
}

/** The page with the thumbnail added to its head; unchanged when there is none. */
export function withThumbnail(html: string, thumbnail: string | undefined): string {
  if (!thumbnail) return html;
  return html.replace('<meta charset="utf-8">', (charset) => `${charset}\n<meta name="vt-thumbnail" content="${thumbnail}">`);
}
