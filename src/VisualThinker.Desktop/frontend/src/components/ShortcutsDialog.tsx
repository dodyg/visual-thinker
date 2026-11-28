import { Fragment } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { useT, type StringKey } from "@/features/i18n/i18n";
import { SHORTCUTS, type Category } from "@/features/shortcuts/keymap";
import { displayKeys } from "@/features/shortcuts/match";
import { useUiStore } from "@/store/uiStore";

const ORDER: Category[] = ["tools", "edit", "view", "general"];

/** Cheat sheet listing every registered shortcut, grouped by category. Opened with "?". */
export function ShortcutsDialog() {
  const t = useT();
  const open = useUiStore((s) => s.shortcutsOpen);
  const setOpen = useUiStore((s) => s.setShortcutsOpen);

  // Directional nudges share one row each for 1 px and 10 px.
  const seen = new Set<string>();
  const rows = SHORTCUTS.filter((s) => {
    const dedupe = s.label === "sc.nudge" || s.label === "sc.nudgeFast";
    if (!dedupe) return true;
    if (seen.has(s.label)) return false;
    seen.add(s.label);
    return true;
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[80vh] overflow-y-auto" data-testid="shortcuts-dialog">
        <DialogHeader>
          <DialogTitle>{t("sc.title")}</DialogTitle>
          <DialogDescription>{t("sc.description")}</DialogDescription>
        </DialogHeader>
        {ORDER.map((cat) => {
          const list = rows.filter((s) => s.category === cat);
          if (list.length === 0) return null;
          return (
            <section key={cat} aria-label={t(`sc.cat.${cat}` as StringKey)}>
              <h3 className="text-muted-foreground mb-1 text-xs font-medium uppercase">
                {t(`sc.cat.${cat}` as StringKey)}
              </h3>
              <ul className="flex flex-col gap-1">
                {list.map((s) => {
                  const spec = Array.isArray(s.keys) ? s.keys : [s.keys];
                  const shown =
                    s.label === "sc.nudge"
                      ? ["ArrowLeft"]
                      : s.label === "sc.nudgeFast"
                        ? ["Shift+ArrowLeft"]
                        : spec;
                  return (
                    <li key={s.id} className="flex items-center justify-between gap-4 text-sm">
                      <span>{t(s.label)}</span>
                      <span className="flex items-center gap-2">
                        {shown.map((k, i) => (
                          <Fragment key={k}>
                            {i > 0 && <span className="text-muted-foreground">/</span>}
                            <span className="flex gap-0.5">
                              {displayKeys(k).map((part) => (
                                <Kbd key={part}>{part}</Kbd>
                              ))}
                            </span>
                          </Fragment>
                        ))}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </DialogContent>
    </Dialog>
  );
}
