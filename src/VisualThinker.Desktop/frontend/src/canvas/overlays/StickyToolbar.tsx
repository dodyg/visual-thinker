import { NodeToolbar, Position } from "@xyflow/react";
import { useGestureSettled } from "./useGestureSettled";
import { useMemo } from "react";
import { Choice } from "@/components/Choice";
import { PanelSizeToggle } from "@/components/ToolbarRow";
import { STICKY_TABLE } from "@/features/color/palette";
import { useT } from "@/features/i18n/i18n";
import type { StickyColor, StickyItem } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { setStickyColor, setStickyFont, setStickySize, STICKY_SIZES } from "@/store/actions/sticky";
import { useUiStore } from "@/store/uiStore";

const COLORS = Object.keys(STICKY_TABLE) as StickyColor[];

/** Formatting bar above selected notes: colour, size preset (S / M / L) and font. Every change is undoable. */
export function StickyToolbar() {
  const t = useT();
  const selection = useUiStore((s) => s.selection);
  const editing = useUiStore((s) => s.editing);
  const expanded = useUiStore((s) => s.formatExpanded);
  const connecting = useUiStore((s) => s.tool === "connector"); // picking connector ends: no format panel
  const settled = useGestureSettled();
  const items = useBoardStore((s) => s.doc.items);
  const notes = useMemo(
    () => [...selection].map((id) => items[id]).filter((i): i is StickyItem => i?.type === "sticky"),
    [selection, items],
  );
  const first = notes[0];
  if (!first || !settled || editing || connecting) return null;
  const ids = notes.map((n) => n.id);
  const size = (Object.keys(STICKY_SIZES) as (keyof typeof STICKY_SIZES)[]).find(
    (k) => STICKY_SIZES[k] === first.w && first.w === first.h,
  );

  return (
    <NodeToolbar nodeId={ids} isVisible position={Position.Top} offset={12}>
      <div
        className="bg-background flex w-max max-w-[30rem] flex-wrap items-center gap-x-2 gap-y-1 rounded-md border p-1.5 shadow-md"
        data-testid="sticky-toolbar"
        role="toolbar"
        aria-label={t("note.toolbar")}
      >
        <div className="flex gap-1" role="group" aria-label={t("note.color")}>
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className="size-5 rounded-sm border"
              style={{
                background: STICKY_TABLE[c],
                outline: first.color === c ? "2px solid currentColor" : undefined,
              }}
              aria-label={c}
              title={c}
              data-testid={`note-color-${c}`}
              onClick={() => setStickyColor(ids, c)}
            />
          ))}
        </div>
        {expanded && (
          <>
            <Choice
              value={(size ?? "") as "S" | "M" | "L"}
              label={t("note.size")}
              testId="note-size"
              onChange={(v) => setStickySize(ids, STICKY_SIZES[v])}
              options={(["S", "M", "L"] as const).map((k) => ({
                value: k,
                content: k,
                label: `${k} (${STICKY_SIZES[k]} px)`,
              }))}
            />
            <Choice
              value={first.font}
              label={t("note.font")}
              testId="note-font"
              onChange={(v) => setStickyFont(ids, v)}
              options={[
                { value: "inter", content: "Aa", label: "Inter" },
                { value: "hand", content: "✎", label: "Caveat" },
              ]}
            />
          </>
        )}
        <PanelSizeToggle />
      </div>
    </NodeToolbar>
  );
}
