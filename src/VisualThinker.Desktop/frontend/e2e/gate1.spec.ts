import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

// Gate 1 (P1-15): all 13 shapes, a group, save, reopen from Recent, byte-equal board.json, and 8 exports.
// Runs against the browser preview, whose in-memory host stands in for the .NET one. The SVGs it sends are written to
// test-results/gate1 so the host renderer can be run over them (tests/VisualThinker.Core.Tests, category Gate).

const OUT = "test-results/gate1";
const IMG = "../../../docs/gates/img";

const KINDS = [
  "rectangle",
  "roundedRectangle",
  "ellipse",
  "circle",
  "diamond",
  "triangle",
  "hexagon",
  "parallelogram",
  "cylinder",
  "text",
  "pill",
  "document",
  "smallCircle",
];
const HUES = [
  "sky",
  "sage",
  "sunflower",
  "coral",
  "lavender",
  "teal",
  "indigo",
  "rose",
  "tangerine",
  "slate",
];

type Vt = {
  board: {
    getState: () => {
      doc: Doc;
      load: (d: unknown) => void;
      apply: (l: string, r: (d: never) => void) => void;
    };
  };
  ui: {
    getState: () => {
      setSelection: (ids: string[]) => void;
      selection: Set<string>;
      filePath: string | null;
    };
  };
};
interface Doc {
  items: Record<string, { id: string; groupId?: string; kind: string }>;
  order: string[];
}

async function seed(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
  await page.evaluate(
    ([kinds, hues]) => {
      const { board } = (window as never as { __vt: Vt }).__vt;
      board.getState().apply("gate seed", ((d: { items: Record<string, unknown>; order: string[] }) => {
        kinds.forEach((kind, i) => {
          const hue = hues[i % hues.length]!;
          const sizes: Record<string, [number, number]> = {
            circle: [100, 100],
            smallCircle: [40, 40],
            text: [160, 40],
          };
          const [w, h] = sizes[kind] ?? [150, 90];
          const id = `s${i}`;
          d.items[id] = {
            id,
            type: "shape",
            kind,
            x: 64 + (i % 5) * 220,
            y: 64 + Math.floor(i / 5) * 160,
            w,
            h,
            style: {
              fill: kind === "text" ? "none" : `${hue}.soft`,
              stroke: kind === "text" ? "none" : `${hue}.strong`,
              strokeWidth: ((i % 4) + 1) as 1 | 2 | 3 | 4,
              strokeStyle: (["solid", "dashed", "dotted"] as const)[i % 3],
              cornerRadius: ([0, 4, 8, 16] as const)[i % 4],
              shadow: i % 3 === 0 ? "soft" : "none",
              opacity: i % 5 === 4 ? 0.7 : 1,
              text: {
                size: (["S", "M", "L", "XL"] as const)[i % 4],
                align: "center",
                font: i % 6 === 5 ? "hand" : "inter",
              },
            },
            label: [{ t: kind }],
            autoGrow: false,
          };
          d.order.push(id);
        });
      }) as never);
    },
    [KINDS, HUES] as const,
  );
}

const normalized = (json: string) => {
  const o = JSON.parse(json) as { canvas: { viewport: unknown } };
  o.canvas.viewport = null;
  return JSON.stringify(o);
};

