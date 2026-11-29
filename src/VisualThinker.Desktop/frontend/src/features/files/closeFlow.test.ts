import { beforeEach, expect, test, vi } from "vitest";
import { useUiStore } from "@/store/uiStore";
import { handleFlushRequested } from "./closeFlow";

beforeEach(() => useUiStore.setState({ boardId: "b1", filePath: null }));

const make = () => {
  const order: string[] = [];
  return {
    order,
    api: { flushed: vi.fn(async (r: { boardId: string; ok: boolean }) => (order.push(`flushed:${r.ok}`), {})) },
    autosaver: { flush: vi.fn(async () => void order.push("flush")) },
    commands: { save: vi.fn(async () => void order.push("save")) },
  };
};

test("flush writes pending autosave, then answers ok", async () => {
  const m = make();
  await handleFlushRequested(m.api, m.commands, m.autosaver, { boardId: "b1", action: "flush" });
  expect(m.order).toEqual(["flush", "flushed:true"]);
  expect(m.commands.save).not.toHaveBeenCalled();
});

test("save of an untitled board that gets a file answers ok; a canceled dialog answers not ok", async () => {
  const done = make();
  done.commands.save = vi.fn(async () => {
    useUiStore.setState({ filePath: "C:/x/a.board" });
  });
  await handleFlushRequested(done.api, done.commands, done.autosaver, { boardId: "b1", action: "save" });
  expect(done.api.flushed).toHaveBeenCalledWith({ boardId: "b1", ok: true });

  useUiStore.setState({ filePath: null });
  const canceled = make();
  await handleFlushRequested(canceled.api, canceled.commands, canceled.autosaver, { boardId: "b1", action: "save" });
  expect(canceled.api.flushed).toHaveBeenCalledWith({ boardId: "b1", ok: false });
});

test("a failing flush still answers (ok for a flush so the window can close, not ok for a save)", async () => {
  const f = make();
  f.autosaver.flush = vi.fn(async () => {
    throw new Error("disk full");
  });
  await handleFlushRequested(f.api, f.commands, f.autosaver, { boardId: "b1", action: "flush" });
  expect(f.api.flushed).toHaveBeenCalledWith({ boardId: "b1", ok: true });
  await handleFlushRequested(f.api, f.commands, f.autosaver, { boardId: "b1", action: "save" });
  expect(f.api.flushed).toHaveBeenLastCalledWith({ boardId: "b1", ok: false });
});

test("a request for another board is ignored", async () => {
  const m = make();
  await handleFlushRequested(m.api, m.commands, m.autosaver, { boardId: "old", action: "flush" });
  expect(m.order).toEqual([]);
});
