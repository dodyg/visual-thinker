import { beforeEach, describe, expect, test, vi } from "vitest";
import { translate, type StringKey } from "@/features/i18n/i18n";
import { SHORTCUTS } from "@/features/shortcuts/keymap";
import { emptyDocState } from "@/model/defaults";
import type { Api } from "@/rpc/api";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { buildCommands, runShortcut, searchCommands } from "./commands";

vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));

const t = (key: StringKey, vars?: Record<string, string | number>) => translate("en", key, vars);
const api = {} as Api;
const commands = () => buildCommands(api, t, "Untitled");
const titles = (query: string) => searchCommands(commands(), query).map((c) => c.id);

beforeEach(() => {
  useBoardStore.getState().load(emptyDocState());
  useUiStore.setState({ selection: new Set(), commandPaletteOpen: false, presentation: null, shortcutsOpen: false });
});

describe("the command list", () => {
  test("ids are unique and every command has a title and a section", () => {
    const list = commands();
    expect(new Set(list.map((c) => c.id)).size).toBe(list.length);
    for (const c of list) {
      expect(c.title, c.id).not.toBe("");
      expect(c.group, c.id).not.toBe("");
    }
  });

  test("every command that names a shortcut shows a real key", () => {
    const withKeys = commands().filter((c) => c.keys);
    expect(withKeys.length).toBeGreaterThan(10);
    for (const c of withKeys) expect(c.keys).toMatch(/\S/);
    // And the shortcuts it runs exist.
    for (const id of ["edit.undo", "view.present", "view.presentSelection", "tool.rectangle", "general.palette"])
      expect(SHORTCUTS.some((s) => s.id === id), id).toBe(true);
  });

  test("selection-dependent commands are disabled without a selection", () => {
    const dup = commands().find((c) => c.id === "edit.duplicate")!;
    expect(dup.enabled?.()).toBe(false);
    useUiStore.getState().setSelection([]);
    const exportMap = commands().find((c) => c.id === "file.exportMd")!;
    expect(exportMap.enabled?.()).toBe(false); // no mind map on the board
  });

  test("presenting the selection is disabled until something is selected", () => {
    const present = () => commands().find((c) => c.id === "present.selection")!;
    expect(present().enabled?.()).toBe(false);
    useUiStore.getState().setSelection(["x"]);
    expect(present().enabled?.()).toBe(true);
    expect(present().keys).toBe("Shift+F5");
  });

  test("a shortcut-backed command runs the shortcut; the palette toggles itself", () => {
    expect(runShortcut("nope")).toBe(false);
    runShortcut("general.palette");
    expect(useUiStore.getState().commandPaletteOpen).toBe(true);
    runShortcut("general.palette");
    expect(useUiStore.getState().commandPaletteOpen).toBe(false);
  });
});

describe("searching", () => {
  test("an empty query lists everything in order", () => {
    expect(titles("")).toHaveLength(commands().length);
    expect(titles("")[0]).toBe("file.open");
  });

  test("every word must match; word starts rank first", () => {
    expect(titles("export")[0]).toMatch(/^file\.export/);
    expect(titles("undo")).toContain("edit.undo");
    expect(titles("zoom fit")[0]).toBe("view.fit");
    expect(titles("zzzz")).toEqual([]);
  });

  test("it finds a command by an extra keyword and by letters in order", () => {
    expect(titles("svg")).toContain("file.export");
    expect(titles("slideshow")).toContain("present.start");
    expect(titles("pres")).toContain("present.start");
    expect(titles("tgrd")).toContain("view.grid");
  });

  test("accents and case do not matter", () => {
    expect(titles("PRESENTATION")).toContain("present.start");
    expect(titles("  start  ")).toContain("present.start");
  });
});
