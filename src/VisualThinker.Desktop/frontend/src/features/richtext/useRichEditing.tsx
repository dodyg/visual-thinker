// Shared rich-text editing for the contentEditable overlays (shapes, sticky notes, topics): format shortcuts, the
// link box, sanitized paste, and reading the DOM back into runs.
import { useState, type ClipboardEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { useT } from "@/features/i18n/i18n";
import type { Label } from "@/model/types";
import { domToRuns, normalizeUrl, runsToHtml, sanitizeHtml } from "./runs";

export interface RichEditing {
  /** Reads the editor's DOM into runs and reports them. Wire to onInput. */
  onInput(): void;
  /** Sanitizes pasted HTML to b, i, s and http(s) links. Wire to onPaste. */
  onPaste(e: ClipboardEvent<HTMLDivElement>): void;
  /** Handles Ctrl+B, Ctrl+I, Ctrl+Shift+X and Ctrl+K; true when the key was one of them. */
  formatKey(e: KeyboardEvent<HTMLDivElement>): boolean;
  /** Inserts a line break at the caret (the editors are pre-wrap and never create blocks). */
  lineBreak(): void;
  /** True while the link box has focus: the editor must not treat that blur as the end of editing. */
  linkOpen: boolean;
  /** The link URL box (absolutely positioned above its parent's start); render it inside the editor's container. */
  linkBox: ReactNode;
}

export function useRichEditing(ref: RefObject<HTMLDivElement | null>, onChange: (label: Label) => void): RichEditing {
  const t = useT();
  const [link, setLink] = useState<{ range: Range | null; value: string; bad: boolean } | null>(null);

  const onInput = () => {
    const el = ref.current;
    if (el) onChange(domToRuns(el));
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

  const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const html = e.clipboardData.getData("text/html");
    if (html) document.execCommand("insertHTML", false, sanitizeHtml(html));
    else document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
    onInput();
  };

  const formatKey = (e: KeyboardEvent<HTMLDivElement>): boolean => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod || e.altKey) return false;
    const key = e.key.toLowerCase();
    if (!e.shiftKey && key === "b") exec("bold");
    else if (!e.shiftKey && key === "i") exec("italic");
    else if (e.shiftKey && key === "x") exec("strikeThrough");
    else if (!e.shiftKey && key === "k") openLinkBox();
    else return false;
    e.preventDefault();
    return true;
  };

  const lineBreak = () => {
    if (!document.execCommand("insertLineBreak")) document.execCommand("insertText", false, "\n");
    onInput();
  };

  const linkBox = link ? (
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
  ) : null;

  return { onInput, onPaste, formatKey, lineBreak, linkOpen: link !== null, linkBox };
}
