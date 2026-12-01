import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useApi } from "@/rpc/api";
import { getFileCommands } from "@/features/files/fileCommands";
import { useT } from "@/features/i18n/i18n";
import { useUiStore } from "@/store/uiStore";

/** "Save changes?" prompt for File > New when the untitled board has work: Save, Don't save, Cancel. */
export function NewBoardDialog() {
  const t = useT();
  const api = useApi();
  const open = useUiStore((s) => s.newConfirmOpen);
  const displayName = useUiStore((s) => s.displayName);
  const close = () => useUiStore.getState().setNewConfirmOpen(false);

  const save = async () => {
    close();
    const commands = getFileCommands();
    await commands?.save();
    // A canceled Save dialog leaves the board untitled: keep it open.
    if (useUiStore.getState().filePath !== null) await commands?.newBoard();
  };

  const discard = async () => {
    close();
    const oldId = useUiStore.getState().boardId;
    await getFileCommands()?.newBoard(true);
    // The new board's load wrote a recovery copy of the old one; the user said they do not want it.
    if (oldId) await api.board.discardRecovered({ boardId: oldId }).catch(() => undefined);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent data-testid="new-board-dialog" className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("file.newTitle", { name: displayName })}</DialogTitle>
          <DialogDescription>{t("file.newDescription")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button data-testid="new-board-save" onClick={() => void save()}>
            {t("file.newSave")}
          </Button>
          <Button variant="outline" data-testid="new-board-discard" onClick={() => void discard()}>
            {t("file.newDiscard")}
          </Button>
          <Button variant="ghost" data-testid="new-board-cancel" onClick={close}>
            {t("file.newCancel")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
