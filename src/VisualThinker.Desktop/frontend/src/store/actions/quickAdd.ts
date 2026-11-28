import { OPPOSITE_SIDE } from "@/geometry/connectorLayout";
import { planQuickAdd } from "@/features/flowchart/quickAdd";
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
  const at = planQuickAdd(doc, fromId, side);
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
