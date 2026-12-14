import { useState } from "react";
import { useBoardStore } from "@/store/boardStore";
import { PresentationStage } from "./PresentationStage";
import { ChevronLeft, ChevronRight, NotebookPen, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/features/i18n/i18n";
import { useUiStore } from "@/store/uiStore";
import { previousSlide, nextSlide, stopPresentation } from "./presentation";

/** The strip at the bottom of a presentation: slide title and number, previous and next, and exit. */
export function PresentationBar() {
  const t = useT();
  const presentation = useUiStore((s) => s.presentation);
  const [notesOpen, setNotesOpen] = useState(false);
  const details = useBoardStore((s) => s.doc.slidePlan?.details);
  if (!presentation) return null;
  const { slides, index } = presentation;
  const slide = slides[index]!;
  const { step = 0, picture, duration = 450 } = presentation;
  const notes = details?.find((d) => d.key === slide.key)?.notes;
  return (
    <>
      {picture && <PresentationStage picture={picture} slide={slide} step={step} duration={duration} />}
      {notesOpen && notes && (
        <aside
          dir="auto"
          data-testid="present-notes"
          className="absolute bottom-20 left-1/2 z-20 max-h-[35vh] w-[min(34rem,90vw)] -translate-x-1/2 overflow-auto rounded-xl border bg-background/95 p-4 text-sm whitespace-pre-wrap shadow-lg"
        >
          <h3 className="mb-2 font-semibold">{t("slides.notes")}</h3>
          {notes}
        </aside>
      )}
      <div
        className="bg-background/90 text-foreground absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border px-2 py-1 shadow-md backdrop-blur"
        role="toolbar"
        aria-label={t("present.bar")}
        data-testid="presentation-bar"
      >
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t("present.previous")}
          title={t("present.previous")}
          disabled={index === 0 && step === 0}
          data-testid="present-previous"
          onClick={previousSlide}
        >
          <ChevronLeft />
        </Button>
        <span
          className="max-w-[min(18rem,40vw)] truncate px-1 text-sm"
          role="status"
          data-testid="present-status"
        >
          <span className="font-medium">{slide.title}</span>
          <span className="text-muted-foreground ms-2 tabular-nums">
            {index + 1} / {slides.length}
            {slide.steps && (
              <span data-testid="reveal-count">
                {" "}
                · {step + 1}/{slide.steps.length}
              </span>
            )}
          </span>
        </span>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t("present.next")}
          title={t("present.next")}
          disabled={index === slides.length - 1 && step + 1 >= (slide.steps?.length ?? 1)}
          data-testid="present-next"
          onClick={nextSlide}
        >
          <ChevronRight />
        </Button>
        {(notes || notesOpen) && (
          <Button
            size="icon-sm"
            variant="ghost"
            data-testid="toggle-notes"
            title={t("slides.notesVisible")}
            aria-label={t("slides.notesVisible")}
            aria-pressed={notesOpen}
            onClick={() => setNotesOpen(!notesOpen)}
          >
            <NotebookPen />
          </Button>
        )}
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t("present.exit")}
          title={`${t("present.exit")} (Esc)`}
          data-testid="present-exit"
          onClick={stopPresentation}
        >
          <X />
        </Button>
      </div>
    </>
  );
}
