import { DEFAULT_SIZES, defaultShapeStyleFor } from "@/model/defaults";
import { newId } from "@/model/ids";
import type { Api } from "@/rpc/api";
import { useBoardStore } from "@/store/boardStore";

export async function applyDebugEdits(api: Api): Promise<void> {
  if (!api.debug) return;
  const { shapes, label } = await api.debug.getEdits({});
  if (shapes <= 0) return;

  useBoardStore.getState().apply("Debug edits", (doc) => {
    for (let i = 0; i < shapes; i++) {
      const id = newId();
      doc.items[id] = {
        id,
        type: "shape",
        kind: "rectangle",
        x: (i % 20) * 200,
        y: Math.floor(i / 20) * 120,
        ...DEFAULT_SIZES.rectangle,
        style: defaultShapeStyleFor("rectangle"),
        label: [{ t: `${label} ${i + 1}` }],
        autoGrow: true,
      };
      doc.order.push(id);
    }
  });
  await api.app.log({ level: "info", message: `debug edits applied ${shapes}` });
}
