import { useUiStore } from "@/store/uiStore";

// Keyboard navigation between the app's regions (P4-07): the tool palette, the canvas and the floating format bar.

function regions(): HTMLElement[] {
  const palette = document.querySelector<HTMLElement>('[data-testid="tool-palette"] button:not([disabled])');
  const canvas = document.getElementById("canvas");
  const format = document.querySelector<HTMLElement>('[role="toolbar"] button, [role="toolbar"] [role="radio"]');
  return [palette, canvas, format].filter((e): e is HTMLElement => e !== null);
}

/** Which region holds focus. The palette and the format bar sit inside #canvas, so check them first. */
function regionIndex(list: HTMLElement[]): number {
  const active = document.activeElement;
  if (!active) return -1;
  const inside = active.closest('[data-testid="tool-palette"]')
    ? 0
    : active.closest('[role="toolbar"]')
      ? 2
      : active.closest("#canvas")
        ? 1
        : -1;
  // Indexes refer to the full [palette, canvas, format] order; map them onto the regions that exist.
  const want = [
    document.querySelector('[data-testid="tool-palette"] button:not([disabled])'),
    document.getElementById("canvas"),
    document.querySelector('[role="toolbar"] button, [role="toolbar"] [role="radio"]'),
  ][inside];
  return want ? list.indexOf(want as HTMLElement) : -1;
}

/** F6 / Shift+F6: moves focus to the next or previous region. Always handled, so the key never leaves the page. */
const FORMAT_BUTTON = '[role="toolbar"] button, [role="toolbar"] [role="radio"]';

/** Focuses the format bar once it has rendered (it mounts a frame after the store changes). */
function focusFormatBar(triesLeft = 10): void {
  const first = document.querySelector<HTMLElement>(FORMAT_BUTTON);
  if (first) first.focus();
  else if (triesLeft > 0) requestAnimationFrame(() => focusFormatBar(triesLeft - 1));
}

export function cycleFocus(direction: 1 | -1): boolean {
  // A hidden format bar (after keyboard navigation, a drag or closing it) comes back with F6 and takes the focus.
  const ui = useUiStore.getState();
  if (ui.toolbarHidden && (ui.selection.size > 0 || ui.topic) && !document.querySelector(FORMAT_BUTTON)) {
    useUiStore.setState({ toolbarHidden: false });
    focusFormatBar();
    return true;
  }
  const list = regions();
  if (list.length === 0) return true;
  const current = regionIndex(list);
  const next = list[(current + direction + list.length) % list.length]!;
  next.focus();
  return true;
}

/** Gives the canvas keyboard focus, so arrow keys and shortcuts keep working on the selected item. */
export function focusCanvas(): void {
  document.getElementById("canvas")?.focus();
}

/**
 * Escape inside the palette or the format bar hands focus back to the canvas. From the format bar it also closes the
 * bar, but the selection stays so the item keeps focus (F6 brings the bar back). Returns true when it did.
 */
export function escapeToCanvas(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (!target.closest('[data-testid="tool-palette"], [role="toolbar"]')) return false;
  if (target.closest('[role="toolbar"]')) useUiStore.setState({ toolbarHidden: true });
  document.getElementById("canvas")?.focus();
  return true;
}
