import { useLibrary } from "@/features/library/library";
import { exportPresentationPdf } from "@/features/presentation/exportPdf";
// The command palette's list of commands, and the search over it. A command is something a person can do; most are
// also a menu item or a shortcut, and the palette shows the shortcut so it can be learned.
import { THEMES } from "@/features/color/themes";
import { exportMindMap } from "@/features/interchange/actions";
import type { StringKey } from "@/features/i18n/i18n";
import { startPresentation } from "@/features/presentation/presentation";
import { exportPresentationHtml } from "@/features/presentation/exportHtml";
import { exportViewerHtml } from "@/features/export/exportViewerHtml";
import { updatePreferences } from "@/features/settings/preferences";
import { getCanvasCommands, SHORTCUTS, shortcutHint } from "@/features/shortcuts/keymap";
import type { Api } from "@/rpc/api";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { getExportCommands } from "@/features/export/exportActions";
import { getFileCommands } from "@/features/files/fileCommands";

export interface Command {
  id: string;
  title: string;
  /** The section it is listed under. */
  group: string;
  /** Extra words that find it ("png", "image" for the export commands). */
  keywords?: string;
  /** The shortcut shown beside it, as text ("Ctrl+Shift+E"). */
  keys?: string | null;
  /** False when it does not apply right now (nothing selected, ...): it is listed dimmed and cannot run. */
  enabled?: () => boolean;
  run: () => void;
}

type T = (key: StringKey, vars?: Record<string, string | number>) => string;

/** Runs a registered shortcut's action as if its key was pressed. Returns false when it did not apply. */
export function runShortcut(id: string): boolean {
  const s = SHORTCUTS.find((x) => x.id === id);
  if (!s?.run) return false;
  const e = { key: "", ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, target: document.body };
  return s.run(e) !== false;
}

const hasSelection = () => useUiStore.getState().selection.size > 0;

