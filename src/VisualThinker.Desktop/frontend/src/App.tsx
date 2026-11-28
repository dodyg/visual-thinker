import { BoardCanvas } from "@/canvas/BoardCanvas";
import { ShortcutsDialog } from "@/components/ShortcutsDialog";
import { Toolbar } from "@/components/Toolbar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useShortcuts } from "@/features/shortcuts/useShortcuts";

export function App() {
  useShortcuts();
  return (
    <TooltipProvider>
      <div className="flex h-screen flex-col">
        <main id="canvas" className="relative min-h-0 flex-1" tabIndex={-1} data-testid="canvas">
          <BoardCanvas />
          <Toolbar />
          <ShortcutsDialog />
        </main>
      </div>
    </TooltipProvider>
  );
}
