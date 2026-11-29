import { expect, test, type Page } from "@playwright/test";

// Phase 2 verification (P2-07): a flowchart with a decision built from the keyboard, Tidy up (one undo step), export
// at 2x, save, and reopen from Recent. Runs against the browser preview's in-memory host.

type Item = {
  id: string;
  type: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  label?: { t: string }[];
};
type Vt = {
  board: {
    getState: () => {
      doc: { items: Record<string, Item>; order: string[] };
      undo: () => Promise<void> | void;
    };
  };
  ui: { getState: () => { selection: Set<string>; filePath: string | null } };
};

const shapes = (page: Page) =>
  page.evaluate(() => {
    const d = (window as never as { __vt: Vt }).__vt.board.getState().doc;
    return d.order.map((id) => d.items[id]!).filter((i) => i.type === "shape");
  });
const connectorCount = (page: Page) =>
  page.evaluate(
    () =>
      Object.values((window as never as { __vt: Vt }).__vt.board.getState().doc.items).filter(
        (i) => i.type === "connector",
      ).length,
  );

async function add(page: Page, arrow: string, text: string) {
  await page.keyboard.press(`Control+${arrow}`);
  await expect(page.getByTestId("text-editor")).toBeFocused();
  await page.keyboard.type(text);
}

const overlap = (a: Item, b: Item) =>
  a.x! < b.x! + b.w! && b.x! < a.x! + a.w! && a.y! < b.y! + b.h! && b.y! < a.y! + a.h!;

test("Phase 2: keyboard chart, tidy up, export at 2x, save and reopen", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("r");
  await page.mouse.click(box.x + 250, box.y + 60);
  await page.keyboard.type("Start");
  await add(page, "ArrowDown", "Check");
  await add(page, "ArrowDown", "Done");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Shift+Tab"); // Check
  await page.keyboard.press("Control+ArrowRight");
  await page.keyboard.type("Side");
  await page.keyboard.press("Escape");
  expect(await shapes(page)).toHaveLength(4);
  expect(await connectorCount(page)).toBe(3);

  // Scatter one shape so the layout has something to fix, then tidy: one undo step brings the scatter back.
  await page.evaluate(() => {
    const b = (window as never as { __vt: Vt }).__vt.board;
    const id = b.getState().doc.order.find((i) => b.getState().doc.items[i]!.type === "shape")!;
    (b as never as { setState: (f: (s: never) => unknown) => void }).setState(((s: {
      doc: { items: Record<string, Item> };
    }) => {
      s.doc.items[id] = { ...s.doc.items[id]!, x: 900, y: 700 };
      return { doc: s.doc };
    }) as never);
  });
  const scattered = await shapes(page);
  await page.keyboard.press("Control+Shift+L");
  await expect.poll(async () => JSON.stringify(await shapes(page))).not.toBe(JSON.stringify(scattered));
  const tidy = await shapes(page);
  for (let i = 0; i < tidy.length; i++)
    for (let j = i + 1; j < tidy.length; j++) expect(overlap(tidy[i]!, tidy[j]!)).toBe(false);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => JSON.stringify(await shapes(page))).toBe(JSON.stringify(scattered));
  await page.keyboard.press("Control+Shift+L");
  await expect.poll(async () => JSON.stringify(await shapes(page))).toBe(JSON.stringify(tidy));

  // Export at 2x.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+Shift+E");
  await page.getByTestId("export-scale-2").click();
  const size = (await page.getByTestId("export-size").textContent())!;
  await page.getByTestId("export-save").click();
  const sent = await page.evaluate(async () => {
    const stub = await import(/* @vite-ignore */ ["", "src", "rpc", "browserStub.ts"].join("/"));
    return stub.stubState.exports.at(-1)!.request as {
      widthPx: number;
      heightPx: number;
      scale: number;
      svg: string;
    };
  });
  const [, w, h] = /^(\d+) × (\d+) px$/.exec(size)!;
  expect([sent.widthPx, sent.heightPx, sent.scale]).toEqual([Number(w), Number(h), 2]);
  expect(sent.svg).toContain("Check");

  // Save, replace with an empty board, reopen from Recent.
  await page.getByTestId("menu-file").click();
  await page.getByTestId("menu-save").click();
  await expect
    .poll(() => page.evaluate(() => (window as never as { __vt: Vt }).__vt.ui.getState().filePath))
    .not.toBeNull();
  await page.evaluate(() =>
    (window as never as { __vt: { board: { getState: () => { load: (d: unknown) => void } } } }).__vt.board
      .getState()
      .load({
        items: {},
        order: [],
        groups: {},
        assets: {},
        canvas: { grid: true, minimap: false, viewport: { x: 0, y: 0, zoom: 1 } },
      }),
  );
  await page.getByTestId("menu-file").click();
  await page.getByTestId("menu-recent").click();
  await page.getByRole("menuitem", { name: "board" }).click();
  await expect.poll(async () => (await shapes(page)).length).toBe(4);
  expect(await connectorCount(page)).toBe(3);
  const pos = (l: Item[]) => l.map((i) => [i.id, i.x, i.y]);
  expect(pos(await shapes(page))).toEqual(pos(tidy));
});
