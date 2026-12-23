import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useT, type StringKey } from "@/features/i18n/i18n";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { BACKGROUND_GROUPS, BACKGROUNDS, loadBackground } from "./backgrounds";

/** Sets (or clears) the board's background image. Silent, like the other view options: it is not an undo step. */
export function setBoardBackground(id: string | undefined): void {
  useBoardStore.getState().applySilent((d) => {
    if (id) d.canvas.background = id;
    else delete d.canvas.background;
  });
}

function Thumb({ id, label, selected, onPick }: { id: string; label: string; selected: boolean; onPick(): void }) {
  const [uri, setUri] = useState<string>();
  useEffect(() => {
    let live = true;
    void loadBackground(id).then((u) => live && setUri(u ?? undefined));
    return () => {
      live = false;
    };
  }, [id]);
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={selected}
      aria-label={label}
      title={label}
      data-testid={`bg-${id}`}
      className={`focus-visible:ring-ring bg-muted relative aspect-[16/10] overflow-hidden rounded-md border outline-none focus-visible:ring-2 ${selected ? "ring-primary ring-2" : "hover:border-foreground/40"}`}
      style={uri ? { backgroundImage: `url("${uri}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}
    >
      <span className="absolute inset-x-0 bottom-0 truncate bg-black/45 px-1.5 py-0.5 text-start text-[11px] text-white">
        {label}
      </span>
    </button>
  );
}

export function BackgroundDialog() {
  const t = useT();
  const open = useUiStore((s) => s.backgroundOpen);
  const current = useBoardStore((s) => s.doc.canvas.background);
  const motion = useUiStore((s) => s.backgroundMotion);
  return (
    <Dialog open={open} onOpenChange={(v) => useUiStore.getState().setBackgroundOpen(v)}>
      <DialogContent className="max-h-[85vh] overflow-hidden sm:max-w-3xl" data-testid="background-dialog">
        <DialogHeader>
          <DialogTitle>{t("bg.title")}</DialogTitle>
          <DialogDescription>{t("bg.description")}</DialogDescription>
        </DialogHeader>
        <div className="-mx-1 max-h-[55vh] space-y-4 overflow-y-auto px-1 py-1">
          <button
            type="button"
            data-testid="bg-none"
            aria-pressed={current === undefined}
            onClick={() => setBoardBackground(undefined)}
            className={`bg-background focus-visible:ring-ring flex h-10 w-full items-center justify-center rounded-md border text-sm outline-none focus-visible:ring-2 ${current === undefined ? "ring-primary ring-2" : "hover:border-foreground/40"}`}
          >
            {t("bg.none")}
          </button>
          {BACKGROUND_GROUPS.map((g) => (
            <section key={g} aria-labelledby={`bg-group-${g}`}>
              <h3 id={`bg-group-${g}`} className="text-muted-foreground mb-2 text-xs font-medium tracking-wide uppercase">
                {t(`bg.group.${g}` as StringKey)}
              </h3>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {BACKGROUNDS.filter((b) => b.group === g).map((b) => (
                  <Thumb
                    key={b.id}
                    id={b.id}
                    label={t(`bg.${b.id}` as StringKey)}
                    selected={current === b.id}
                    onPick={() => setBoardBackground(b.id)}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
        <DialogFooter className="sm:items-center sm:justify-between">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={motion}
              onChange={(e) => useUiStore.getState().setBackgroundMotion(e.target.checked)}
              data-testid="bg-motion"
            />
            {t("bg.motion")}
          </label>
          <Button variant="outline" onClick={() => useUiStore.getState().setBackgroundOpen(false)}>
            {t("bg.done")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
