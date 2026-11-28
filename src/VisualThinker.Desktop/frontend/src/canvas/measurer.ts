import { canvasMeasurer, type Measurer } from "@/geometry/text";

let shared: Measurer | null = null;
let override: Measurer | null = null;

/** The app-wide text measurer. Created lazily because it needs the DOM and loaded fonts. */
export function getMeasurer(): Measurer {
  if (override) return override;
  shared ??= canvasMeasurer();
  return shared;
}

/** Tests inject a fake (jsdom has no canvas). Pass null to restore the real one. */
export function setMeasurerForTests(m: Measurer | null): void {
  override = m;
}
