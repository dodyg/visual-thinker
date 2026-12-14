import { useLayoutEffect, useMemo, useRef } from "react";
import type { Rect } from "@/geometry/bounds";
import type { SvgResult } from "@/features/export/toSvg";
import type { Slide } from "./slides";

// A single inert SVG image is shared between thumbnails. Only reveal steps need a different image.
export function pictureUrl(picture: SvgResult, hidden: number[] = []) {
  const css = hidden.length
    ? "<style>" + hidden.map((i) => '[data-layer="' + i + '"]').join(",") + "{display:none}</style>"
    : "";
  const svg = css ? picture.svg.replace(/<svg[^>]*>/, (root) => root + css) : picture.svg;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

export function SlideImage({ picture, url }: { picture: SvgResult; url: string }) {
  return <image x={picture.x} y={picture.y} width={picture.width} height={picture.height} href={url} />;
}

function padded(r: Rect) {
  return [r.x - r.w * 0.06, r.y - r.h * 0.06, r.w * 1.12, r.h * 1.12];
}

export function PresentationStage({
  picture,
  slide,
  step,
  duration,
}: {
  picture: SvgResult;
  slide: Slide;
  step: number;
  duration: number;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const view = useRef<number[] | null>(null);
  const url = useMemo(
    () => pictureUrl(picture, slide.steps?.slice(step + 1).flat()),
    [picture, slide.steps, step],
  );
  useLayoutEffect(() => {
    const from = view.current;
    const to = padded(slide.rect);
    const start = performance.now();
    const ms = !from || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? 0 : duration;
    let animation = 0;
    function tick(now: number) {
      const k = ms ? Math.min(1, Math.max(0, (now - start) / ms)) : 1;
      const progress = k * k * (3 - 2 * k);
      view.current = from ? from.map((v, i) => v + (to[i]! - v) * progress) : to;
      svg.current?.setAttribute("viewBox", view.current.join(" "));
      if (k < 1) animation = requestAnimationFrame(tick);
    }
    tick(start);
    return () => cancelAnimationFrame(animation);
  }, [slide.rect, duration]);
  const r = slide.spotlight;
  return (
    <svg
      ref={svg}
      className="nopan nowheel absolute inset-0 z-10 h-full w-full"
      style={{ background: picture.background }}
      data-testid="slide-stage"
      aria-label={slide.title}
      role="img"
    >
      <SlideImage picture={picture} url={url} />
      {r && (
        <path
          data-testid="slide-spotlight"
          fill="black"
          fillOpacity={0.52}
          fillRule="evenodd"
          d={`M-10000000 -10000000h20000000v20000000h-20000000Z M${r.x} ${r.y}h${r.w}v${r.h}h${-r.w}Z`}
        />
      )}
    </svg>
  );
}
