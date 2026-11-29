import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useApi } from "@/rpc/api";
import { getFileCommands } from "@/features/files/fileCommands";
import { useT } from "@/features/i18n/i18n";
import { useUiStore } from "@/store/uiStore";

/**
 * Offered at startup when a crashed session left recovery copies (P5-02). Restore opens a copy in this window as
 * unsaved work; Discard deletes it. Closing the dialog keeps the rest on disk for the next start.
 */
export function RecoveryDialog() {
  const t = useT();
  const api = useApi();
  const items = useUiStore((s) => s.recovered);
  const language = useUiStore((s) => s.language);
  const setItems = useUiStore((s) => s.setRecovered);
  const open = items !== null && items.length > 0;

  const remove = (id: string) => {
    const left = (items ?? []).filter((i) => i.boardId !== id);
    setItems(left.length > 0 ? left : null);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && setItems(null)}>
      <DialogContent data-testid="recovery-dialog" className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("recovery.title")}</DialogTitle>
          <DialogDescription>{t("recovery.description")}</DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-2">
          {(items ?? []).map((item) => (
            <li key={item.boardId} className="flex items-center justify-between gap-3 rounded-md border p-2" data-testid={`recovered-${item.boardId}`}>
              <div className="min-w-0">
                <div className="truncate font-medium">{item.displayName}</div>
                <div className="text-muted-foreground text-xs">
                  {t("recovery.saved", { when: new Date(item.savedUtc).toLocaleString(language) })}
                </div>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button
                  size="sm"
                  data-testid="recovery-restore"
                  onClick={() => {
                    remove(item.boardId);
                    void getFileCommands()?.restore(item.boardId);
                  }}
                >
                  {t("recovery.restore")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  data-testid="recovery-discard"
                  onClick={() => {
                    remove(item.boardId);
                    void api.board.discardRecovered({ boardId: item.boardId }).catch(() => undefined);
                  }}
                >
                  {t("recovery.discard")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button
            variant="outline"
            data-testid="recovery-discard-all"
            onClick={() => {
              const all = items ?? [];
              setItems(null);
              for (const i of all) void api.board.discardRecovered({ boardId: i.boardId }).catch(() => undefined);
            }}
          >
            {t("recovery.discardAll")}
          </Button>
          <Button variant="ghost" data-testid="recovery-later" onClick={() => setItems(null)}>
            {t("recovery.later")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
