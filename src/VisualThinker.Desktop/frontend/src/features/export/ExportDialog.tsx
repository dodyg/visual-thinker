import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useT, type StringKey } from "@/features/i18n/i18n";
import type { ExportOptions } from "@/model/types";
import { useApi } from "@/rpc/api";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import {
  buildSvg,
  copyPng,
  copySvg,
  exportSvg,
  currentOptions,
  exportPng,
  rememberOptions,
  setExportCommands,
} from "./exportActions";
import { fitsLimit, largestScaleThatFits, MAX_SIDE, PADDINGS, pixelSize, SCALES } from "./exportOptions";
import { rasterize } from "./rasterize";

const PREVIEW_SIDE = 360;

interface ChoiceProps<T extends string | number> {
  label: StringKey;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange(v: T): void;
  testId: string;
}

function Choice<T extends string | number>({ label, value, options, onChange, testId }: ChoiceProps<T>) {
  const t = useT();
  return (
    <div className="flex items-center justify-between gap-3">
      <Label>{t(label)}</Label>
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        value={String(value)}
        onValueChange={(v) => {
          const hit = options.find((o) => String(o.value) === v);
          if (hit) onChange(hit.value); // clicking the active item would deselect it; keep the value instead
        }}
        data-testid={testId}
      >
        {options.map((o) => (
          <ToggleGroupItem
            key={String(o.value)}
            value={String(o.value)}
            data-testid={`${testId}-${String(o.value)}`}
          >
            {o.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

/** Ctrl+Shift+E: the export options (spec section 11), a live preview, and the final pixel size. */
export function ExportDialog() {
  const t = useT();
  const api = useApi();
  const open = useUiStore((s) => s.exportOpen);
  const setOpen = useUiStore((s) => s.setExportOpen);

  // Ctrl+Shift+C copies with the remembered options, no dialog.
  useEffect(() => {
    setExportCommands({ copyNow: () => copyPng(api, currentOptions()) });
    return () => setExportCommands(null);
  }, [api]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl" data-testid="export-dialog">
        <DialogHeader>
          <DialogTitle>{t("export.title")}</DialogTitle>
          <DialogDescription>{t("export.description")}</DialogDescription>
        </DialogHeader>
        {/* Mounted only while open, so the form starts from the board's remembered options every time. */}
        <ExportForm onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function ExportForm({ onDone }: { onDone(): void }) {
  const t = useT();
  const api = useApi();
  const displayName = useUiStore((s) => s.displayName);
  const [options, setOptions] = useState<ExportOptions>(currentOptions);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const doc = useBoardStore((s) => s.doc);
  const selection = useUiStore((s) => s.selection);

  // doc and selection are inputs of buildSvg (it reads the stores), so they are dependencies of the memo.
  const built = useMemo(() => buildSvg(options), [options, doc, selection]); // eslint-disable-line react-hooks/exhaustive-deps
  const size = built ? pixelSize(built.width, built.height, options.scale) : null;
  const fits = size ? fitsLimit(size) : false;
  const suggestion = built && !fits ? largestScaleThatFits(built.width, built.height) : null;

  useEffect(() => {
    if (!built) return;
    let url: string | null = null;
    let cancelled = false;
    const scale = Math.min(1, PREVIEW_SIDE / Math.max(built.width, built.height));
    rasterize(built.svg, built.width, built.height, scale)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setPreview(url);
      })
      .catch(() => setPreview(null));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [built]);

  const set = <K extends keyof ExportOptions>(key: K, value: ExportOptions[K]) =>
    setOptions((o) => ({ ...o, [key]: value }));

  const run = async (action: "export" | "copy" | "svg" | "copySvg") => {
    setBusy(true);
    try {
      rememberOptions(options);
      const done =
        action === "export"
          ? await exportPng(api, options, displayName)
          : action === "copy"
            ? await copyPng(api, options)
            : action === "svg"
              ? await exportSvg(api, options, displayName)
              : await copySvg(options);
      if (done) onDone();
    } finally {
      setBusy(false);
    }
  };

  const canRun = built !== null && fits && !busy;
  // SVG is vector: the pixel limit does not apply.
  const canRunSvg = built !== null && !busy;

  return (
    <>
      <div className="flex flex-col gap-3">
        <Choice
          label="export.scope"
          testId="export-scope"
          value={options.scope}
          onChange={(v) => set("scope", v)}
          options={[
            { value: "board", label: t("export.scopeBoard") },
            { value: "selection", label: t("export.scopeSelection") },
            { value: "visible", label: t("export.scopeVisible") },
          ]}
        />
        <Choice
          label="export.scale"
          testId="export-scale"
          value={options.scale}
          onChange={(v) => set("scale", v)}
          options={SCALES.map((s) => ({ value: s, label: `${s}×` }))}
        />
        <Choice
          label="export.background"
          testId="export-background"
          value={options.background}
          onChange={(v) => set("background", v)}
          options={[
            { value: "canvas", label: t("export.bgCanvas") },
            { value: "white", label: t("export.bgWhite") },
            { value: "transparent", label: t("export.bgTransparent") },
          ]}
        />
        <Choice
          label="export.theme"
          testId="export-theme"
          value={options.theme}
          onChange={(v) => set("theme", v)}
          options={[
            { value: "light", label: t("view.themeLight") },
            { value: "dark", label: t("view.themeDark") },
          ]}
        />
        <Choice
          label="export.padding"
          testId="export-padding"
          value={options.padding}
          onChange={(v) => set("padding", v)}
          options={PADDINGS.map((p) => ({ value: p, label: `${p}` }))}
        />
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="export-grid">{t("export.grid")}</Label>
          <Switch
            id="export-grid"
            checked={options.grid}
            onCheckedChange={(v) => set("grid", v)}
            data-testid="export-grid"
          />
        </div>
      </div>

      <div
        className="bg-muted flex min-h-40 items-center justify-center rounded-md border p-2"
        role="group"
        aria-label={t("export.preview")}
        data-testid="export-preview"
      >
        {built && preview ? (
          <img src={preview} alt="" className="max-h-72 max-w-full object-contain" />
        ) : (
          <span className="text-muted-foreground text-sm">
            {built ? t("export.previewUnavailable") : t("export.empty")}
          </span>
        )}
      </div>

      <p className="text-sm" data-testid="export-size" role="status">
        {size ? `${size.width} × ${size.height} px` : "—"}
      </p>
      {built && !fits && (
        <p className="text-destructive text-sm" role="alert" data-testid="export-too-large">
          {t("export.tooLargeLimit").replace("{max}", String(MAX_SIDE))}{" "}
          {suggestion ? t("export.trySuggestion").replace("{scale}", `${suggestion}×`) : ""}
        </p>
      )}

      <DialogFooter>
        <Button
          variant="outline"
          disabled={!canRun}
          onClick={() => void run("copy")}
          data-testid="export-copy"
        >
          {t("file.copyPng")}
        </Button>
        <Button
          variant="outline"
          disabled={!canRunSvg}
          onClick={() => void run("copySvg")}
          data-testid="export-copy-svg"
        >
          {t("export.copySvg")}
        </Button>
        <Button
          variant="outline"
          disabled={!canRunSvg}
          onClick={() => void run("svg")}
          data-testid="export-save-svg"
        >
          {t("export.saveSvg")}
        </Button>
        <Button disabled={!canRun} onClick={() => void run("export")} data-testid="export-save">
          {t("export.save")}
        </Button>
      </DialogFooter>
    </>
  );
}
