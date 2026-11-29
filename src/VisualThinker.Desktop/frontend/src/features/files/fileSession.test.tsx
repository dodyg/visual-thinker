import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { emptyBoardDoc, emptyDocState } from "@/model/defaults";
import { newId } from "@/model/ids";
import type { ShapeItem } from "@/model/types";
import type { Api } from "@/rpc/api";
import { stubState } from "@/rpc/browserStub";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { addShape } from "@/store/actions/items";
import { getFileCommands } from "./fileCommands";
import { useAutosave, viewportOnly } from "./useAutosave";

const ok = <T,>(v: T) => Promise.resolve(v);

interface Calls {
  autosaves: { revision: number; boardJson: string }[];
  saves: string[];
  states: { dirty: boolean; title: string }[];
}

function fakeApi(calls: Calls, files: Record<string, string> = {}): Api {
  return {
    board: {
      getStartupBoard: () =>
        ok({
          status: "ok",
          board: {
            boardId: "b-new",
            path: null,
            displayName: "Untitled",
            boardJson: "",
            assets: [],
            readOnlyUntilEdit: false,
          },
          error: null,
        }),
      openBoard: (r: { path: string | null }) => {
        const json = files[r.path ?? ""];
        if (json === undefined) return ok({ status: "canceled", board: null, error: null });
        return ok({
          status: "ok",
          board: {
            boardId: "b-open",
            path: r.path,
            displayName: "plan",
            boardJson: json,
            assets: [],
            readOnlyUntilEdit: true,
          },
          error: null,
        });
      },
      saveBoard: (r: { boardJson: string }) => {
        calls.saves.push(r.boardJson);
        return ok({ status: "ok", path: "C:/x/saved.board", error: null });
      },
      saveBoardAs: (r: { boardJson: string }) => {
        calls.saves.push(r.boardJson);
        return ok({ status: "ok", path: "C:/x/as.board", error: null });
      },
      autosave: (r: { revision: number; boardJson: string }) => {
        calls.autosaves.push(r);
        return ok({ status: "ok", target: "recovery", error: null });
      },
      reportState: (r: { dirty: boolean; title: string }) => {
        calls.states.push(r);
        return ok({});
      },
      listRecent: () => ok({ items: [] }),
    },
    settings: {
      getSettings: () => ok({ settings: { ...stubState.settings } }),
      setSettings: (r: { settings: typeof stubState.settings }) => ok({ settings: r.settings }),
    },
    app: { log: () => ok({}), openLink: () => ok({ status: "ok" }), exit: () => ok({}) },
  } as unknown as Api;
}

let calls: Calls;
beforeEach(() => {
  vi.useFakeTimers();
  calls = { autosaves: [], saves: [], states: [] };
  useBoardStore.getState().load(emptyDocState());
  useUiStore.setState({
    boardId: null,
    filePath: null,
    displayName: "Untitled",
    dirty: false,
    readOnlyUntilEdit: false,
  });
});
afterEach(() => vi.useRealTimers());

const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));

async function mount(api: Api) {
  const view = renderHook(() => useAutosave(api));
  await settle();
  return view;
}

test("startup loads an untitled default board", async () => {
  await mount(fakeApi(calls));
  expect(useUiStore.getState().boardId).toBe("b-new");
  expect(useUiStore.getState().dirty).toBe(false);
  expect(useBoardStore.getState().doc.order).toEqual([]);
});

test("editing marks the board dirty, reports it, and autosaves once 2 s after the last edit", async () => {
  await mount(fakeApi(calls));
  act(() => void addShape("rectangle", 0, 0));
  act(() => void addShape("ellipse", 100, 0));
  await settle();
  expect(useUiStore.getState().dirty).toBe(true);
  expect(calls.states.at(-1)).toEqual({ boardId: "b-new", dirty: true, title: "Untitled" });
  await act(async () => void (await vi.advanceTimersByTimeAsync(1999)));
  expect(calls.autosaves).toHaveLength(0);
  await act(async () => void (await vi.advanceTimersByTimeAsync(1)));
  expect(calls.autosaves).toHaveLength(1);
  expect(useUiStore.getState().dirty).toBe(false);
  expect(calls.states.at(-1)?.dirty).toBe(false);
});

test("panning does not make the board dirty and an opened file stays read-only until the first edit", async () => {
  const json = JSON.stringify(emptyBoardDoc("VisualThinker", "0.1.0"));
  await mount(fakeApi(calls, { "C:/a/plan.board": json }));
  await act(() => getFileCommands()!.open("C:/a/plan.board"));
  expect(useUiStore.getState()).toMatchObject({
    boardId: "b-open",
    displayName: "plan",
    readOnlyUntilEdit: true,
  });

  act(() =>
    useBoardStore.getState().applySilent((d) => void (d.canvas.viewport = { x: 50, y: 50, zoom: 2 })),
  );
  await act(async () => void (await vi.advanceTimersByTimeAsync(5000)));
  expect(useUiStore.getState().dirty).toBe(false);
  expect(useUiStore.getState().readOnlyUntilEdit).toBe(true);
  expect(calls.autosaves).toHaveLength(0);

  act(() => void addShape("rectangle", 0, 0));
  expect(useUiStore.getState().readOnlyUntilEdit).toBe(false);
  await act(async () => void (await vi.advanceTimersByTimeAsync(2000)));
  expect(calls.autosaves).toHaveLength(1);
});

test("a canceled open leaves the current board alone", async () => {
  await mount(fakeApi(calls));
  await act(() => getFileCommands()!.open());
  expect(useUiStore.getState().boardId).toBe("b-new");
});

test("save writes the document, takes the new name and clears dirty", async () => {
  await mount(fakeApi(calls));
  act(() => void addShape("rectangle", 0, 0));
  await act(() => getFileCommands()!.save());
  expect(calls.saves).toHaveLength(1);
  expect(JSON.parse(calls.saves[0]!).items).toHaveLength(1);
  expect(useUiStore.getState()).toMatchObject({
    filePath: "C:/x/saved.board",
    displayName: "saved",
    dirty: false,
  });
  await act(async () => void (await vi.advanceTimersByTimeAsync(5000)));
  expect(calls.autosaves).toHaveLength(0);
});

test("opening a board flushes unsaved changes of the current one first", async () => {
  const json = JSON.stringify(emptyBoardDoc("VisualThinker", "0.1.0"));
  await mount(fakeApi(calls, { "C:/a/plan.board": json }));
  act(() => void addShape("rectangle", 0, 0));
  await act(() => getFileCommands()!.open("C:/a/plan.board"));
  expect(calls.autosaves).toHaveLength(1);
  expect(useBoardStore.getState().doc.order).toEqual([]);
});

test("viewportOnly ignores the viewport and nothing else", () => {
  const a = emptyDocState();
  const moved = { ...a, canvas: { ...a.canvas, viewport: { x: 1, y: 2, zoom: 3 } } };
  expect(viewportOnly(a, moved)).toBe(true);
  expect(viewportOnly(a, { ...a, canvas: { ...a.canvas, grid: !a.canvas.grid } })).toBe(false);
  const item = { id: newId() } as unknown as ShapeItem;
  expect(viewportOnly(a, { ...a, items: { [item.id]: item } })).toBe(false);
});
