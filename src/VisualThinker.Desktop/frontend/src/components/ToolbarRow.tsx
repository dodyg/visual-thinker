import type { ReactNode } from "react";

/** The small caption at the start of a row in a floating formatting panel. */
export function RowLabel({ children }: { children: ReactNode }) {
  return <span className="text-muted-foreground text-xs font-medium">{children}</span>;
}

/** A formatting panel: a caption column and a controls column, one labelled row per kind of setting. */
export const TOOLBAR_PANEL =
  "bg-background grid w-max grid-cols-[5.5rem_auto] items-center gap-x-3 gap-y-1.5 rounded-md border p-2 shadow-md";