/** Every command, in the order the palette lists them while the search box is empty. */
export function buildCommands(api: Api, t: T, displayName: string): Command[] {
  const group = {
    file: t("cmd.group.file"),
    edit: t("sc.cat.edit"),
    tools: t("sc.cat.tools"),
    view: t("sc.cat.view"),
    present: t("cmd.group.present"),
    general: t("sc.cat.general"),
  };
  const shortcut = (id: string, title: StringKey, g: string, opts: Partial<Command> = {}): Command => ({
    id,
    title: t(title),
    group: g,
    keys: shortcutHint(id),
    run: () => void runShortcut(id),
    ...opts,
  });
  const canvas = (key: "grid" | "minimap" | "zoomControls") => () =>
    useBoardStore.getState().applySilent((d) => {
      d.canvas[key] = !d.canvas[key];
    });
  const hasMap = () => Object.values(useBoardStore.getState().doc.items).some((i) => i.type === "mindmap");

  return [
    // File
    { id: "file.new", title: t("file.new"), group: group.file, keys: shortcutHint("file.new"), run: () => void getFileCommands()?.requestNew() },
    { id: "file.open", title: t("file.open"), group: group.file, keys: shortcutHint("file.open"), run: () => void getFileCommands()?.open() },
    { id: "file.save", title: t("file.save"), group: group.file, keys: shortcutHint("file.save"), run: () => void getFileCommands()?.save() },
    { id: "file.saveAs", title: t("file.saveAs"), group: group.file, keys: shortcutHint("file.saveAs"), run: () => void getFileCommands()?.saveAs() },
    {
      id: "file.export",
      title: t("cmd.exportImage"),
      group: group.file,
      keywords: "png svg picture image",
      keys: shortcutHint("file.exportPng"),
      run: () => useUiStore.getState().setExportOpen(true),
    },
    { id: "file.copyPng", title: t("file.copyPng"), group: group.file, keys: shortcutHint("file.copyPng"), run: () => void getExportCommands()?.copyNow() },
    { id: "file.import", title: t("file.import"), group: group.file, keywords: "mermaid markdown outline opml freemind", run: () => useUiStore.getState().setImportOpen(true) },
    { id: "file.exportMd", title: t("cmd.exportMd"), group: group.file, keywords: "outline", enabled: hasMap, run: () => void exportMindMap(api, "md", displayName) },
    { id: "file.exportOpml", title: t("cmd.exportOpml"), group: group.file, enabled: hasMap, run: () => void exportMindMap(api, "opml", displayName) },
    { id: "file.exportMm", title: t("cmd.exportMm"), group: group.file, keywords: "freemind", enabled: hasMap, run: () => void exportMindMap(api, "mm", displayName) },
    { id: "file.exportViewer", title: t("cmd.exportViewer"), group: group.file, keywords: "html web page viewer zoom pan minimap", run: () => void exportViewerHtml(api, displayName) },
    { id: "file.share", title: t("cmd.share"), group: group.file, keywords: "publish link online web password email", run: () => useUiStore.getState().setShareOpen(true) },
    { id: "file.exportPdf", title: t("file.exportPdf"), group: group.file, keywords: "pdf slides slideshow", run: () => void exportPresentationPdf(api, displayName) },
    { id: "file.exportPresentation", title: t("cmd.exportPresentation"), group: group.file, keywords: "html slides slideshow", run: () => void exportPresentationHtml(api, displayName) },

    // Present
    {
      id: "present.selection",
      title: t("present.selection"),
      group: group.present,
      keywords: "slideshow slides only selected",
      keys: shortcutHint("view.presentSelection"),
      enabled: hasSelection,
      run: () => void startPresentation(true),
    },
    {
      id: "present.edit",
      title: t("slides.edit"),
      group: group.present,
      keywords: "slides order reorder arrange hide skip sequence",
      run: () => useUiStore.getState().setSlidesPanelOpen(true),
    },
    { id: "present.start", title: t("present.start"), group: group.present, keywords: "slideshow slides fullscreen", keys: shortcutHint("view.present"), run: () => void startPresentation() },

    // Editing
    shortcut("edit.undo", "sc.undo", group.edit),
    shortcut("edit.redo", "sc.redo", group.edit),
    shortcut("edit.duplicate", "sc.duplicate", group.edit, { enabled: hasSelection }),
    shortcut("edit.delete", "sc.delete", group.edit, { enabled: hasSelection }),
    shortcut("edit.group", "sc.group", group.edit, { enabled: hasSelection }),
    shortcut("edit.ungroup", "sc.ungroup", group.edit, { enabled: hasSelection }),
    shortcut("edit.copyStyle", "sc.copyStyle", group.edit, { enabled: hasSelection }),
    shortcut("edit.pasteStyle", "sc.pasteStyle", group.edit, { enabled: hasSelection }),
    shortcut("flow.tidy", "sc.tidy", group.edit, { keywords: "layout arrange align flowchart" }),

    // Tools
    shortcut("tool.select", "tool.select", group.tools),
    shortcut("tool.rectangle", "tool.rectangle", group.tools),
    shortcut("tool.ellipse", "tool.ellipse", group.tools),
    shortcut("tool.diamond", "tool.diamond", group.tools),
    shortcut("tool.connector", "tool.connector", group.tools, { keywords: "arrow line" }),
    shortcut("tool.sticky", "tool.sticky", group.tools, { keywords: "note" }),
    shortcut("tool.text", "tool.text", group.tools),
    shortcut("tool.mindmap", "tool.mindmap", group.tools, { keywords: "map topic" }),

    // View
    {
      id: "view.library",
      title: t("library.title"),
      group: group.view,
      keywords: "components icons AWS Azure Google Cloud UML database",
      run: () => useLibrary.getState().show(),
    },
    {
      id: "view.saveComponent",
      title: t("library.saveSelection"),
      group: group.view,
      enabled: hasSelection,
      run: () => useLibrary.getState().show(true),
    },
    { id: "view.find", title: t("search.title"), group: group.view, keys: shortcutHint("view.find"), run: () => useUiStore.setState({ searchOpen: true }) },
    { id: "view.filter", title: t("filter.title"), group: group.view, keywords: "hide show nodes icon color colour text", run: () => useUiStore.setState({ filterOpen: true }) },
    { id: "view.fit", title: t("sc.zoomFit"), group: group.view, keys: shortcutHint("view.fit"), run: () => getCanvasCommands()?.zoomToFit() },
    { id: "view.fitSelection", title: t("sc.zoomSelection"), group: group.view, keys: shortcutHint("view.fitSelection"), enabled: hasSelection, run: () => getCanvasCommands()?.zoomToSelection() },
    { id: "view.grid", title: t("cmd.toggleGrid"), group: group.view, run: canvas("grid") },
    { id: "view.minimap", title: t("cmd.toggleMinimap"), group: group.view, run: canvas("minimap") },
    { id: "view.zoomControls", title: t("cmd.toggleZoomControls"), group: group.view, run: canvas("zoomControls") },
    {
      id: "view.themeSystem",
      title: t("cmd.theme", { name: t("view.themeSystem") }),
      group: group.view,
      keywords: "dark light mode appearance",
      run: () => void updatePreferences(api, { theme: "system" }).catch(() => undefined),
    },
    ...THEMES.map((x) => ({
      id: `view.theme.${x.id}`,
      title: t("cmd.theme", { name: t(`view.theme.${x.id}` as StringKey) }),
      group: group.view,
      keywords: `${x.mode} mode appearance colour`,
      run: () => void updatePreferences(api, { theme: x.id }).catch(() => undefined),
    })),
    { id: "view.lang.en", title: t("cmd.language", { name: "English" }), group: group.view, run: () => void updatePreferences(api, { language: "en" }).catch(() => undefined) },
    { id: "view.lang.ar", title: t("cmd.language", { name: "العربية" }), group: group.view, run: () => void updatePreferences(api, { language: "ar" }).catch(() => undefined) },

    // General
    { id: "general.shortcuts", title: t("sc.cheatSheet"), group: group.general, keys: "?", keywords: "help keys keyboard cheat sheet", run: () => useUiStore.getState().setShortcutsOpen(true) },
  ];
}

/** Lower-cases and strips accents, so "cafe" finds "Café". */
const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** How well one search word fits: lower is better, null means it does not fit. Whole-word starts beat the middle of a word. */
function fit(word: string, title: string, rest: string): number | null {
  const at = title.indexOf(word);
  if (at === 0) return 0;
  if (at > 0) return title[at - 1] === " " ? 1 : 3;
  if (rest.includes(word)) return 6;
  // Letters in order but not together ("expng" for "export png") still find it, behind real matches.
  let i = 0;
  for (const ch of title) if (ch === word[i]) i++;
  return i === word.length ? 10 : null;
}

/** The commands that match every word of `query`, best first; all of them, in order, for an empty query. */
export function searchCommands(commands: readonly Command[], query: string): Command[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...commands];
  const scored = commands.flatMap((c, index) => {
    const title = norm(c.title);
    const rest = norm(`${c.group} ${c.keywords ?? ""}`);
    let score = 0;
    for (const w of words) {
      const f = fit(w, title, rest);
      if (f === null) return [];
      score += f;
    }
    return [{ c, score, index }];
  });
  return scored.sort((a, b) => a.score - b.score || a.index - b.index).map((s) => s.c);
}
