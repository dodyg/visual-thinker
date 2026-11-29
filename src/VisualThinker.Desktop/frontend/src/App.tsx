import { BoardCanvas } from "@/canvas/BoardCanvas";
import { ShapePicker } from "@/canvas/overlays/ShapePicker";
import { RecoveryDialog } from "@/components/RecoveryDialog";
import { ShortcutsDialog } from "@/components/ShortcutsDialog";
import { ExportDialog } from "@/features/export/ExportDialog";
import { ImportDialog } from "@/features/interchange/ImportDialog";
import { MainMenu } from "@/components/MainMenu";
import { Toolbar } from "@/components/Toolbar";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAgentBridge } from "@/features/agent/useAgentBridge";
import { useAutosave } from "@/features/files/useAutosave";
import { useShortcuts } from "@/features/shortcuts/useShortcuts";
import { useApi } from "@/rpc/api";

export function App() {
  useShortcuts();
  const api = useApi();
  useAutosave(api);
  useAgentBridge(api);
  return (
    <TooltipProvider>
      <div className="flex h-screen flex-col">
        <header className="bg-background border-b px-2 py-1">
          <MainMenu />
        </header>
        <main id="canvas" dir="ltr" className="relative min-h-0 flex-1" tabIndex={-1} data-testid="canvas">
          <BoardCanvas />
          <Toolbar />
          <ShortcutsDialog />
          <RecoveryDialog />
          <ShapePicker />
          <ExportDialog />
          <ImportDialog />
          <Toaster />
        </main>
      </div>
    </TooltipProvider>
  );
}
