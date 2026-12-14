import { OPPOSITE_SIDE } from "@/geometry/connectorLayout";
import { OVERLAP_MARGIN, planQuickAdd } from "@/features/flowchart/quickAdd";
import { translate } from "@/features/i18n/i18n";
import { newId } from "@/model/ids";
import type { Id, ShapeItem, Side } from "@/model/types";
import { useBoardStore } from "../boardStore";
import { useUiStore } from "../uiStore";
import { addConnector, setConnectorLabel } from "./connectors";

/** Where along the connector a Yes / No label sits: near the decision. */
const DECISION_LABEL_T = 0.3;

/**
 * Adds a copy of a shape beside it on `side` (same kind, style and size, empty text), joined by an elbow connector with
 * an arrow, and returns the new shape's id (null when it cannot be added). Connectors leaving a diamond get "Yes" for
 * the first and "No" for the second. The shape, connector and label are one undo step.
 */
export function quickAddFrom(fromId: Id, side: Side): Id | null {
  const board = useBoardStore.getState();
  const { doc } = board;
  const src = doc.items[fromId];
  if (src?.type !== "shape") return null;
  // Continue the spacing of an aligned connected pair, including after a manual move.
  const gaps: number[] = [];
  for (const edge of Object.values(doc.items)) {
    if (edge.type !== "connector") continue;
    const other =
      edge.source.itemId === fromId
        ? doc.items[edge.target.itemId]
        : edge.target.itemId === fromId
          ? doc.items[edge.source.itemId]
          : undefined;
    if (other?.type !== "shape") continue;
    const horizontal = side === "left" || side === "right";
    const offset = horizontal
      ? src.y + src.h / 2 - other.y - other.h / 2
      : src.x + src.w / 2 - other.x - other.w / 2;
    if (Math.abs(offset) > 1) continue;
    const gap =
      side === "right"
        ? src.x - other.x - other.w
        : side === "left"
          ? other.x - src.x - src.w
          : side === "bottom"
            ? src.y - other.y - other.h
            : other.y - src.y - src.h;
    if (gap >= OVERLAP_MARGIN) gaps.push(gap);
  }
  const at = planQuickAdd(doc, fromId, side, gaps.length ? Math.min(...gaps) : undefined);
  if (!at) return null;

  const leaving = doc.order.filter((id) => {
    const c = doc.items[id];
    return c?.type === "connector" && c.source.itemId === fromId;
  }).length;

  const id = newId();
  const copy: ShapeItem = {
    id,
    type: "shape",
    kind: src.kind,
    ...(src.symbol && { symbol: src.symbol }),
    x: at.x,
    y: at.y,
    w: src.w,
    h: src.h,
    style: { ...src.style, text: { ...src.style.text } },
    label: [],
    autoGrow: src.autoGrow,
  };

  board.beginGesture();
  try {
    board.apply("Quick add", (d) => {
      d.items[id] = copy;
      d.order.push(id);
    });
    const conn = addConnector(
      { itemId: fromId, side },
      { itemId: id, side: OPPOSITE_SIDE[side] },
      { routing: "elbow", end: "arrow" },
    );
    if (conn && src.kind === "diamond" && leaving < 2) {
      const language = useUiStore.getState().language;
      setConnectorLabel(
        conn,
        [{ t: translate(language, leaving === 0 ? "flow.yes" : "flow.no") }],
        DECISION_LABEL_T,
      );
    }
  } finally {
    board.endGesture("Quick add");
  }
  return id;
}

/** Quick-adds, then selects the new shape and opens it for typing. */
export function quickAddAndEdit(fromId: Id, side: Side): Id | null {
  const made = quickAddFrom(fromId, side);
  if (made) {
    const ui = useUiStore.getState();
    ui.setSelection([made]);
    ui.startEditing(made);
  }
  return made;
}
