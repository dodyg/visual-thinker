import { useLibrary } from "@/features/library/library";
import { exportPresentationPdf } from "@/features/presentation/exportPdf";
import { useState } from "react";
import {
  Menubar,
  MenubarCheckboxItem,
  MenubarContent,
  MenubarItem,
  MenubarLabel,
  MenubarMenu,
  MenubarRadioGroup,
  MenubarRadioItem,
  MenubarSeparator,
  MenubarShortcut,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarTrigger,
} from "@/components/ui/menubar";
import { THEMES, type ThemeDef } from "@/features/color/themes";
import { getFileCommands } from "@/features/files/fileCommands";
import { startPresentation } from "@/features/presentation/presentation";
import { exportPresentationHtml } from "@/features/presentation/exportHtml";
import { exportViewerHtml } from "@/features/export/exportViewerHtml";
import { exportMindMap } from "@/features/interchange/actions";
import { useT, type StringKey } from "@/features/i18n/i18n";
import { getCanvasCommands } from "@/features/shortcuts/keymap";
import { updatePreferences } from "@/features/settings/preferences";
import { useApi } from "@/rpc/api";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";

interface RecentItem {
  path: string;
  name: string;
  exists: boolean;
}

function ThemeSwatch({ def }: { def: ThemeDef }) {
  return (
    <span
      aria-hidden
      className="inline-block size-3.5 rounded-full border border-black/20"
      style={{ background: `linear-gradient(135deg, ${def.canvas} 50%, ${def.accent || def.text} 50%)` }}
    />
  );
}

