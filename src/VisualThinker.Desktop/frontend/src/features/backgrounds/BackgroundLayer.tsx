import { useUiStore } from "@/store/uiStore";
import { findBackground, motionFor, useBackgroundUri } from "./backgrounds";

/**
 * The board's background picture, behind the dots and the content. With motion on it moves very slowly; only
 * transforms are animated, so the picture is painted once and then moved by the compositor.
 */
export function BackgroundLayer({ id }: { id: string | undefined }) {
  const uri = useBackgroundUri(id);
  const motion = useUiStore((s) => s.backgroundMotion);
  const def = findBackground(id);
  if (!uri || !def) return null;
  return (
    <div
      className="vt-backdrop"
      data-testid="backdrop"
      data-motion={motion ? motionFor(def) : "none"}
      data-tone={def.tone}
      style={{ backgroundImage: `url("${uri}")` }}
      aria-hidden="true"
    />
  );
}
