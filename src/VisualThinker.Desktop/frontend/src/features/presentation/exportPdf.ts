import { prepareBackgroundForExport } from "@/features/backgrounds/backgrounds";
import { toast } from "sonner";
import { translate, type StringKey } from "@/features/i18n/i18n";
import type { Api } from "@/rpc/api";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { buildDeck } from "./deck";

export async function exportPresentationPdf(api: Api, suggestedName: string) {
  const t = (key: StringKey) => translate(useUiStore.getState().language, key);
  await prepareBackgroundForExport(useBoardStore.getState().doc.canvas.background);
  const { picture, slides } = buildDeck(useBoardStore.getState().doc);
  if (!picture || !slides.length) {
    toast.info(t("present.empty"));
    return false;
  }
  // Only send the public SVG and its page windows, never slide details or presenter notes.
  // The interactive camera's minimum size can cut through a neighbouring label on paper.
  const frames = slides.map((slide) => {
    const rect = slide.key.startsWith("item:") && slide.focus ? slide.focus : slide.rect;
    return { x: rect.x - picture.x, y: rect.y - picture.y, w: rect.w, h: rect.h };
  });
  try {
    const res = await api.exporter.exportPdf({
      svg: picture.svg,
      background: picture.background,
      frames,
      suggestedName,
    });
    if (res.status === "ok") {
      toast.success(`${t("export.saved")} ${res.path ?? ""}`.trim());
      return true;
    }
    if (res.status === "error") toast.error(`${t("export.failed")} ${res.error?.message ?? ""}`.trim());
  } catch {
    toast.error(t("export.failed"));
  }
  return false;
}