/** The menu bar: File, View (what the canvas looks like), Present, Tools and Help. */
export function MainMenu() {
  const t = useT();
  const api = useApi();
  const displayName = useUiStore((s) => s.displayName);
  const grid = useBoardStore((s) => s.doc.canvas.grid);
  const minimap = useBoardStore((s) => s.doc.canvas.minimap);
  const zoomControls = useBoardStore((s) => s.doc.canvas.zoomControls);
  const theme = useUiStore((s) => s.themeSetting);
  const language = useUiStore((s) => s.language);
  const agentAccess = useUiStore((s) => s.agentAccess);
  const [recent, setRecent] = useState<RecentItem[]>([]);

  const loadRecent = (open: boolean) => {
    if (!open) return;
    api.board
      .listRecent({})
      .then((r) => setRecent(r.items.map(({ path, name, exists }) => ({ path, name, exists }))))
      .catch(() => setRecent([]));
  };

  const setCanvas = (key: "grid" | "minimap" | "zoomControls", value: boolean) =>
    useBoardStore.getState().applySilent((d) => {
      d.canvas[key] = value;
    });

  const preference = (patch: Parameters<typeof updatePreferences>[1]) => () =>
    void updatePreferences(api, patch).catch(() => undefined);

  return (
    <Menubar className="w-fit" data-testid="main-menu">
      <MenubarMenu>
        <MenubarTrigger data-testid="menu-file">{t("menu.file")}</MenubarTrigger>
        <MenubarContent>
          <MenubarItem onSelect={() => void getFileCommands()?.requestNew()} data-testid="menu-new">
            {t("file.new")}
            <MenubarShortcut>Ctrl+N</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onSelect={() => void getFileCommands()?.open()} data-testid="menu-open">
            {t("file.open")}
            <MenubarShortcut>Ctrl+O</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onSelect={() => void getFileCommands()?.save()} data-testid="menu-save">
            {t("file.save")}
            <MenubarShortcut>Ctrl+S</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onSelect={() => void getFileCommands()?.saveAs()} data-testid="menu-save-as">
            {t("file.saveAs")}
            <MenubarShortcut>Ctrl+Shift+S</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem onSelect={() => useUiStore.getState().setImportOpen(true)} data-testid="menu-import">
            {t("file.import")}
          </MenubarItem>
          <MenubarItem onSelect={() => useUiStore.getState().setExportOpen(true)} data-testid="menu-export">
            {t("file.exportPng")}
            <MenubarShortcut>Ctrl+Shift+E</MenubarShortcut>
          </MenubarItem>
          <MenubarSub>
            <MenubarSubTrigger data-testid="menu-export-map">{t("file.exportMap")}</MenubarSubTrigger>
            <MenubarSubContent>
              <MenubarItem onSelect={() => void exportMindMap(api, "md", displayName)} data-testid="menu-export-md">
                {t("file.exportMarkdown")}
              </MenubarItem>
              <MenubarItem onSelect={() => void exportMindMap(api, "opml", displayName)} data-testid="menu-export-opml">
                OPML
              </MenubarItem>
              <MenubarItem onSelect={() => void exportMindMap(api, "mm", displayName)} data-testid="menu-export-mm">
                FreeMind
              </MenubarItem>
            </MenubarSubContent>
          </MenubarSub>
          <MenubarItem onSelect={() => void exportViewerHtml(api, displayName)} data-testid="menu-export-viewer">
            {t("file.exportViewer")}
          </MenubarItem>
          <MenubarItem onSelect={() => useUiStore.getState().setShareOpen(true)} data-testid="menu-share">
            {t("file.share")}
          </MenubarItem>
          <MenubarItem
            onSelect={() => void exportPresentationHtml(api, displayName)}
            data-testid="menu-export-presentation"
          >
            {t("file.exportPresentation")}
          </MenubarItem>
          <MenubarItem onSelect={() => void exportPresentationPdf(api, displayName)} data-testid="menu-export-pdf">
            {t("file.exportPdf")}
          </MenubarItem>
          <MenubarSeparator />
          <MenubarSub onOpenChange={loadRecent}>
            <MenubarSubTrigger data-testid="menu-recent">{t("file.recent")}</MenubarSubTrigger>
            <MenubarSubContent>
              {recent.length === 0 && <MenubarItem disabled>{t("file.noRecent")}</MenubarItem>}
              {recent.map((r) => (
                <MenubarItem
                  key={r.path}
                  disabled={!r.exists}
                  title={r.path}
                  onSelect={() => void getFileCommands()?.open(r.path)}
                >
                  {r.name}
                  {!r.exists && <MenubarShortcut>{t("file.missing")}</MenubarShortcut>}
                </MenubarItem>
              ))}
            </MenubarSubContent>
          </MenubarSub>
          <MenubarSeparator />
          <MenubarItem onSelect={() => void api.app.exit({}).catch(() => undefined)} data-testid="menu-exit">
            {t("file.exit")}
            <MenubarShortcut>Alt+F4</MenubarShortcut>
          </MenubarItem>
        </MenubarContent>
      </MenubarMenu>
      <MenubarMenu>
        <MenubarTrigger data-testid="menu-view">{t("menu.view")}</MenubarTrigger>
        <MenubarContent>
          <MenubarCheckboxItem checked={grid} onCheckedChange={(v) => setCanvas("grid", v)}>
            {t("view.grid")}
          </MenubarCheckboxItem>
          <MenubarCheckboxItem checked={minimap} onCheckedChange={(v) => setCanvas("minimap", v)}>
            {t("view.minimap")}
          </MenubarCheckboxItem>
          <MenubarCheckboxItem checked={zoomControls} onCheckedChange={(v) => setCanvas("zoomControls", v)}>
            {t("view.zoomControls")}
          </MenubarCheckboxItem>
          <MenubarSeparator />
          <MenubarItem onSelect={() => getCanvasCommands()?.zoomToFit()}>
            {t("view.zoomFit")}
            <MenubarShortcut>Shift+1</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onSelect={() => getCanvasCommands()?.zoomToSelection()}>
            {t("view.zoomSelection")}
            <MenubarShortcut>Shift+2</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem onSelect={() => useUiStore.getState().setBackgroundOpen(true)} data-testid="menu-background">
            {t("view.background")}
          </MenubarItem>
          <MenubarSub>
            <MenubarSubTrigger>{t("view.theme")}</MenubarSubTrigger>
            <MenubarSubContent>
              <MenubarRadioGroup value={theme}>
                <MenubarRadioItem value="system" onSelect={preference({ theme: "system" })}>
                  {t("view.themeSystem")}
                </MenubarRadioItem>
                <MenubarSeparator />
                <MenubarLabel>{t("view.themeLightGroup")}</MenubarLabel>
                {THEMES.filter((x) => x.mode === "light").map((x) => (
                  <MenubarRadioItem key={x.id} value={x.id} onSelect={preference({ theme: x.id })}>
                    <ThemeSwatch def={x} />
                    {t(`view.theme.${x.id}` as StringKey)}
                  </MenubarRadioItem>
                ))}
                <MenubarSeparator />
                <MenubarLabel>{t("view.themeDarkGroup")}</MenubarLabel>
                {THEMES.filter((x) => x.mode === "dark").map((x) => (
                  <MenubarRadioItem key={x.id} value={x.id} onSelect={preference({ theme: x.id })}>
                    <ThemeSwatch def={x} />
                    {t(`view.theme.${x.id}` as StringKey)}
                  </MenubarRadioItem>
                ))}
              </MenubarRadioGroup>
            </MenubarSubContent>
          </MenubarSub>
          <MenubarSub>
            <MenubarSubTrigger>{t("view.language")}</MenubarSubTrigger>
            <MenubarSubContent>
              <MenubarRadioGroup value={language}>
                <MenubarRadioItem value="en" onSelect={preference({ language: "en" })}>
                  English
                </MenubarRadioItem>
                <MenubarRadioItem value="ar" onSelect={preference({ language: "ar" })}>
                  العربية
                </MenubarRadioItem>
              </MenubarRadioGroup>
            </MenubarSubContent>
          </MenubarSub>
        </MenubarContent>
      </MenubarMenu>
      <MenubarMenu>
        <MenubarTrigger data-testid="menu-slideshow">{t("menu.present")}</MenubarTrigger>
        <MenubarContent>
          <MenubarItem onSelect={() => void startPresentation()} data-testid="menu-present">
            {t("present.start")}
            <MenubarShortcut>F5</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onSelect={() => void startPresentation(true)} data-testid="menu-present-selection">
            {t("present.selection")}
            <MenubarShortcut>Shift+F5</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem onSelect={() => useUiStore.getState().setSlidesPanelOpen(true)} data-testid="menu-slides">
            {t("slides.edit")}
          </MenubarItem>
        </MenubarContent>
      </MenubarMenu>
      <MenubarMenu>
        <MenubarTrigger data-testid="menu-tools">{t("menu.tools")}</MenubarTrigger>
        <MenubarContent>
          <MenubarItem onSelect={() => useUiStore.setState({ searchOpen: true })}>
            {t("search.title")}
            <MenubarShortcut>Ctrl+F</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onSelect={() => useUiStore.setState({ filterOpen: true })} data-testid="menu-filter">
            {t("filter.title")}
          </MenubarItem>
          <MenubarItem onSelect={() => useUiStore.getState().setCommandPaletteOpen(true)} data-testid="menu-palette">
            {t("menu.palette")}
            <MenubarShortcut>Ctrl+K</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem onSelect={() => useLibrary.getState().show()} data-testid="menu-library">
            {t("library.title")}
          </MenubarItem>
          <MenubarSeparator />
          <MenubarCheckboxItem
            checked={agentAccess}
            onCheckedChange={(v) => void updatePreferences(api, { agentAccess: v }).catch(() => undefined)}
            data-testid="menu-agent-access"
          >
            {t("view.agentAccess")}
          </MenubarCheckboxItem>
        </MenubarContent>
      </MenubarMenu>
      <MenubarMenu>
        <MenubarTrigger data-testid="menu-help">{t("menu.help")}</MenubarTrigger>
        <MenubarContent>
          <MenubarItem onSelect={() => useUiStore.getState().setShortcutsOpen(true)}>{t("sc.cheatSheet")}</MenubarItem>
          <MenubarItem onSelect={() => useUiStore.getState().setAboutOpen(true)} data-testid="menu-about">
            {t("help.about")}
          </MenubarItem>
        </MenubarContent>
      </MenubarMenu>
    </Menubar>
  );
}
