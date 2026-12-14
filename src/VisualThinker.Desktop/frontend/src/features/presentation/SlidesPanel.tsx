import { useApi } from "@/rpc/api";
import { artwork } from "./deck";
import { exportPresentationPdf } from "./exportPdf";
import { SlideEditor, captureRect } from "./SlideEditor";
import { SlideImage, pictureUrl } from "./PresentationStage";
import { ChevronDown, ChevronUp, Scan, Eye, EyeOff, GripVertical, Play, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/features/i18n/i18n";
import { getCanvasCommands } from "@/features/shortcuts/keymap";
import {
  addFrame,
  setTransition,
  moveSlide,
  resetSlidePlan,
  setSlideHidden,
} from "@/store/actions/slidePlan";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { plannedSlides, startPresentation } from "./presentation";

/**
 * The list of slides the board gives, to put in the order wanted: drag a row, or use its arrows (or Alt+Up and
 * Alt+Down on a row), hide the ones to skip, click one to see it on the canvas. The order is kept in the board.
 */
export function SlidesPanel() {
  const t = useT();
  const api = useApi();
  const panel = useRef<HTMLElement>(null);
  const panelWidth = () => panel.current?.clientWidth ?? 0;
  const selected = useUiStore((s) => s.selection.size > 0);
  const theme = useUiStore((s) => s.theme);
  const language = useUiStore((s) => s.language);
  const open = useUiStore((s) => s.slidesPanelOpen);
  const presenting = useUiStore((s) => s.presentation !== null);
  const setOpen = useUiStore((s) => s.setSlidesPanelOpen);
  // Slides follow the board, so the list is worked out again whenever the board changes.
  const doc = useBoardStore((s) => s.doc);
  const plan = doc.slidePlan;
  // The planning helpers read stores. Avoid rebuilding the artwork for note edits and canvas pans.
  const list = useMemo(
    () => (open ? plannedSlides() : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, doc.items, doc.order, plan?.frames, plan?.hidden, plan?.order, language],
  );
  const preview = useMemo(() => {
    const picture = open && !presenting ? artwork(useBoardStore.getState().doc) : null;
    return picture ? { picture, url: pictureUrl(picture) } : null;
  }, [open, presenting, doc.items, doc.order, doc.assets, doc.exportOptions, theme]); // eslint-disable-line react-hooks/exhaustive-deps
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [current, setCurrent] = useState<string | null>(null);

  if (!open || presenting) return null;
  const active = list.find((e) => e.slide.key === current)?.slide ?? list[0]?.slide;
  const shown = list.filter((e) => !e.hidden).length;

  const jump = (index: number) => {
    const entry = list[index];
    if (!entry) return;
    setCurrent(entry.slide.key);
    getCanvasCommands()?.showRect(entry.slide.rect);
  };

  const drop = (to: number) => {
    if (dragging !== null) moveSlide(list, dragging, to);
    setDragging(null);
    setOver(null);
  };

  return (
    <aside
      dir={language === "ar" ? "rtl" : "ltr"}
      ref={panel}
      className="bg-background absolute top-0 right-0 bottom-0 z-20 flex w-[min(23rem,96vw)] flex-col border-s shadow-md"
      aria-label={t("slides.title")}
      data-testid="slides-panel"
    >
      <header className="flex items-center justify-between gap-2 border-b px-3 py-2">
        <div>
          <h2 className="text-sm font-medium">{t("slides.title")}</h2>
          <p className="text-muted-foreground text-xs" role="status">
            {t("slides.count", { shown, total: list.length })}
          </p>
        </div>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t("slides.close")}
          onClick={() => setOpen(false)}
          data-testid="slides-close"
        >
          <X />
        </Button>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
        <Button
          variant="outline"
          size="sm"
          data-testid="frame-add"
          disabled={!doc.order.length}
          onClick={() => {
            const rect = captureRect(panelWidth());
            if (!rect) return;
            const key = addFrame(t("slides.frame", { n: (plan?.frames?.length ?? 0) + 1 }), rect, list);
            setCurrent(key);
            requestAnimationFrame(() =>
              panel.current?.querySelector("ol li:last-child")?.scrollIntoView({ block: "nearest" }),
            );
          }}
        >
          <Scan />
          {t(selected ? "slides.selection" : "slides.capture")}
        </Button>
        <label className="flex items-center gap-1 text-xs text-muted-foreground">
          {t("slides.transition")}
          <select
            className="rounded border bg-background p-1 text-foreground"
            data-testid="slide-transition"
            value={plan?.transition ?? "glide"}
            onChange={(e) => setTransition(e.target.value as "cut" | "glide" | "slow")}
          >
            <option value="cut">{t("slides.cut")}</option>
            <option value="glide">{t("slides.glide")}</option>
            <option value="slow">{t("slides.slow")}</option>
          </select>
        </label>
      </div>
      <ol className="min-h-0 flex-1 overflow-y-auto p-1" data-testid="slides-list">
        {list.length === 0 && (
          <li className="text-muted-foreground p-4 text-center text-sm">{t("present.empty")}</li>
        )}
        {list.map((entry, i) => (
          <li
            key={entry.slide.key}
            draggable
            data-testid={`slide-row-${i}`}
            className={`group flex items-center gap-1 rounded-md border-t-2 px-1 py-1 text-sm ${
              over === i && dragging !== null && dragging !== i ? "border-primary" : "border-transparent"
            } ${active?.key === entry.slide.key ? "bg-accent" : ""} ${dragging === i ? "opacity-40" : ""}`}
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", entry.slide.key);
              setDragging(i);
            }}
            onDragOver={(e) => {
              if (dragging === null) return;
              e.preventDefault();
              if (over !== i) setOver(i);
            }}
            onDrop={(e) => {
              e.preventDefault();
              drop(i);
            }}
            onDragEnd={() => {
              setDragging(null);
              setOver(null);
            }}
            onKeyDown={(e) => {
              if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
              e.preventDefault();
              moveSlide(list, i, i + (e.key === "ArrowUp" ? -1 : 1));
            }}
          >
            <GripVertical className="text-muted-foreground size-4 shrink-0 cursor-grab" aria-hidden />
            <span className="text-muted-foreground w-5 shrink-0 text-end text-xs tabular-nums">{i + 1}</span>
            {preview && (
              <button
                type="button"
                tabIndex={-1}
                aria-label={entry.slide.title}
                onClick={() => jump(i)}
                className={`shrink-0 overflow-hidden rounded border ${entry.hidden ? "opacity-40" : ""}`}
              >
                <svg
                  data-testid={`slide-thumb-${i}`}
                  width="90"
                  height="54"
                  style={{ background: preview.picture.background }}
                  viewBox={[
                    entry.slide.rect.x,
                    entry.slide.rect.y,
                    entry.slide.rect.w,
                    entry.slide.rect.h,
                  ].join(" ")}
                >
                  <SlideImage {...preview} />
                </svg>
              </button>
            )}
            <div className="flex min-w-0 flex-1 flex-col">
              <button
                type="button"
                className={`min-w-0 truncate rounded px-1 py-0.5 text-start ${entry.hidden ? "text-muted-foreground line-through" : ""}`}
                onClick={() => jump(i)}
                title={entry.slide.title}
                data-testid={`slide-title-${i}`}
              >
                {entry.slide.title}
              </button>
              <div className="flex items-center justify-between gap-1">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("slides.moveUp")}
                  title={t("slides.moveUp")}
                  disabled={i === 0}
                  data-testid={`slide-up-${i}`}
                  onClick={() => moveSlide(list, i, i - 1)}
                >
                  <ChevronUp />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("slides.moveDown")}
                  title={t("slides.moveDown")}
                  disabled={i === list.length - 1}
                  data-testid={`slide-down-${i}`}
                  onClick={() => moveSlide(list, i, i + 1)}
                >
                  <ChevronDown />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={entry.hidden ? t("slides.show") : t("slides.hide")}
                  title={entry.hidden ? t("slides.show") : t("slides.hide")}
                  aria-pressed={entry.hidden}
                  data-testid={`slide-hide-${i}`}
                  onClick={() => setSlideHidden(list, i, !entry.hidden)}
                >
                  {entry.hidden ? <EyeOff /> : <Eye />}
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("slides.presentFrom")}
                  title={t("slides.presentFrom")}
                  disabled={entry.hidden}
                  data-testid={`slide-play-${i}`}
                  onClick={() => void startPresentation(false, entry.slide.key)}
                >
                  <Play />
                </Button>
              </div>
            </div>
          </li>
        ))}
      </ol>

      {active && <SlideEditor key={active.key} slide={active} panelWidth={panelWidth} />}
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t p-2">
        <Button
          size="sm"
          variant="outline"
          disabled={!doc.slidePlan}
          onClick={resetSlidePlan}
          data-testid="slides-reset"
        >
          {t("slides.reset")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          data-testid="slides-pdf"
          disabled={!shown}
          onClick={() => void exportPresentationPdf(api, useUiStore.getState().displayName)}
        >
          {t("slides.pdf")}
        </Button>
        <Button
          size="sm"
          disabled={shown === 0}
          onClick={() => void startPresentation()}
          data-testid="slides-present"
        >
          {t("present.start")}
        </Button>
      </footer>
    </aside>
  );
}
