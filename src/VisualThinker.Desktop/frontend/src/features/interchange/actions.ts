// Menu and dialog actions for importing diagrams and exporting mind maps as text formats.
import { toast } from "sonner";
import { visibleRect } from "@/features/export/exportActions";
import { getElk } from "@/features/flowchart/elkWorker";
import { translate, type StringKey } from "@/features/i18n/i18n";
import type { MindMapItem } from "@/model/types";
import type { Api } from "@/rpc/api";
import { importFlowchart, importMindMap } from "@/store/actions/importDoc";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { parseImport, type ImportResult } from "./detect";
import { mapToMarkdown } from "./outline";
import { mapToFreeMind, mapToOpml } from "./xml";

const t = (key: StringKey) => translate(useUiStore.getState().language, key);

export type TextFormat = "md" | "opml" | "mm";

const SERIALIZERS: Record<TextFormat, (m: MindMapItem) => string> = {
  md: mapToMarkdown,
  opml: mapToOpml,
  mm: mapToFreeMind,
};

/** The mind map an export applies to: the selected one, else the board's first. */
export function targetMap(): MindMapItem | null {
  const { doc } = useBoardStore.getState();
  const { selection } = useUiStore.getState();
  const maps = doc.order.flatMap((id) => (doc.items[id]?.type === "mindmap" ? [doc.items[id] as MindMapItem] : []));
  return maps.find((m) => selection.has(m.id)) ?? maps[0] ?? null;
}

export async function exportMindMap(api: Api, format: TextFormat, suggestedName: string): Promise<boolean> {
  const map = targetMap();
  if (!map) {
    toast.error(t("interchange.noMap"));
    return false;
  }
  try {
    const res = await api.exporter.exportText({ content: SERIALIZERS[format](map), suggestedName, extension: format });
    if (res.status === "ok") {
      toast.success(`${t("export.saved")} ${res.path ?? ""}`.trim());
      return true;
    }
    if (res.status === "error") toast.error(`${t("export.failed")} ${res.error?.message ?? ""}`.trim());
  } catch {
    toast.error(t("export.failed"));
  }
  return false;
}

/** Asks the host for a file and returns its text, or null when canceled or failed (a failure is toasted). */
export async function pickImportFile(api: Api): Promise<{ name: string; text: string } | null> {
  try {
    const res = await api.exporter.importText({});
    if (res.status === "ok" && res.text !== null) return { name: res.fileName ?? "", text: res.text };
    if (res.status === "error") toast.error(res.error?.message ?? t("interchange.failed"));
  } catch {
    toast.error(t("interchange.failed"));
  }
  return null;
}

const centre = () => {
  const r = visibleRect();
  return r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : { x: 0, y: 0 };
};

export const REASON_KEY = {
  empty: "interchange.empty",
  unreadable: "interchange.unreadable",
  tooLarge: "interchange.tooLarge",
} as const satisfies Record<string, StringKey>;

/** Parses and places the text. Returns the parse result so the caller can show a problem; the board is only changed on success. */
export async function importText(text: string): Promise<ImportResult> {
  const result = parseImport(text, t("interchange.rootName"));
  const at = centre();
  if (result.kind === "mindmap") {
    importMindMap(result.tree, at.x, at.y);
    toast.success(t("interchange.addedMap"));
  } else if (result.kind === "flowchart") {
    const made = await importFlowchart(getElk(), result.graph, at.x, at.y);
    toast.success(`${t("interchange.addedFlow")} (${made.shapes} / ${made.connectors})`);
  }
  return result;
}
