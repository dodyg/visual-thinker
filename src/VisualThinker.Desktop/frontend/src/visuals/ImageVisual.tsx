import type { ImageItem } from "@/model/types";

export interface ImageVisualProps {
  item: ImageItem;
  /** Where the pixels come from: an object URL on screen, a data URI in export. Without one a plain box is drawn. */
  href: string | undefined;
}

/**
 * The one drawing of an image item, used on screen and in export (principle P-2). `preserveAspectRatio="none"`: the
 * item's box is the picture's box (resizing keeps the ratio unless the user chooses otherwise).
 */
export function ImageVisual({ item, href }: ImageVisualProps) {
  if (!href) {
    return <rect width={item.w} height={item.h} fill="#E5E7EB" stroke="#9CA3AF" strokeDasharray="4 4" />;
  }
  return (
    <image
      href={href}
      width={item.w}
      height={item.h}
      preserveAspectRatio="none"
      opacity={item.opacity ?? 1}
    />
  );
}
