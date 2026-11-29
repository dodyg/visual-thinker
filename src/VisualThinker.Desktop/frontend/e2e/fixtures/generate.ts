// Deterministic mixed boards for the performance tests (P5-03): shapes, notes and connectors on a grid.
// The result is a DocState-shaped object, loaded with `__vt.board.getState().load(...)` in the page.

export interface FixtureOptions {
  /** Total number of items (shapes, notes and connectors together). */
  items: number;
}

const KINDS = ["rectangle", "roundedRectangle", "ellipse", "diamond", "hexagon", "pill"] as const;
const HUES = ["slate", "coral", "tangerine", "sunflower", "sage", "teal", "sky", "indigo", "lavender", "rose"] as const;
const NOTE_COLORS = ["butter", "peach", "blush", "lilac", "sky", "mint", "pistachio", "paper"] as const;

/** A small seeded generator so every run builds the same board. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

export function generateBoard({ items: total }: FixtureOptions) {
  const rand = rng(42);
  const items: Record<string, unknown> = {};
  const order: string[] = [];
  const nodeIds: string[] = [];
  const connectorCount = Math.floor(total * 0.2);
  const noteCount = Math.floor(total * 0.15);
  const shapeCount = total - connectorCount - noteCount;
  const cols = Math.ceil(Math.sqrt((shapeCount + noteCount) * 1.5));

  const place = (n: number) => ({ x: (n % cols) * 220, y: Math.floor(n / cols) * 140 });

  for (let i = 0; i < shapeCount; i++) {
    const id = `s${i}`;
    const hue = HUES[Math.floor(rand() * HUES.length)]!;
    items[id] = {
      id,
      type: "shape",
      kind: KINDS[i % KINDS.length],
      ...place(i),
      w: 160,
      h: 80,
      style: {
        fill: `${hue}.soft`,
        stroke: `${hue}.strong`,
        strokeWidth: 2,
        strokeStyle: "solid",
        cornerRadius: 8,
        shadow: i % 10 === 0 ? "soft" : "none",
        opacity: 1,
        text: { size: "M", align: "center", font: "inter" },
      },
      label: [{ t: `Step ${i + 1}` }],
      autoGrow: true,
    };
    order.push(id);
    nodeIds.push(id);
  }
  for (let i = 0; i < noteCount; i++) {
    const id = `n${i}`;
    items[id] = {
      id,
      type: "sticky",
      ...place(shapeCount + i),
      w: 120,
      h: 120,
      color: NOTE_COLORS[i % NOTE_COLORS.length],
      label: [{ t: `Note ${i + 1}` }],
      font: "inter",
    };
    order.push(id);
    nodeIds.push(id);
  }
  for (let i = 0; i < connectorCount; i++) {
    const id = `c${i}`;
    const from = nodeIds[i % nodeIds.length]!;
    const to = nodeIds[(i * 7 + 1) % nodeIds.length]!;
    if (from === to) continue;
    items[id] = {
      id,
      type: "connector",
      source: { itemId: from },
      target: { itemId: to },
      routing: i % 3 === 0 ? "elbow" : "straight",
      start: "none",
      end: "arrow",
      stroke: "slate.base",
      strokeWidth: 2,
      strokeStyle: "solid",
    };
    order.push(id);
  }
  return {
    items,
    order,
    groups: {},
    assets: {},
    canvas: { grid: true, minimap: false, viewport: { x: 20, y: 20, zoom: 1 } },
  };
}
