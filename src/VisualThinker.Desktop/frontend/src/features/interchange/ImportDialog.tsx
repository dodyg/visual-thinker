import { useMemo, useRef, useState } from "react";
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
import { importPreview, pickImportFile, REASON_KEY } from "./actions";
import { MindMapPreview } from "./MindMapPreview";
import { parseImport } from "./detect";
import type { SourceStatement } from "./mermaid";

/** File > Import: paste Mermaid, a Markdown or indented outline, OPML or FreeMind text, or open such a file. */
export function ImportDialog() {
  const t = useT();
  const open = useUiStore((s) => s.importOpen);
  const setOpen = useUiStore((s) => s.setImportOpen);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl" data-testid="import-dialog">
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
  const editor = useRef<HTMLTextAreaElement>(null);
  const [busy, setBusy] = useState(false);

  const rootName = t("interchange.rootName");
  const preview = useMemo(() => (text.trim() ? parseImport(text, rootName) : null), [text, rootName]);
  const skipped = preview?.skipped ?? [];

  function editStatement({ line, column, text }: SourceStatement) {
    const input = editor.current;
    if (!input) return;
    const lines = input.value.split("\n");
    let start = column - 1;
    for (let i = 0; i < line - 1; i++) start += lines[i]!.length + 1;
    input.focus();
    input.setSelectionRange(start, start + text.length);
  }
  const summary =
    preview?.kind === "mindmap"
      ? t("interchange.detectedMap")
      : preview?.kind === "flowchart"
        ? `${t("interchange.detectedFlow")} (${preview.graph.nodes.length} / ${preview.graph.edges.length})`
        : null;

  const run = async () => {
    if (busy || !preview || preview.kind === "error") return;
    setBusy(true);
    try {
      await importPreview(preview);
      onDone();
    } catch {
      setProblem(t("interchange.insertFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <textarea
        className="border-input bg-background focus-visible:ring-ring h-56 w-full resize-none rounded-md border p-2 font-mono text-sm outline-none focus-visible:ring-2"
        ref={editor}
        disabled={busy}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setProblem(null);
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
      {preview?.kind === "mindmap" && <MindMapPreview tree={preview.tree} />}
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
        <div className="min-w-0 text-sm" data-testid="import-skipped">
          <p role="status">{t("interchange.skipped", { count: skipped.length })}</p>
          <ul className="mt-1 max-h-36 overflow-y-auto rounded-md border">
            {skipped.map((statement) => (
              <li key={statement.line + "-" + statement.column}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => editStatement(statement)}
                  className="hover:bg-muted focus-visible:bg-muted flex w-full items-baseline gap-2 px-2 py-1 text-start"
                >
                  <span className="text-muted-foreground shrink-0">{t("interchange.line", { line: statement.line })}</span>
                  <code dir="auto" className="min-w-0 whitespace-pre-wrap break-all">
                    {statement.text}
                  </code>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <DialogFooter>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() =>
            void pickImportFile(api).then((f) => {
              if (f) {
                setText(f.text);
                setProblem(null);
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
          {t(skipped.length ? "interchange.importSupported" : "interchange.import")}
        </Button>
      </DialogFooter>
    </>
  );
}
