import { ChevronDown, ChevronUp, Eye, EyeOff, GripVertical, Play, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/features/i18n/i18n";
import { getCanvasCommands } from "@/features/shortcuts/keymap";
import { moveSlide, resetSlidePlan, setSlideHidden } from "@/store/actions/slidePlan";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { plannedSlides, startPresentation } from "./presentation";

/**
 * The list of slides the board gives, to put in the order wanted: drag a row, or use its arrows (or Alt+Up and
 * Alt+Down on a row), hide the ones to skip, click one to see it on the canvas. The order is kept in the board.
 */
export function SlidesPanel() {
  const t = useT();
  const open = useUiStore((s) => s.slidesPanelOpen);
  const presenting = useUiStore((s) => s.presentation !== null);
  const setOpen = useUiStore((s) => s.setSlidesPanelOpen);
  // Slides follow the board, so the list is worked out again whenever the board changes.
  const doc = useBoardStore((s) => s.doc);
  const list = useMemo(() => (open ? plannedSlides() : []), [open, doc]); // eslint-disable-line react-hooks/exhaustive-deps
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [current, setCurrent] = useState<string | null>(null);

  if (!open || presenting) return null;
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
      className="bg-background absolute top-0 right-0 bottom-0 z-20 flex w-72 flex-col border-s shadow-md"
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
        <Button size="icon-sm" variant="ghost" aria-label={t("slides.close")} onClick={() => setOpen(false)} data-testid="slides-close">
          <X />
        </Button>
      </header>

      <ol className="min-h-0 flex-1 overflow-y-auto p-1" data-testid="slides-list">
        {list.length === 0 && <li className="text-muted-foreground p-4 text-center text-sm">{t("present.empty")}</li>}
        {list.map((entry, i) => (
          <li
            key={entry.slide.key}
            draggable
            data-testid={`slide-row-${i}`}
            className={`group flex items-center gap-1 rounded-md border-t-2 px-1 py-1 text-sm ${
              over === i && dragging !== null && dragging !== i ? "border-primary" : "border-transparent"
            } ${current === entry.slide.key ? "bg-accent" : ""} ${dragging === i ? "opacity-40" : ""}`}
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
            <button
              type="button"
              className={`min-w-0 flex-1 truncate rounded px-1 py-0.5 text-start ${entry.hidden ? "text-muted-foreground line-through" : ""}`}
              onClick={() => jump(i)}
              title={entry.slide.title}
              data-testid={`slide-title-${i}`}
            >
              {entry.slide.title}
            </button>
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
          </li>
        ))}
      </ol>

      <footer className="flex items-center justify-between gap-2 border-t p-2">
        <Button
          size="sm"
          variant="outline"
          disabled={!doc.slidePlan}
          onClick={resetSlidePlan}
          data-testid="slides-reset"
        >
          {t("slides.reset")}
        </Button>
        <Button size="sm" disabled={shown === 0} onClick={() => void startPresentation()} data-testid="slides-present">
          {t("present.start")}
        </Button>
      </footer>
    </aside>
  );
}
