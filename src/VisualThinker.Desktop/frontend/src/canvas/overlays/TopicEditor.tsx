import { useT } from "@/features/i18n/i18n";
import { focusCanvas } from "@/features/shortcuts/focusRegions";
import { useEffect, useLayoutEffect, useRef } from "react";
import { runsToHtml } from "@/features/richtext/runs";
import { useRichEditing } from "@/features/richtext/useRichEditing";
import { NEUTRALS } from "@/features/color/palette";
import { resolveTextColor } from "@/features/color/resolve";
import { OPEN_SHAPES, shapeInsetBottom } from "@/features/mindmap/shapes";
import { topicIconSpace, topicMetrics, topicShape, topicText } from "@/features/mindmap/layout";
import { branchHue } from "@/features/mindmap/model";
import { FONT_STACK, LINE_HEIGHT } from "@/geometry/text";
import type { ColorRef, Id, MindMapItem } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { removeTopic, setTopicLabel } from "@/store/actions/mindmap";
import { useUiStore } from "@/store/uiStore";

/**
 * contentEditable overlay for a topic text, like TextEditor for shapes: one editing session is one gesture (one undo
 * step); Escape or blur keeps the text.
 */
export function TopicEditor({ map, topicId, w, h }: { map: MindMapItem; topicId: Id; w: number; h: number }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  const fresh = useRef(false); // opened on an empty topic: just added, nothing typed yet
  const theme = useUiStore((s) => s.theme);
  useUiStore((s) => s.themeRevision); // redraw when a theme changes the canvas neutrals
  const k = topicMetrics(map, topicId);
  const shape = topicShape(map, topicId);
  const text = topicText(map, topicId);
  const color =
    map.topics[topicId]?.parentId === null &&
    shape !== "underline" &&
    shape !== "plain" &&
    !OPEN_SHAPES.includes(shape)
      ? NEUTRALS[theme].canvas
      : resolveTextColor(`${branchHue(map, topicId)}.soft` as ColorRef, undefined, theme);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const seed = useUiStore.getState().editSeed;
    useBoardStore.getState().beginGesture();
    const cur = useBoardStore.getState().doc.items[map.id];
    const label = cur?.type === "mindmap" ? (cur.topics[topicId]?.label ?? []) : [];
    fresh.current = seed === null && label.every((r) => r.t.trim() === "");
    const initial = seed ?? "";
    if (seed !== null) el.textContent = initial;
    else el.innerHTML = runsToHtml(label);
    if (seed !== null) {
      setTopicLabel(map.id, topicId, [{ t: initial }]);
      useUiStore.setState({ editSeed: null });
    }
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    // Opens on mount only; later changes come from our own input events.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = () => {
    if (done.current) return;
    done.current = true;
    useBoardStore.getState().endGesture("Edit text");
    useUiStore.getState().setEditing(null);
  };
  useEffect(() => () => finish(), []);

  /** Escape on a topic that was just added and is still empty removes it, undo step and all. */
  const discardIfEmpty = () => {
    const cur = useBoardStore.getState().doc.items[map.id];
    const topic = cur?.type === "mindmap" ? cur.topics[topicId] : undefined;
    if (!fresh.current || !topic || topic.parentId === null || !topic.label.every((r) => r.t.trim() === ""))
      return false;
    done.current = true;
    removeTopic(map.id, topicId);
    const base = useBoardStore.getState().gestureBase?.items[map.id];
    if (base?.type === "mindmap" && !(topicId in base.topics))
      useBoardStore.getState().cancelGesture(); // added in this gesture
    else useBoardStore.getState().endGesture("Delete");
    useUiStore.getState().setEditing(null);
    return true;
  };

  const rich = useRichEditing(ref, (label) => setTopicLabel(map.id, topicId, label));

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation(); // typing must not reach the global shortcuts
    if (e.key === "Enter" && e.altKey) {
      // Alt+Enter is a new line inside the topic (the box grows taller).
      e.preventDefault();
      rich.lineBreak();
    } else if (e.key === "Escape" || e.key === "Enter" || e.key === "Tab") {
      // Escape, Enter and Tab all commit and leave edit mode; the topic stays selected (press Enter / Tab again
      // to add a sibling / child).
      e.preventDefault();
      if (e.key === "Escape") focusCanvas();
      if (e.key === "Escape" && discardIfEmpty()) return;
      finish();
    } else if (rich.formatKey(e)) {
      // handled (bold, italic, strike or link box)
    } else if ((e.ctrlKey || e.metaKey) && ["z", "y"].includes(e.key.toLowerCase())) {
      e.preventDefault();
    }
  };

  return (
    <div
      className="nodrag nopan nowheel"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: w,
        height: h,
        boxSizing: "border-box",
        paddingBottom: shapeInsetBottom(shape),
        display: "flex",
        alignItems: "center",
        pointerEvents: "auto",
      }}
    >
      <div
        ref={ref}
        contentEditable="true"
        suppressContentEditableWarning
        dir="auto"
        role="textbox"
        aria-label={t("a11y.topicText")}
        data-testid="text-editor"
        spellCheck={false}
        onInput={rich.onInput}
        onPaste={rich.onPaste}
        onKeyDown={onKeyDown}
        onBlur={() => {
          if (!rich.linkOpen) finish();
        }}
        style={{
          width: "100%",
          padding: `0 ${k.padX}px 0 ${k.padX + topicIconSpace(map, topicId)}px`,
          outline: "none",
          background: "transparent",
          textAlign: "center",
          fontFamily: FONT_STACK[text.style.font],
          fontSize: text.sizePx,
          fontStyle: text.style.italic ? "italic" : "normal",
          textDecoration: map.topics[topicId]?.text?.strike ? "line-through" : undefined,
          fontWeight: text.options.bold ? 700 : 400,
          lineHeight: LINE_HEIGHT,
          color,
          whiteSpace: "pre-wrap",
          overflowWrap: "anywhere",
          cursor: "text",
          caretColor: "currentColor",
        }}
      />
      {rich.linkBox}
    </div>
  );
}
