import { useEffect, useLayoutEffect, useRef } from "react";
import { TEXT_PADDING_X } from "@/geometry/autogrow";
import { shapePath } from "@/geometry/shapes";
import { FONT_STACK, SIZE_PX, LINE_HEIGHT } from "@/geometry/text";
import { resolveTextColor } from "@/features/color/resolve";
import type { ShapeItem } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { setLabel } from "@/store/actions/items";
import { updateTextStyle } from "@/store/actions/styles";
import { quickAddAndEdit } from "@/store/actions/quickAdd";
import { useUiStore } from "@/store/uiStore";

const ARROW_SIDE = { ArrowUp: "top", ArrowRight: "right", ArrowDown: "bottom", ArrowLeft: "left" } as const;

/** Reads the editor's text. Chromium adds a trailing newline to plaintext-only fields; jsdom has no innerText. */
export function readEditorText(el: HTMLElement): string {
  const raw = (el as HTMLElement & { innerText?: string }).innerText ?? el.textContent ?? "";
  return raw.replace(/\n$/, "");
}

function labelToText(item: ShapeItem): string {
  return item.label.map((r) => r.t).join("");
}

export interface TextEditorProps {
  item: ShapeItem;
}

/**
 * contentEditable overlay used only while editing (principle P-3: the SVG text is hidden meanwhile). It sits on the
 * shape's text box with the same font, size and alignment. Typing is one gesture: begun when the editor opens and
 * ended on blur or Escape, so a whole editing session is a single undo step. Escape keeps the text.
 * P1 supports plain text with whole-label bold and italic; rich runs arrive with P4-05.
 */
export function TextEditor({ item }: TextEditorProps) {
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(false);

  const box = shapePath(item.kind, item.w, item.h, item.style.cornerRadius).textBox;
  const text = item.style.text;
  const theme = useUiStore((s) => s.theme);
  const sizePx = SIZE_PX[text.size];

  // Open: begin the gesture, load the text (or the seed character) and put the caret at the end.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const seed = useUiStore.getState().editSeed;
    useBoardStore.getState().beginGesture();
    const initial = seed ?? labelToText(item);
    el.textContent = initial;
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
    // Opening on mount only; later item changes come from our own input events.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = () => {
    if (done.current) return;
    done.current = true;
    useBoardStore.getState().endGesture("Edit text");
    useUiStore.getState().setEditing(null);
  };

  // If the editor unmounts for another reason (item deleted), still close the gesture.
  useEffect(() => () => finish(), []);

  const onInput = () => {
    const el = ref.current;
    if (!el) return;
    const value = readEditorText(el);
    setLabel(item.id, value === "" ? [] : [{ t: value }]);
  };

  // Read from the store: the prop may be one render behind the keystroke.
  const currentText = () => {
    const cur = useBoardStore.getState().doc.items[item.id];
    return cur?.type === "shape" ? cur.style.text : undefined;
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation(); // global shortcuts and canvas keys must not see typing
    const mod = e.ctrlKey || e.metaKey;
    const arrow = ARROW_SIDE[e.key as keyof typeof ARROW_SIDE];
    if (arrow && mod && !e.shiftKey && !e.altKey) {
      // Quick-add from inside the editor: commit this text first, then add and edit the new shape.
      e.preventDefault();
      finish();
      quickAddAndEdit(item.id, arrow);
    } else if (e.key === "Escape") {
      e.preventDefault();
      finish();
    } else if (mod && e.key.toLowerCase() === "b") {
      e.preventDefault();
      updateTextStyle([item.id], { bold: currentText()?.bold ? undefined : true });
    } else if (mod && e.key.toLowerCase() === "i") {
      e.preventDefault();
      updateTextStyle([item.id], { italic: currentText()?.italic ? undefined : true });
    } else if (mod && ["z", "y"].includes(e.key.toLowerCase())) {
      e.preventDefault(); // one undo step per editing session; native text undo would desync the model
    }
  };

  return (
    <div
      className="nodrag nopan nowheel"
      style={{
        position: "absolute",
        left: box.x,
        top: box.y,
        width: box.w,
        height: box.h,
        display: "flex",
        alignItems: "center",
        pointerEvents: "auto",
      }}
    >
      <div
        ref={ref}
        // plaintext-only keeps pasted formatting out and gives plain "\n" line breaks
        contentEditable="plaintext-only"
        suppressContentEditableWarning
        dir="auto"
        role="textbox"
        aria-multiline="true"
        aria-label="Shape text"
        data-testid="text-editor"
        spellCheck={false}
        onInput={onInput}
        onKeyDown={onKeyDown}
        onBlur={finish}
        style={{
          width: "100%",
          padding: `0 ${TEXT_PADDING_X / 2}px`,
          outline: "none",
          background: "transparent",
          textAlign: text.align === "left" ? "start" : text.align === "right" ? "end" : "center",
          fontFamily: FONT_STACK[text.font],
          fontSize: sizePx,
          fontWeight: text.bold ? 700 : 400,
          fontStyle: text.italic ? "italic" : "normal",
          lineHeight: LINE_HEIGHT,
          color: resolveTextColor(item.style.fill, text.color, theme),
          whiteSpace: "pre-wrap",
          overflowWrap: "anywhere",
          cursor: "text",
          caretColor: "currentColor",
          // Keep the editor from growing taller than its box when text overflows; the shape grows instead.
          maxHeight: "100%",
          overflow: "hidden",
        }}
      />
    </div>
  );
}
