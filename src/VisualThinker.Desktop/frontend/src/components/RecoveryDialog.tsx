import { useState } from "react";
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

  type Action = "restore" | "discard";
  const [busy, setBusy] = useState(false);
  const [failures, setFailures] = useState<Record<string, Action>>({});

  async function run(ids: string[], action: Action) {
    if (busy) return;
    setBusy(true);
    try {
      for (const boardId of ids) {
        let pending = action;
        try {
          if (pending === "restore") {
            if (!await getFileCommands()?.restore(boardId)) {
              setFailures(previous => ({ ...previous, [boardId]: "restore" }));
              continue;
            }
            pending = "discard";
          }
          const result = await api.board.discardRecovered({ boardId });
          if (!result.ok) throw new Error("discard failed");
          const left = useUiStore.getState().recovered?.filter(item => item.boardId !== boardId);
          setItems(left?.length ? left : null);
          setFailures(previous => {
            const next = { ...previous };
            delete next[boardId];
            return next;
          });
        } catch {
          setFailures(previous => ({ ...previous, [boardId]: pending }));
        }
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && setItems(null)}>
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
                {failures[item.boardId] && (
                  <div role="alert" className="text-destructive text-sm">
                    {t(failures[item.boardId] === "restore" ? "recovery.restoreFailed" : "recovery.discardFailed")}
                    <Button variant="link" size="sm" disabled={busy} onClick={() => void run([item.boardId], failures[item.boardId]!)}>
                      {t("file.retry")}
                    </Button>
                  </div>
                )}
              </div>
              <div className="flex shrink-0 gap-1">
                <Button
                  size="sm"
                  data-testid="recovery-restore"
                  disabled={busy}
                  onClick={() => void run([item.boardId], "restore")}
                >
                  {t("recovery.restore")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  data-testid="recovery-discard"
                  disabled={busy}
                  onClick={() => void run([item.boardId], "discard")}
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
            disabled={busy}
            onClick={() => void run((items ?? []).map(item => item.boardId), "discard")}
          >
            {t("recovery.discardAll")}
          </Button>
          <Button variant="ghost" disabled={busy} data-testid="recovery-later" onClick={() => setItems(null)}>
            {t("recovery.later")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
