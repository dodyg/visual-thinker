import { BoardCanvas } from "@/canvas/BoardCanvas";
import { Button } from "@/components/ui/button";

export function App() {
  return (
    <div className="flex h-screen flex-col">
      <header className="flex h-12 items-center gap-2 border-b px-3" data-testid="toolbar">
        <Button size="sm" variant="outline">
          VisualThinker
        </Button>
      </header>
      <main id="canvas" className="min-h-0 flex-1" tabIndex={-1} data-testid="canvas">
        <BoardCanvas />
      </main>
    </div>
  );
}
