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
export function cycleFocus(direction: 1 | -1): boolean {
  const list = regions();
  if (list.length === 0) return true;
  const current = regionIndex(list);
  const next = list[(current + direction + list.length) % list.length]!;
  next.focus();
  return true;
}

/** Escape inside the palette or the format bar hands focus back to the canvas. Returns true when it did. */
export function escapeToCanvas(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (!target.closest('[data-testid="tool-palette"], [role="toolbar"]')) return false;
  document.getElementById("canvas")?.focus();
  return true;
}
