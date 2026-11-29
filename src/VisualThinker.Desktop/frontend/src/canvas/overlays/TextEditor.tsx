import { useT } from "@/features/i18n/i18n";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { TEXT_PADDING_X } from "@/geometry/autogrow";
import { shapePath } from "@/geometry/shapes";
import { FONT_STACK, SIZE_PX, LINE_HEIGHT } from "@/geometry/text";
import { resolveTextColor } from "@/features/color/resolve";
import { domToRuns, normalizeUrl, runsToHtml, sanitizeHtml } from "@/features/richtext/runs";
import type { ShapeItem } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { setLabel } from "@/store/actions/items";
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
 * Rich runs (P4-05): Ctrl+B, Ctrl+I, Ctrl+Shift+X and Ctrl+K format the selection; the DOM is read back into runs on
 * every input, and pasted HTML is reduced to b, i, s and http(s) links.
 */
export function TextEditor({ item }: TextEditorProps) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  const [link, setLink] = useState<{ range: Range | null; value: string; bad: boolean } | null>(null);

  const box = shapePath(item.kind, item.w, item.h, item.style.cornerRadius).textBox;
  const text = item.style.text;
  const theme = useUiStore((s) => s.theme);
  useUiStore((s) => s.themeRevision); // redraw when a theme changes the canvas neutrals
  const sizePx = SIZE_PX[text.size];

  // Open: begin the gesture, load the text (or the seed character) and put the caret at the end.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const seed = useUiStore.getState().editSeed;
    useBoardStore.getState().beginGesture();
    const initial = seed ?? labelToText(item);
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
    setLabel(item.id, domToRuns(el));
  };

  const exec = (command: string, arg?: string) => {
    ref.current?.focus();
    document.execCommand(command, false, arg);
    onInput();
  };

  const openLinkBox = () => {
    const sel = window.getSelection();
    const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).cloneRange() : null;
    const anchor = (range?.startContainer.parentElement ?? null)?.closest("a");
    setLink({ range, value: anchor?.getAttribute("href") ?? "", bad: false });
  };

  const applyLink = () => {
    if (!link) return;
    ref.current?.focus();
    const sel = window.getSelection();
    if (link.range) {
      sel?.removeAllRanges();
      sel?.addRange(link.range);
    }
    if (link.value.trim() === "") {
      document.execCommand("unlink");
    } else {
      const url = normalizeUrl(link.value);
      if (!url) {
        setLink({ ...link, bad: true });
        return;
      }
      if (link.range?.collapsed) document.execCommand("insertHTML", false, runsToHtml([{ t: url, href: url }]));
      else document.execCommand("createLink", false, url);
    }
    setLink(null);
    onInput();
  };

  const onPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const html = e.clipboardData.getData("text/html");
    if (html) document.execCommand("insertHTML", false, sanitizeHtml(html));
    else document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
    onInput();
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
      exec("bold");
    } else if (mod && e.key.toLowerCase() === "i") {
      e.preventDefault();
      exec("italic");
    } else if (mod && e.shiftKey && e.key.toLowerCase() === "x") {
      e.preventDefault();
      exec("strikeThrough");
    } else if (mod && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openLinkBox();
    } else if (e.key === "Enter" && !mod) {
      e.preventDefault();
      exec("insertLineBreak");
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
        // Rich runs: the DOM is read back through domToRuns, and paste is sanitized (onPaste).
        contentEditable="true"
        suppressContentEditableWarning
        dir="auto"
        role="textbox"
        aria-multiline="true"
        aria-label={t("a11y.shapeText")}
        data-testid="text-editor"
        spellCheck={false}
        onInput={onInput}
        onPaste={onPaste}
        onKeyDown={onKeyDown}
        onBlur={() => {
          if (!link) finish(); // focus moved to the link box: keep editing
        }}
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
      {link && (
        <input
          autoFocus
          data-testid="link-input"
          aria-label={t("rich.linkUrl")}
          aria-invalid={link.bad}
          placeholder="https://"
          value={link.value}
          className="bg-background text-foreground absolute -top-9 start-0 w-56 rounded-md border px-2 py-1 text-sm"
          onChange={(e) => setLink({ ...link, value: e.target.value, bad: false })}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") {
              e.preventDefault();
              applyLink();
            } else if (e.key === "Escape") {
              e.preventDefault();
              setLink(null);
              ref.current?.focus();
            }
          }}
        />
      )}
    </div>
  );
}