test("Gate 1: 13 shapes, group, save, reopen from Recent, byte-equal board.json, 8 exports", async ({
  page,
}) => {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(IMG, { recursive: true });
  await page.setViewportSize({ width: 1300, height: 800 });
  await seed(page);

  // All 13 shapes exist; group two of them with Ctrl+G.
  const count = await page.evaluate(
    () => Object.keys((window as never as { __vt: Vt }).__vt.board.getState().doc.items).length,
  );
  expect(count).toBe(13);
  await page.evaluate(() => (window as never as { __vt: Vt }).__vt.ui.getState().setSelection(["s0", "s1"]));
  await page.keyboard.press("Control+g");
  const groups = await page.evaluate(() => {
    const d = (window as never as { __vt: Vt }).__vt.board.getState().doc;
    return [d.items.s0!.groupId, d.items.s1!.groupId, d.items.s2!.groupId];
  });
  expect(groups[0]).toBeTruthy();
  expect(groups[0]).toBe(groups[1]);
  expect(groups[2]).toBeUndefined();
  await page.evaluate(() => (window as never as { __vt: Vt }).__vt.ui.getState().setSelection([]));
  await page.screenshot({ path: `${IMG}/gate1-canvas.png` });

  // Save through the menu, then "close the app": replace the board with an empty one.
  await page.getByTestId("menu-file").click();
  await page.getByTestId("menu-save").click();
  await expect
    .poll(() => page.evaluate(() => (window as never as { __vt: Vt }).__vt.ui.getState().filePath))
    .not.toBeNull();
  const saved = await page.evaluate(async () => {
    const stub = await import(/* @vite-ignore */ ["", "src", "rpc", "browserStub.ts"].join("/"));
    return [...stub.stubState.files.values()][0]!.json;
  });
  await page.evaluate(() => {
    const vt = (window as never as { __vt: Vt }).__vt;
    vt.board.getState().load({
      items: {},
      order: [],
      groups: {},
      assets: {},
      canvas: { grid: true, minimap: false, viewport: { x: 0, y: 0, zoom: 1 } },
    });
  });
  expect(
    await page.evaluate(
      () => Object.keys((window as never as { __vt: Vt }).__vt.board.getState().doc.items).length,
    ),
  ).toBe(0);

  // Reopen from File > Recent.
  await page.getByTestId("menu-file").click();
  await page.getByTestId("menu-recent").click();
  await page.getByRole("menuitem", { name: "board" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => Object.keys((window as never as { __vt: Vt }).__vt.board.getState().doc.items).length,
      ),
    )
    .toBe(13);
  await page.screenshot({ path: `${IMG}/gate1-reopened.png` });

  // Save again without editing: board.json must be byte-equal except for the viewport.
  await page.getByTestId("menu-file").click();
  await page.getByTestId("menu-save").click();
  const resaved = await page.evaluate(async () => {
    const stub = await import(/* @vite-ignore */ ["", "src", "rpc", "browserStub.ts"].join("/"));
    return [...stub.stubState.files.values()][0]!.json;
  });
  expect(normalized(resaved)).toBe(normalized(saved));
  writeFileSync(`${OUT}/board.json`, saved);

  // Export whole board and a selection at 1x and 4x, transparent and canvas backgrounds.
  const combos: { scope: "board" | "selection"; scale: 1 | 4; bg: "transparent" | "canvas" }[] = [];
  for (const scope of ["board", "selection"] as const)
    for (const scale of [1, 4] as const)
      for (const bg of ["transparent", "canvas"] as const) combos.push({ scope, scale, bg });

  for (const c of combos) {
    await page.evaluate(
      (scope) =>
        (window as never as { __vt: Vt }).__vt.ui
          .getState()
          .setSelection(scope === "selection" ? ["s2", "s3", "s4"] : []),
      c.scope,
    );
    await page.keyboard.press("Control+Shift+E");
    const dialog = page.getByTestId("export-dialog");
    await expect(dialog).toBeVisible();
    await page.getByTestId(`export-scope-${c.scope}`).click();
    await page.getByTestId(`export-scale-${c.scale}`).click();
    await page.getByTestId(`export-background-${c.bg}`).click();
    const size = (await page.getByTestId("export-size").textContent())!;
    if (c.scope === "board" && c.scale === 1 && c.bg === "canvas")
      await page.screenshot({ path: `${IMG}/gate1-export-dialog.png` });
    await page.getByTestId("export-save").click();
    await expect(dialog).toBeHidden();
    const sent = await page.evaluate(async () => {
      const stub = await import(/* @vite-ignore */ ["", "src", "rpc", "browserStub.ts"].join("/"));
      return stub.stubState.exports.at(-1)!.request as {
        svg: string;
        widthPx: number;
        heightPx: number;
        scale: number;
        background: string;
      };
    });
    const [, w, h] = /^(\d+) × (\d+) px$/.exec(size)!;
    expect([sent.widthPx, sent.heightPx]).toEqual([Number(w), Number(h)]);
    expect(sent.scale).toBe(c.scale);
    expect(sent.background === "transparent").toBe(c.bg === "transparent");
    writeFileSync(`${OUT}/${c.scope}-${c.scale}x-${c.bg}.svg`, sent.svg);
    writeFileSync(
      `${OUT}/${c.scope}-${c.scale}x-${c.bg}.json`,
      JSON.stringify({ w: Number(w), h: Number(h), scale: c.scale, bg: c.bg }),
    );
  }
});
