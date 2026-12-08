import { Maximize2, Minimize2 } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/features/i18n/i18n";
import { useUiStore } from "@/store/uiStore";

/** The small caption at the start of a row in a floating formatting panel. */
export function RowLabel({ children }: { children: ReactNode }) {
  return <span className="text-muted-foreground text-xs font-medium">{children}</span>;
}

/** A formatting panel: a caption column and a controls column, one labelled row per kind of setting. */
export const TOOLBAR_PANEL =
  "bg-background grid w-max grid-cols-[5.5rem_auto] items-center gap-x-3 gap-y-1.5 rounded-md border p-2 shadow-md";

/** Switches every format panel between its compact form and the full labelled one. */
export function PanelSizeToggle({ className }: { className?: string }) {
  const t = useT();
  const expanded = useUiStore((s) => s.formatExpanded);
  const label = expanded ? t("fmt.collapsePanel") : t("fmt.expandPanel");
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      className={className}
      aria-label={label}
      aria-expanded={expanded}
      title={label}
      data-testid="format-expand"
      onClick={() => {
        useUiStore.getState().setFormatExpanded(!expanded);
        // The compact and full panels are different elements, so the clicked button unmounts and focus would fall to
        // the page; hand it to the new toggle so Escape still counts as "inside the panel".
        requestAnimationFrame(() =>
          document.querySelector<HTMLElement>('[data-testid="format-expand"]')?.focus(),
        );
      }}
    >
      {expanded ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
    </Button>
  );
}

/** A compact format panel: one row of the most common controls, no captions. */
export const TOOLBAR_COMPACT =
  "bg-background flex w-max items-center gap-2 rounded-md border p-1.5 shadow-md";
