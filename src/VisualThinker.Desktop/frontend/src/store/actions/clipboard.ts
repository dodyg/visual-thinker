import {
  extractFragment,
  fragmentBounds,
  fragmentText,
  remapFragment,
  type Fragment,
} from "@/features/clipboard/clipboard";
import type { Id } from "@/model/types";
import { useBoardStore } from "../boardStore";
import { useUiStore } from "../uiStore";
import { deleteItems } from "./items";
import { expandSelection } from "./groups";

/** Offset applied to a keyboard paste or a duplicate, in flow pixels. */
export const PASTE_OFFSET = 16;

interface AppClipboard {
  fragment: Fragment;
  /** The plain text we put on the system clipboard; a paste whose text matches it is ours. */
  text: string;
  /** How many times this fragment has been pasted, so repeated pastes cascade instead of stacking. */
  pastes: number;
}

let appClipboard: AppClipboard | null = null;

export function clearAppClipboard(): void {
  appClipboard = null;
}

/** Handler for pastes that are not ours (plain text, images): set by P3-07. Returns true when it handled it. */
export type ExternalPasteHandler = (
  clipboard: { text: string; files: File[] },
  at: { x: number; y: number } | undefined,
) => boolean;
let externalPaste: ExternalPasteHandler | null = null;
export function setExternalPasteHandler(h: ExternalPasteHandler | null): void {
  externalPaste = h;
}

/** Items to copy: the selection expanded to whole groups. */
function selectedIds(): Id[] {
  const { doc } = useBoardStore.getState();
  const { selection, enteredGroup } = useUiStore.getState();
  return [...expandSelection(doc, selection, enteredGroup)];
}

/** Copies the selection to the in-app clipboard. Returns the plain text for the system clipboard, or null. */
export function copySelection(): string | null {
  const ids = selectedIds();
  if (ids.length === 0) return null;
  const fragment = extractFragment(useBoardStore.getState().doc, ids);
  if (fragment.items.length === 0) return null;
  const text = fragmentText(fragment);
  appClipboard = { fragment, text, pastes: 0 };
  return text;
}

export function cutSelection(): string | null {
  const text = copySelection();
  if (text !== null) deleteItems(selectedIds());
  return text;
}

/** Adds a fragment to the board (one undo step), selects the new items and returns their ids. */
export function insertFragment(fragment: Fragment, dx: number, dy: number, label = "Paste"): Id[] {
  const copy = remapFragment(fragment, dx, dy);
  useBoardStore.getState().apply(label, (d) => {
    for (const g of copy.groups) d.groups[g.id] = g;
    for (const a of copy.assets) if (!d.assets[a.id]) d.assets[a.id] = a;
    for (const item of copy.items) {
      d.items[item.id] = item;
      d.order.push(item.id);
    }
  });
  const ids = copy.items.map((i) => i.id);
  useUiStore.getState().setSelection(ids);
  return ids;
}

/**
 * Pastes the in-app fragment when the system clipboard text is the text we wrote. With `at` (the pointer, in flow
 * coordinates, for keyboard pastes over the canvas) the fragment is centred there; otherwise it is offset by 16 px
 * per paste. Anything else is handed to the external handler (text to sticky notes, images; P3-07).
 * Returns what happened.
 */
export function pasteFromClipboard(
  clipboard: { text: string; files?: File[] },
  at?: { x: number; y: number },
): "pasted" | "external" | "ignored" {
  if (appClipboard && clipboard.text === appClipboard.text && (clipboard.files?.length ?? 0) === 0) {
    const b = fragmentBounds(appClipboard.fragment);
    appClipboard.pastes += 1;
    let dx = PASTE_OFFSET * appClipboard.pastes;
    let dy = dx;
    if (at && b && appClipboard.pastes === 1) {
      dx = at.x - (b.x + b.w / 2);
      dy = at.y - (b.y + b.h / 2);
    }
    insertFragment(appClipboard.fragment, dx, dy);
    return "pasted";
  }
  if (externalPaste?.({ text: clipboard.text, files: clipboard.files ?? [] }, at)) return "external";
  return "ignored";
}

/** Ctrl+D: duplicates the selection 16 px down and to the right, without touching the clipboard. */
export function duplicateSelection(): Id[] {
  const ids = selectedIds();
  if (ids.length === 0) return [];
  const fragment = extractFragment(useBoardStore.getState().doc, ids);
  if (fragment.items.length === 0) return [];
  return insertFragment(fragment, PASTE_OFFSET, PASTE_OFFSET);
}
