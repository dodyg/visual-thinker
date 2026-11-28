import { useReactFlow } from "@xyflow/react";
import { useEffect } from "react";
import { isEditableTarget } from "@/features/shortcuts/keymap";
import { copySelection, cutSelection, pasteFromClipboard } from "@/store/actions/clipboard";

type ClipboardLike = Pick<ClipboardEvent, "clipboardData" | "target" | "preventDefault">;

/**
 * Copy, cut and paste use the DOM clipboard events instead of navigator.clipboard: they need no permission in the
 * webview and carry the pasted text and files directly. Events from text fields are left to the browser.
 * `pointer` is the pointer position in flow coordinates when it is over the canvas, otherwise null.
 */
export function handleClipboardEvent(
  kind: "copy" | "cut" | "paste",
  e: ClipboardLike,
  pointer: () => { x: number; y: number } | null,
): void {
  if (isEditableTarget(e.target)) return;
  const data = e.clipboardData;
  if (kind === "paste") {
    const text = data?.getData("text/plain") ?? "";
    const files = data ? [...data.files] : [];
    if (pasteFromClipboard({ text, files }, pointer() ?? undefined) !== "ignored") e.preventDefault();
    return;
  }
  const text = kind === "copy" ? copySelection() : cutSelection();
  if (text !== null && data) {
    data.setData("text/plain", text);
    e.preventDefault();
  }
}

/** Installs the clipboard listeners for the canvas. */
export function useClipboardEvents(): void {
  const { screenToFlowPosition } = useReactFlow();
  useEffect(() => {
    let last: { x: number; y: number; overCanvas: boolean } | null = null;
    const onMove = (e: PointerEvent) => {
      last = {
        x: e.clientX,
        y: e.clientY,
        overCanvas: e.target instanceof Element && e.target.closest(".react-flow") !== null,
      };
    };
    const pointer = () => (last?.overCanvas ? screenToFlowPosition({ x: last.x, y: last.y }) : null);
    const onCopy = (e: ClipboardEvent) => handleClipboardEvent("copy", e, pointer);
    const onCut = (e: ClipboardEvent) => handleClipboardEvent("cut", e, pointer);
    const onPaste = (e: ClipboardEvent) => handleClipboardEvent("paste", e, pointer);
    window.addEventListener("pointermove", onMove);
    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCut);
    document.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("cut", onCut);
      document.removeEventListener("paste", onPaste);
    };
  }, [screenToFlowPosition]);
}
