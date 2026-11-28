import { Plus } from "lucide-react";
import { useT, type StringKey } from "@/features/i18n/i18n";
import type { Side } from "@/model/types";
import { quickAddAndEdit } from "@/store/actions/quickAdd";

const ZONE = 36; // reach of each arrow's hover zone beyond the shape edge
const ARROW = 20;

const POSITION: Record<Side, React.CSSProperties> = {
  top: {
    left: 0,
    right: 0,
    bottom: "100%",
    height: ZONE,
    justifyContent: "center",
    alignItems: "flex-start",
  },
  bottom: { left: 0, right: 0, top: "100%", height: ZONE, justifyContent: "center", alignItems: "flex-end" },
  left: { top: 0, bottom: 0, right: "100%", width: ZONE, justifyContent: "flex-start", alignItems: "center" },
  right: { top: 0, bottom: 0, left: "100%", width: ZONE, justifyContent: "flex-end", alignItems: "center" },
};

/**
 * Four "+" arrows around the selected, hovered shape: each adds a copy of the shape on that side, connected and ready
 * for typing (spec section 5). The zones touch the shape so the pointer can travel to an arrow without the shape
 * losing its hover.
 */
export function QuickAddArrows({ id }: { id: string }) {
  const t = useT();
  return (
    <>
      {(["top", "right", "bottom", "left"] as const).map((side) => (
        <div
          key={side}
          className="nodrag nopan"
          style={{ position: "absolute", display: "flex", ...POSITION[side] }}
        >
          <button
            type="button"
            aria-label={t(`quickAdd.${side}` as StringKey)}
            title={t(`quickAdd.${side}` as StringKey)}
            data-testid={`quick-add-${side}`}
            className="bg-background text-muted-foreground hover:bg-primary hover:text-primary-foreground flex items-center justify-center rounded-full border shadow-sm"
            style={{ width: ARROW, height: ARROW, margin: 4 }}
            onClick={(e) => {
              e.stopPropagation();
              quickAddAndEdit(id, side);
            }}
          >
            <Plus className="size-3" />
          </button>
        </div>
      ))}
    </>
  );
}
