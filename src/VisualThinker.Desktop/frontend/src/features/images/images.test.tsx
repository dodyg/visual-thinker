import { beforeEach, describe, expect, test, vi } from "vitest";
import { defaultExportOptions } from "@/features/export/exportOptions";
import { toSvg } from "@/features/export/toSvg";
import { assetDataUri, clearAssets } from "@/features/files/assets";
import type { Measurer } from "@/geometry/text";
import { emptyDocState } from "@/model/defaults";
import type { Api } from "@/rpc/api";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { toFlowNodes } from "@/store/flowAdapter";
import { initialSize, importImageBlob, INITIAL_MAX_SIDE } from "./importImage";

const fake: Measurer = { width: (text, f) => [...text].length * f.sizePx * 0.6 };
// A real 1 x 1 PNG.
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";

const apiReturning = (reply: unknown): Api =>
  ({ board: { importImage: vi.fn().mockResolvedValue(reply) } }) as unknown as Api;

beforeEach(() => {
  clearAssets();
  useBoardStore.getState().load(emptyDocState());
  useUiStore.setState({ boardId: "b".repeat(32), selection: new Set(), language: "en" });
  globalThis.URL.createObjectURL ??= (() => "blob:test") as typeof URL.createObjectURL;
  globalThis.URL.revokeObjectURL ??= (() => undefined) as typeof URL.revokeObjectURL;
});

describe("initialSize", () => {
  test("keeps the natural size up to 480 px and shrinks larger images proportionally", () => {
    expect(initialSize(200, 100)).toEqual({ w: 200, h: 100 });
    expect(initialSize(4096, 2048)).toEqual({ w: INITIAL_MAX_SIDE, h: 240 });
    expect(initialSize(100, 1000)).toEqual({ w: 48, h: 480 });
    expect(initialSize(1, 1)).toEqual({ w: 1, h: 1 });
  });
});

describe("importImageBlob", () => {
  const ok = { status: "ok", asset: { id: "asset-abc123", w: 800, h: 400, pngBase64: PNG }, error: null };

  test("adds an image item centred on the point, records the asset, selects it: one undo step", async () => {
    const api = apiReturning(ok);
    const id = await importImageBlob(new Blob(["x"], { type: "image/jpeg" }), { x: 500, y: 300 }, api);
    const doc = useBoardStore.getState().doc;
    const item = doc.items[id!]!;
    expect(item.type).toBe("image");
    if (item.type !== "image") return;
    expect([item.w, item.h]).toEqual([480, 240]); // shrunk to 480 on the long side
    expect([item.x + item.w / 2, item.y + item.h / 2]).toEqual([500, 300]);
    expect(item.assetId).toBe("asset-abc123");
    expect(doc.assets["asset-abc123"]).toEqual({
      id: "asset-abc123",
      file: "assets/asset-abc123.png",
      w: 800,
      h: 400,
    });
    expect([...useUiStore.getState().selection]).toEqual([id]);
    expect(assetDataUri("asset-abc123")).toBe(`data:image/png;base64,${PNG}`);
    const send = (api.board.importImage as ReturnType<typeof vi.fn>).mock.calls[0]![0];
    expect(send.boardId).toBe("b".repeat(32));
    expect(send.mimeType).toBe("image/jpeg");
    useBoardStore.getState().undo();
    expect(Object.keys(useBoardStore.getState().doc.items)).toHaveLength(0);
    expect(Object.keys(useBoardStore.getState().doc.assets)).toHaveLength(0);
  });

  test("a refused image adds nothing", async () => {
    const api = apiReturning({
      status: "error",
      asset: null,
      error: { code: "image:too_large", message: "x" },
    });
    expect(await importImageBlob(new Blob(["x"]), { x: 0, y: 0 }, api)).toBeNull();
    expect(Object.keys(useBoardStore.getState().doc.items)).toHaveLength(0);
  });

  test("a host failure adds nothing and does not throw", async () => {
    const api = { board: { importImage: vi.fn().mockRejectedValue(new Error("boom")) } } as unknown as Api;
    expect(await importImageBlob(new Blob(["x"]), { x: 0, y: 0 }, api)).toBeNull();
  });

  test("with no board open nothing is sent", async () => {
    useUiStore.setState({ boardId: null });
    const api = apiReturning(ok);
    expect(await importImageBlob(new Blob(["x"]), { x: 0, y: 0 }, api)).toBeNull();
    expect(api.board.importImage).not.toHaveBeenCalled();
  });
});

describe("images on the canvas and in export", () => {
  test("an image is a node at its position and size", async () => {
    const api = apiReturning({
      status: "ok",
      asset: { id: "asset-abc123", w: 100, h: 50, pngBase64: PNG },
      error: null,
    });
    const id = (await importImageBlob(new Blob(["x"]), { x: 200, y: 200 }, api))!;
    const node = toFlowNodes(useBoardStore.getState().doc, new Set()).find((n) => n.id === id)!;
    expect(node.type).toBe("image");
    expect([node.width, node.height]).toEqual([100, 50]);
  });

  test("export embeds the pixels as a data URI and keeps the item box", async () => {
    const api = apiReturning({
      status: "ok",
      asset: { id: "asset-abc123", w: 100, h: 50, pngBase64: PNG },
      error: null,
    });
    await importImageBlob(new Blob(["x"]), { x: 200, y: 200 }, api);
    const res = toSvg({
      doc: useBoardStore.getState().doc,
      options: { ...defaultExportOptions(false, "light"), scope: "board", padding: 0 },
      selection: new Set(),
      measurer: fake,
      imageHref: assetDataUri,
    })!;
    expect(res.svg).toContain(`href="data:image/png;base64,${PNG}"`);
    expect(res.svg).toContain('preserveAspectRatio="none"');
    expect([res.width, res.height]).toEqual([100, 50]);
  });

  test("an image whose pixels are missing exports as a plain box rather than failing", async () => {
    const api = apiReturning({
      status: "ok",
      asset: { id: "asset-abc123", w: 100, h: 50, pngBase64: PNG },
      error: null,
    });
    await importImageBlob(new Blob(["x"]), { x: 200, y: 200 }, api);
    const res = toSvg({
      doc: useBoardStore.getState().doc,
      options: { ...defaultExportOptions(false, "light"), scope: "board" },
      selection: new Set(),
      measurer: fake,
    })!;
    expect(res.svg).not.toContain("<image");
    expect(res.svg).toContain("<rect");
  });
});
