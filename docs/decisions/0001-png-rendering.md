# 0001. Host PNG rendering of our SVG (P0-06 spike)

Status: accepted, 2026-11-28. Spike code: `tests/VisualThinker.Core.Tests/Spikes/PngRenderSpikeTests.cs`.
Output: `docs/decisions/img/spike-features.png` (the SVG at 2x). Stack: Svg.Skia 5.2.4, SkiaSharp 4.158.0 (Svg.Skia
brings HarfBuzzSharp 14.4.0 for shaping). Fonts are registered from `fonts/*.ttf` with
`SKSvg.Settings.TypefaceProviders.Insert(0, new CustomTypefaceProvider(path))` (namespace `Svg.Skia.TypefaceProviders`).

## What renders correctly

| Feature | Result |
| --- | --- |
| Rounded rect, dashed stroke (`stroke-dasharray`) | OK |
| Ellipse, cubic bezier path, path arrowhead | OK |
| `<text>`/`<tspan>` in Inter regular, bold, italic | OK (bundled TTFs resolve by family name) |
| Caveat text | OK |
| Drop shadow (`feGaussianBlur` + `feOffset` + `feMerge`) | OK |
| `feTurbulence` | Renders (grey colour noise). It works, but a texture must be tuned against the paper look in P3 |
| `feComponentTransfer` (alpha slope, used to soften the shadow) | OK (verified in P1-05) |
| `<image href="data:image/png;base64,...">` | OK |
| Group/element `opacity` | OK |

## Arabic

- **Shaping: correct.** Letters are joined and the word order is right-to-left, in IBM Plex Sans Arabic.
- **Anchoring: wrong for `direction="rtl"` with `text-anchor="end"`.** The line is laid out from `x` towards the
  right as if the anchor were `start`.
- `direction="rtl"` with the default anchor treats `x` as the right edge of the line, which is correct.

Rule for P1-04 / P1-14: for an RTL line, emit `direction="rtl"` and the default `text-anchor`, with `x` set to the
line's right edge computed from our own layout. Never combine `direction="rtl"` with `text-anchor="end"`.
No need for the webview-rasterizer fallback for Arabic; keep it for other unsupported cases (spec section 11, step 4).
Centered RTL lines: compute the right edge as `center + width / 2` from the layout engine's measured width.

## Timing

Dev machine (Windows ARM64, Debug build): feature sheet at 2x about 50 ms; 500 rects plus 500 text runs rendered to a
4000x2000 bitmap at 2x about 300 ms including font registration.

## Fallback rules

- Arabic: no fallback needed (see above).
- `feTurbulence` works; no tiled-PNG substitute needed unless the P3 sticky-note look requires it.
- Filters work, so shadows use the planned filter (`vt-shadow-soft`); the offset-shape fallback is not needed.
