import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/features/i18n/i18n";
import { useUiStore } from "@/store/uiStore";
import { gotoSlide, stopPresentation } from "./presentation";

/** The strip at the bottom of a presentation: slide title and number, previous and next, and exit. */
export function PresentationBar() {
  const t = useT();
  const presentation = useUiStore((s) => s.presentation);
  if (!presentation) return null;
  const { slides, index } = presentation;
  const slide = slides[index]!;
  return (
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
        disabled={index === 0}
        data-testid="present-previous"
        onClick={() => gotoSlide(index - 1)}
      >
        <ChevronLeft />
      </Button>
      <span className="max-w-[18rem] truncate px-1 text-sm" role="status" data-testid="present-status">
        <span className="font-medium">{slide.title}</span>
        <span className="text-muted-foreground ms-2 tabular-nums">
          {index + 1} / {slides.length}
        </span>
      </span>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={t("present.next")}
        title={t("present.next")}
        disabled={index === slides.length - 1}
        data-testid="present-next"
        onClick={() => gotoSlide(index + 1)}
      >
        <ChevronRight />
      </Button>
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
  );
}
