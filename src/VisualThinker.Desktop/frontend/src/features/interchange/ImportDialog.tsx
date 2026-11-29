import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useT } from "@/features/i18n/i18n";
import { useApi } from "@/rpc/api";
import { useUiStore } from "@/store/uiStore";
import { importText, pickImportFile, REASON_KEY } from "./actions";
import { parseImport } from "./detect";

/** File > Import: paste Mermaid, a Markdown or indented outline, OPML or FreeMind text, or open such a file. */
export function ImportDialog() {
  const t = useT();
  const open = useUiStore((s) => s.importOpen);
  const setOpen = useUiStore((s) => s.setImportOpen);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-xl" data-testid="import-dialog">
        <DialogHeader>
          <DialogTitle>{t("interchange.title")}</DialogTitle>
          <DialogDescription>{t("interchange.description")}</DialogDescription>
        </DialogHeader>
        {/* Mounted only while open, so it always starts empty. */}
        <ImportForm onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function ImportForm({ onDone }: { onDone(): void }) {
  const t = useT();
  const api = useApi();
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const preview = text.trim() === "" ? null : parseImport(text, t("interchange.rootName"));
  const summary =
    preview?.kind === "mindmap"
      ? t("interchange.detectedMap")
      : preview?.kind === "flowchart"
        ? `${t("interchange.detectedFlow")} (${preview.graph.nodes.length} / ${preview.graph.edges.length})`
        : null;

  const run = async () => {
    setBusy(true);
    try {
      const result = await importText(text);
      if (result.kind === "error") {
        setProblem(t(REASON_KEY[result.reason]));
        return;
      }
      if (result.kind === "flowchart" && result.graph.skipped.length > 0) {
        setSkipped(result.graph.skipped);
        return; // keep the dialog open so the skipped lines can be read
      }
      onDone();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <textarea
        className="border-input bg-background focus-visible:ring-ring h-56 w-full resize-none rounded-md border p-2 font-mono text-sm outline-none focus-visible:ring-2"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setProblem(null);
          setSkipped([]);
        }}
        placeholder={t("interchange.placeholder")}
        aria-label={t("interchange.title")}
        spellCheck={false}
        data-testid="import-text"
      />
      {summary && (
        <p className="text-muted-foreground text-sm" role="status" data-testid="import-summary">
          {summary}
        </p>
      )}
      {preview?.kind === "error" && preview.reason !== "empty" && (
        <p className="text-destructive text-sm" role="alert">
          {t(REASON_KEY[preview.reason])}
        </p>
      )}
      {problem && (
        <p className="text-destructive text-sm" role="alert">
          {problem}
        </p>
      )}
      {skipped.length > 0 && (
        <div className="text-sm" role="status" data-testid="import-skipped">
          <p>{t("interchange.skipped")}</p>
          <ul className="text-muted-foreground list-disc pl-5 font-mono">
            {skipped.slice(0, 5).map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
          <Button variant="link" className="px-0" onClick={onDone}>
            {t("interchange.close")}
          </Button>
        </div>
      )}
      <DialogFooter>
        <Button
          variant="outline"
          onClick={() =>
            void pickImportFile(api).then((f) => {
              if (f) {
                setText(f.text);
                setProblem(null);
                setSkipped([]);
              }
            })
          }
          data-testid="import-open-file"
        >
          {t("interchange.openFile")}
        </Button>
        <Button
          disabled={busy || preview === null || preview.kind === "error"}
          onClick={() => void run()}
          data-testid="import-run"
        >
          {t("interchange.import")}
        </Button>
      </DialogFooter>
    </>
  );
}
