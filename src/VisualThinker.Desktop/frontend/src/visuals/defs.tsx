export const SHADOW_FILTER_ID = "vt-shadow-soft";

/** One soft-shadow filter under the given id (blur, offset, fade, merge: primitives Svg.Skia renders, ADR 0001). */
export function ShadowFilter({ id = SHADOW_FILTER_ID }: { id?: string }) {
  return (
    <filter id={id} x="-20%" y="-20%" width="140%" height="150%">
      <feGaussianBlur in="SourceAlpha" stdDeviation="3" result="blur" />
      <feOffset in="blur" dx="0" dy="3" result="offset" />
      <feComponentTransfer in="offset" result="faded">
        <feFuncA type="linear" slope="0.25" />
      </feComponentTransfer>
      <feMerge>
        <feMergeNode in="faded" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
  );
}

/**
 * Shared SVG definitions. Built only from primitives that Svg.Skia renders (ADR 0001): blur, offset, merge.
 * Include once per SVG document (the canvas and every export).
 */
export function SharedDefs() {
  return (
    <defs>
      <ShadowFilter />
    </defs>
  );
}
