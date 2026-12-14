import { getMeasurer } from "@/canvas/measurer";
import { extractFragment, type Fragment } from "@/features/clipboard/clipboard";
import { visibleRect } from "@/features/export/exportActions";
import { defaultExportOptions } from "@/features/export/exportOptions";
import { toSvg } from "@/features/export/toSvg";
import { assetDataUri, addAsset } from "@/features/files/assets";
import { itemBounds, unionRects, intersects } from "@/geometry/bounds";
import { emptyDocState } from "@/model/defaults";
import { newId } from "@/model/ids";
import type { Api } from "@/rpc/api";
import { insertFragment } from "@/store/actions/clipboard";
import { expandSelection } from "@/store/actions/groups";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import type { Entry } from "./catalog";

export function capture(name: string, collection: string): Entry {
  const { doc } = useBoardStore.getState();
  const { selection, enteredGroup } = useUiStore.getState();
  const fragment = extractFragment(doc, expandSelection(doc, selection, enteredGroup));
  if (!fragment.items.length || !name.trim()) throw new Error("Empty selection or name");
  const images: Record<string, string> = {};
  for (const item of fragment.items) {
    if (item.type !== "image") continue;
    const bytes = assetDataUri(item.assetId)?.split(",")[1];
    if (!bytes) throw new Error("Missing asset");
    images[item.assetId] = bytes;
  }
  // A multi-item component should move as one without flattening any existing nested groups.
  const roots = fragment.groups.filter((g) => !g.parentId);
  const loose = fragment.items.filter((i) => i.type !== "connector" && !i.groupId);
  if (roots.length + loose.length > 1) {
    const id = newId();
    for (const g of roots) g.parentId = id;
    for (const i of loose) i.groupId = id;
    fragment.groups.push({ id });
  }
  return {
    id: "custom-" + newId(),
    category: "custom",
    name: name.trim(),
    collection: collection.trim(),
    keywords: "",
    fragment,
    images,
  };
}

function asDocument(fragment: Fragment) {
  const doc = emptyDocState();
  for (const item of fragment.items) {
    doc.items[item.id] = item;
    doc.order.push(item.id);
  }
  return doc;
}

export function thumbnail(entry: Entry, theme: "light" | "dark") {
  const result = toSvg({
    doc: asDocument(entry.fragment),
    selection: new Set(),
    measurer: getMeasurer(),
    options: { ...defaultExportOptions(false, theme), padding: 0, background: "transparent", grid: false },
    imageHref: (id) => (entry.images?.[id] ? "data:image/png;base64," + entry.images[id] : undefined),
  });
  return result ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(result.svg) : undefined;
}

export type Point = { x: number; y: number };

// Clicks look for free space in the visible area. Drops always follow the pointer.
function placement(w: number, h: number, panelWidth: number): Point {
  const { doc } = useBoardStore.getState();
  const view = visibleRect();
  if (!view) return { x: 0, y: 0 };
  const width = Math.max(0, view.w - panelWidth / doc.canvas.viewport.zoom);
  const x = view.x + width / 2,
    y = view.y + view.h / 2;
  const occupied = Object.values(doc.items).flatMap((i) =>
    i.type === "connector" ? [] : (itemBounds(i, doc, getMeasurer()) ?? []),
  );
  for (let radius = 0; radius <= 6; radius++) {
    for (let row = -radius; row <= radius; row++)
      for (let col = -radius; col <= radius; col++) {
        if (Math.max(Math.abs(row), Math.abs(col)) !== radius) continue;
        const cx = x + col * (w + 24),
          cy = y + row * (h + 24);
        if (Math.abs(cx - x) + w / 2 > width / 2 || Math.abs(cy - y) + h / 2 > view.h / 2) continue;
        if (
          !occupied.some((o) => intersects(o, { x: cx - w / 2 - 8, y: cy - h / 2 - 8, w: w + 16, h: h + 16 }))
        )
          return { x: cx, y: cy };
      }
  }
  return { x, y };
}

export async function place(entry: Entry, api: Api, at?: Point, panelWidth = 0) {
  const ui = useUiStore.getState();
  const boardId = ui.boardId;
  const fragment = structuredClone(entry.fragment);
  const doc = asDocument(fragment);
  const box = unionRects(fragment.items.flatMap((i) => itemBounds(i, doc, getMeasurer()) ?? []));
  if (!box) throw new Error("Empty component");
  // The host owns image assets. Import each distinct PNG into the destination session before the undo step.
  const assets = new Map<string, string>();
  fragment.assets = [];
  for (const item of fragment.items) {
    if (item.type !== "image") continue;
    let id = assets.get(item.assetId);
    if (!id) {
      const dataBase64 = entry.images?.[item.assetId];
      if (!dataBase64 || !boardId) throw new Error("Missing image");
      const res = await api.board.importImage({ boardId, dataBase64, mimeType: "image/png" });
      if (res.status !== "ok" || !res.asset || useUiStore.getState().boardId !== boardId)
        throw new Error("Import failed");
      const { w, h, pngBase64 } = res.asset;
      id = res.asset.id;
      assets.set(item.assetId, id);
      addAsset(id, pngBase64);
      fragment.assets.push({ id, w, h, file: `assets/${id}.png` });
    }
    item.assetId = id;
  }
  if (useUiStore.getState().presentation) throw new Error("Presentation active");
  const center = at ?? placement(box.w, box.h, panelWidth);
  ui.setTool("select");
  useUiStore.setState({ enteredGroup: null });
  const ids = insertFragment(
    fragment,
    Math.round(center.x - box.x - box.w / 2),
    Math.round(center.y - box.y - box.h / 2),
    "Insert component",
  );
  useUiStore.setState({ toolbarHidden: true });
  return ids;
}
