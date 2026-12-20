import { LibraryPanel } from "@/features/library/LibraryPanel";
import { SaveFailureBanner } from "@/features/files/SaveFailureBanner";
import { BoardCanvas } from "@/canvas/BoardCanvas";
import { ShapePicker } from "@/canvas/overlays/ShapePicker";
import { NewBoardDialog } from "@/components/NewBoardDialog";
import { RecoveryDialog } from "@/components/RecoveryDialog";
import { ShortcutsDialog } from "@/components/ShortcutsDialog";
import { ExportDialog } from "@/features/export/ExportDialog";
import { AboutDialog } from "@/features/about/AboutDialog";
import { BackgroundDialog } from "@/features/backgrounds/BackgroundDialog";
import { ShareDialog } from "@/features/share/ShareDialog";
import { ImportDialog } from "@/features/interchange/ImportDialog";
import { MainMenu } from "@/components/MainMenu";
import { Toolbar } from "@/components/Toolbar";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAgentBridge } from "@/features/agent/useAgentBridge";
import { useAutosave } from "@/features/files/useAutosave";
import { useShortcuts } from "@/features/shortcuts/useShortcuts";
import { useApi } from "@/rpc/api";
import { useUiStore } from "@/store/uiStore";
import { SlidesPanel } from "@/features/presentation/SlidesPanel";
import { CommandPalette } from "@/features/commands/CommandPalette";

export function App() {
  useShortcuts();
  const api = useApi();
  useAutosave(api);
  useAgentBridge(api);
  const presenting = useUiStore((s) => s.presentation !== null);
  return (
    <TooltipProvider>
      <div className="flex h-screen flex-col">
        {!presenting && (
          <header className="bg-background border-b px-2 py-1">
            <MainMenu />
          </header>
        )}
        <SaveFailureBanner />
        <main id="canvas" dir="ltr" className="relative min-h-0 flex-1" tabIndex={-1} data-testid="canvas">
          <BoardCanvas />
          {!presenting && <Toolbar />}
          <ShortcutsDialog />
          <RecoveryDialog />
          <NewBoardDialog />
          <ShapePicker />
          <ExportDialog />
          <ShareDialog />
          <BackgroundDialog />
          <AboutDialog />
          <CommandPalette />
          <SlidesPanel />
          {!presenting && <LibraryPanel />}
          <ImportDialog />
          <Toaster />
        </main>
      </div>
    </TooltipProvider>
  );
}
