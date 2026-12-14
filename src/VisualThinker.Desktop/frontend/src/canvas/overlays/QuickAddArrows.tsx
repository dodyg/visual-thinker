import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";
import { useT, type StringKey } from "@/features/i18n/i18n";
import type { Side } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { quickAddAndEdit } from "@/store/actions/quickAdd";

const ZONE = 36; // reach of each arrow's hover zone beyond the shape edge
const ARROW = 22;
const arrows = { top: ArrowUp, right: ArrowRight, bottom: ArrowDown, left: ArrowLeft };

const vertical = { left: "50%", transform: "translateX(-50%)" };
const horizontal = { top: "50%", transform: "translateY(-50%)" };
const POSITION: Record<Side, React.CSSProperties> = {
  top: { ...vertical, bottom: "100%", alignItems: "flex-start" },
  bottom: { ...vertical, top: "100%", alignItems: "flex-end" },
  left: { ...horizontal, right: "100%", justifyContent: "flex-start" },
  right: { ...horizontal, left: "100%", justifyContent: "flex-end" },
};

/**
 * Four directional arrows around the hovered shape: each adds a copy of the shape on that side, connected and ready
 * for typing (spec section 5). The zones touch the shape so the pointer can travel to an arrow without the shape
 * losing its hover.
 */
export function QuickAddArrows({ id }: { id: string }) {
  const t = useT();
  const enabled = useUiStore((s) => s.tool === "select" && !s.editing && !s.linkFrom && !s.presentation);
  const selection = useUiStore((s) => s.selection);
  const current = selection.values().next().value;
  const blocked = useBoardStore((s) => !!s.gestureBase || (!!current && s.doc.items[current]?.type === "connector"));
  if (!enabled || blocked || selection.size > 1) return null;
  return (
    <>
      {(["top", "right", "bottom", "left"] as const).map((side) => {
        const Arrow = arrows[side];
        return (
          <div
            key={side}
            className="nodrag nopan items-center justify-center"
            style={{ position: "absolute", display: "flex", width: ZONE, height: ZONE, ...POSITION[side] }}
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
              <Arrow className="size-3.5" />
            </button>
          </div>
        );
      })}
    </>
  );
}
