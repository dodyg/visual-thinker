import { useT } from "@/features/i18n/i18n";
import { useEffect, useLayoutEffect, useRef } from "react";
import { runsToHtml } from "@/features/richtext/runs";
import { useRichEditing } from "@/features/richtext/useRichEditing";
import { STICKY_TEXT } from "@/features/color/palette";
import { fitText, STICKY_PADDING, stickyTextBox } from "@/features/sticky/fitText";
import { FONT_STACK, LINE_HEIGHT } from "@/geometry/text";
import type { StickyItem } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { setLabel } from "@/store/actions/items";
import { addNoteRightOf } from "@/store/actions/sticky";
import { useUiStore } from "@/store/uiStore";
import { getMeasurer } from "../measurer";

/**
 * contentEditable overlay for a note. The font follows the fitted size as the text grows, so what is typed looks like
 * what will be drawn. One editing session is one gesture; Ctrl+Enter commits and starts a new note on the right.
 */
export function StickyEditor({ item }: { item: StickyItem }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  const live = useBoardStore((s) => s.doc.items[item.id]);
  const note = live?.type === "sticky" ? live : item;
  const box = stickyTextBox(note.w, note.h);
  const sizePx = fitText(note.label, box, getMeasurer(), note.font).sizePx;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const seed = useUiStore.getState().editSeed;
    useBoardStore.getState().beginGesture();
    const initial = seed ?? "";
    if (seed !== null) el.textContent = initial;
    else el.innerHTML = runsToHtml(item.label);
    if (seed !== null) {
      setLabel(item.id, [{ t: initial }]);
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

  const rich = useRichEditing(ref, (label) => setLabel(item.id, label));

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation(); // typing must not reach the global shortcuts
    if (e.key === "Escape") {
      e.preventDefault();
      useUiStore.setState({ toolbarHidden: true }); // keep the toolbar away until the selection changes
      finish();
    } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      finish();
      addNoteRightOf(item.id);
    } else if (rich.formatKey(e)) {
      // handled (bold, italic, strike or link box)
    } else if (e.key === "Enter") {
      e.preventDefault();
      rich.lineBreak();
    } else if ((e.ctrlKey || e.metaKey) && ["z", "y"].includes(e.key.toLowerCase())) {
      e.preventDefault();
    }
  };

  return (
    <div
      className="nodrag nopan nowheel"
      style={{
        position: "absolute",
        left: STICKY_PADDING,
        top: STICKY_PADDING,
        width: box.w,
        height: box.h,
        pointerEvents: "auto",
      }}
    >
      <div
        ref={ref}
        contentEditable="true"
        suppressContentEditableWarning
        dir="auto"
        role="textbox"
        aria-multiline="true"
        aria-label={t("a11y.noteText")}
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
          maxHeight: "100%",
          overflow: "hidden",
          outline: "none",
          background: "transparent",
          textAlign: "start",
          fontFamily: FONT_STACK[note.font],
          fontSize: sizePx,
          lineHeight: LINE_HEIGHT,
          color: STICKY_TEXT,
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
