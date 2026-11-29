// Pastes that did not come from this app (P3-07): an image file becomes an image item, plain text becomes sticky notes.
import { importImageBlob, isImageFile } from "@/features/images/importImage";
import { addStickyNotes } from "@/store/actions/sticky";
import { useBoardStore } from "@/store/boardStore";

type Point = { x: number; y: number };

/** The non-empty lines of pasted text, each trimmed. Blank lines are dropped. */
export function textLines(text: string): string[] {
  return text
    .split(/\r\n|\r|\n/)
    .map((l) => l.trim())
    .filter((l) => l !== "");
}

/**
 * Handles a paste that is not ours. `at` is where the pointer is over the canvas (flow coordinates); `center` is the
 * middle of the visible canvas, used when there is no pointer position (menu or keyboard paste with the pointer
 * elsewhere). Returns true when something was taken: images win over text (copying an image from a browser puts both
 * its URL and the file on the clipboard).
 */
export function pasteExternal(
  clipboard: { text: string; files: File[] },
  at: Point | undefined,
  center: () => Point,
): boolean {
  const target = at ?? center();
  const images = clipboard.files.filter(isImageFile);
  if (images.length > 0) {
    void (async () => {
      const board = useBoardStore.getState();
      board.beginGesture();
      try {
        for (const [i, f] of images.entries())
          await importImageBlob(f, { x: target.x + i * 24, y: target.y + i * 24 });
      } finally {
        useBoardStore.getState().endGesture("Paste images");
      }
    })();
    return true;
  }
  const lines = textLines(clipboard.text);
  if (lines.length === 0) return false;
  addStickyNotes(lines, target);
  return true;
}
