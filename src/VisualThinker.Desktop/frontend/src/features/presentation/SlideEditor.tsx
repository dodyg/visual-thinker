import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getMeasurer } from "@/canvas/measurer";
import { visibleRect } from "@/features/export/exportActions";
import { useT } from "@/features/i18n/i18n";
import { itemBounds, unionRects } from "@/geometry/bounds";
import { editFrame, editSlide, removeFrame } from "@/store/actions/slidePlan";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import type { Slide } from "./slides";

/** A frame is a fixed camera window. Exclude the part of the canvas covered by the slide panel. */
export function captureRect(panelWidth: number) {
  const { doc } = useBoardStore.getState();
  const bounds = unionRects(
    [...useUiStore.getState().selection].flatMap((id) => {
      const item = doc.items[id];
      return item ? (itemBounds(item, doc, getMeasurer()) ?? []) : [];
    }),
  );
  if (bounds) return { x: bounds.x - 16, y: bounds.y - 16, w: bounds.w + 32, h: bounds.h + 32 };
  const view = visibleRect();
  if (!view || view.h < 8) return undefined;
  return { ...view, w: Math.max(8, view.w - panelWidth / doc.canvas.viewport.zoom) };
}

export function SlideEditor({ slide, panelWidth }: { slide: Slide; panelWidth: () => number }) {
  const t = useT();
  const info = useBoardStore((s) => s.doc.slidePlan?.details?.find((d) => d.key === slide.key));
  const textGesture = {
    onFocus: () => useBoardStore.getState().beginGesture(),
    onBlur: () => useBoardStore.getState().endGesture("Edit slide text"),
  };
  const frame = slide.key.startsWith("frame:");
  return (
    <section
      className="flex max-h-[44%] flex-col gap-2 overflow-y-auto border-t px-3 py-3 text-xs"
      data-testid="slide-editor"
    >
      {frame ? (
        <>
          <div className="flex items-center gap-1">
            <input
              {...textGesture}
              className="min-w-0 flex-1 rounded-md border px-2 py-1.5 font-medium"
              aria-label={t("slides.name")}
              data-testid="frame-name"
              maxLength={200}
              value={slide.title}
              onChange={(e) => editFrame(slide.key, { title: e.target.value })}
            />
            <Button
              variant="outline"
              size="sm"
              data-testid="frame-update"
              onClick={() => {
                const rect = captureRect(panelWidth());
                if (rect) editFrame(slide.key, { rect });
              }}
            >
              {t("slides.update")}
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              data-testid="frame-delete"
              aria-label={t("slides.delete")}
              title={t("slides.delete")}
              onClick={() => removeFrame(slide.key)}
            >
              <Trash2 />
            </Button>
          </div>
          <p className="text-muted-foreground">{t("slides.hideFrame")}</p>
        </>
      ) : (
        <h3 className="truncate text-sm font-medium">{slide.title}</h3>
      )}
      <div className="flex flex-wrap gap-4">
        {(["spotlight", "reveal"] as const).map((k) => (
          <label key={k} className="flex items-center gap-1.5">
            <input
              type="checkbox"
              className="accent-primary"
              data-testid={"slide-" + k}
              checked={!!info?.[k]}
              onChange={(e) => editSlide(slide.key, { [k]: e.target.checked })}
            />
            {t(k === "reveal" ? "slides.reveal" : "slides.spotlight")}
          </label>
        ))}
      </div>
      <label className="flex items-center justify-between gap-2" htmlFor="presenter-notes">
        {t("slides.notes")}
        <span className="text-muted-foreground">{t("slides.local")}</span>
      </label>
      <textarea
        {...textGesture}
        id="presenter-notes"
        className="min-h-14 resize-y rounded-md border p-2 text-sm"
        data-testid="slide-notes"
        rows={3}
        maxLength={10000}
        value={info?.notes ?? ""}
        onChange={(e) => editSlide(slide.key, { notes: e.target.value })}
      />
    </section>
  );
}
