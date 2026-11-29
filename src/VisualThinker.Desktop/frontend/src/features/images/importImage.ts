// Adding an image to the board (P3-06): the page never decodes or stores image bytes itself (principle P-7). The host
// re-encodes the file to a clean PNG and keeps it in the board session; the page gets the PNG back for display.
import { toast } from "sonner";
import { translate } from "@/features/i18n/i18n";
import { addAsset } from "@/features/files/assets";
import { newId } from "@/model/ids";
import type { Id, ImageItem } from "@/model/types";
import { api as realApi, type Api } from "@/rpc/api";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";

/** The longest side an image is shown at when first placed (its pixels are kept in full). */
export const INITIAL_MAX_SIDE = 480;
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/bmp"] as const;

export const isImageFile = (f: { type: string }): boolean => f.type.startsWith("image/");

/** The size an image is first drawn at: natural size, shrunk to at most 480 px on the long side. */
export function initialSize(w: number, h: number): { w: number; h: number } {
  const k = Math.min(1, INITIAL_MAX_SIDE / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Message for a refused image, by the host's error code. */
function refusal(code: string | undefined): string {
  const language = useUiStore.getState().language;
  return translate(language, code === "image:too_large" ? "image.tooLarge" : "image.cannotRead");
}

/**
 * Sends an image file to the host and, when accepted, adds an image item centred on `at` (flow coordinates), selected,
 * as one undo step. Returns the new item id, or null when the host refused it (a message is shown).
 */
export async function importImageBlob(
  blob: Blob,
  at: { x: number; y: number },
  api: Api = realApi,
): Promise<Id | null> {
  const boardId = useUiStore.getState().boardId;
  if (!boardId) return null;
  let res;
  try {
    res = await api.board.importImage({
      boardId,
      dataBase64: await toBase64(blob),
      mimeType: blob.type || "application/octet-stream",
    });
  } catch {
    toast.error(refusal(undefined));
    return null;
  }
  if (res.status !== "ok" || !res.asset) {
    toast.error(refusal(res.error?.code));
    return null;
  }
  const { id: assetId, w, h, pngBase64 } = res.asset;
  addAsset(assetId, pngBase64);
  const size = initialSize(w, h);
  const id = newId();
  const item: ImageItem = {
    id,
    type: "image",
    x: Math.round(at.x - size.w / 2),
    y: Math.round(at.y - size.h / 2),
    w: size.w,
    h: size.h,
    assetId,
  };
  useBoardStore.getState().apply("Add image", (d) => {
    d.assets[assetId] = { id: assetId, file: `assets/${assetId}.png`, w, h };
    d.items[id] = item;
    d.order.push(id);
  });
  useUiStore.getState().setSelection([id]);
  return id;
}
