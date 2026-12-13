import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/features/i18n/i18n";
import { useUiStore } from "@/store/uiStore";
import { CREDITS } from "./credits";

/**
 * Credits for the open source projects Visual Thinker depends on directly. The addresses are shown as text,
 * not links: the app never opens the network by itself, so the user copies one into their own browser.
 */
export function AboutDialog() {
  const t = useT();
  const open = useUiStore((s) => s.aboutOpen);
  const setOpen = useUiStore((s) => s.setAboutOpen);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[80vh] overflow-y-auto" data-testid="about-dialog">
        <DialogHeader>
          <DialogTitle>{t("about.title")}</DialogTitle>
          <DialogDescription>{t("about.description")}</DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-2">
          {CREDITS.map((c) => (
            <li key={c.name} className="flex flex-col text-sm">
              <span>{c.name}</span>
              <span className="text-muted-foreground text-xs select-text" dir="ltr">
                {c.url.replace("https://", "")}
              </span>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
