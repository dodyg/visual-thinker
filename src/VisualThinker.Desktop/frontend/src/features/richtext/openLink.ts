import { api } from "@/rpc/api";
import { isSafeUrl } from "./runs";

/** Ctrl+click on a link run opens it in the system browser (http and https only). True when a link was hit. */
export function openLinkAt(target: EventTarget): boolean {
  const href = target instanceof Element ? target.closest("[data-href]")?.getAttribute("data-href") : null;
  if (!href || !isSafeUrl(href)) return false;
  void api.app.openLink({ url: href }).catch(() => undefined);
  return true;
}
