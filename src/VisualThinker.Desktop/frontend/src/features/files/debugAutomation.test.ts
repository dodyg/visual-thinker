import { beforeEach, expect, test, vi } from "vitest";
import { emptyDocState } from "@/model/defaults";
import type { Api } from "@/rpc/api";
import { useBoardStore } from "@/store/boardStore";
import { applyDebugEdits } from "./debugAutomation";

beforeEach(() => useBoardStore.getState().load(emptyDocState()));

test("does nothing when the debug service is absent or requests no edits", async () => {
  const log = vi.fn();
  await applyDebugEdits({ app: { log } } as unknown as Api);
  await applyDebugEdits({ app: { log }, debug: { getEdits: async () => ({ shapes: 0, label: "KillTest" }) } } as unknown as Api);
  expect(useBoardStore.getState().revision).toBe(0);
  expect(log).not.toHaveBeenCalled();
});

test("applies and logs the requested labelled shapes in one edit", async () => {
  const log = vi.fn().mockResolvedValue({});
  const getEdits = vi.fn().mockResolvedValue({ shapes: 3, label: "KillTest" });
  await applyDebugEdits({ app: { log }, debug: { getEdits } } as unknown as Api);
  const { doc, revision } = useBoardStore.getState();
  expect(getEdits).toHaveBeenCalledWith({});
  expect(revision).toBe(1);
  expect(doc.order).toHaveLength(3);
  expect(doc.order.map((id) => doc.items[id]?.type === "shape" && doc.items[id].label)).toEqual([
    [{ t: "KillTest 1" }],
    [{ t: "KillTest 2" }],
    [{ t: "KillTest 3" }],
  ]);
  expect(log).toHaveBeenCalledWith({ level: "info", message: "debug edits applied 3" });
});
