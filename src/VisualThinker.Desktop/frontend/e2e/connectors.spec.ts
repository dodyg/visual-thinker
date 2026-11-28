import { expect, test, type Page } from "@playwright/test";

type Item = {
  id: string;
  type: string;
  x: number;
  y: number;
  w: number;
  h: number;
  source?: { itemId: string; side?: string };
  target?: { itemId: string; side?: string };
  routing?: string;
};
type Hook = {
  __vt: {
    board: { getState: () => { doc: { items: Record<string, Item>; order: string[] } } };
    ui: { getState: () => { selection: Set<string> } };
  };
};

const all = (page: Page) =>
  page.evaluate(() => {
    const d = (window as unknown as Hook).__vt.board.getState().doc;
    return d.order.map((id) => d.items[id]!);
  });
const connectors = async (page: Page) => (await all(page)).filter((i) => i.type === "connector");
const shapes = async (page: Page) => (await all(page)).filter((i) => i.type === "shape");

async function start(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
}

async function drop(page: Page, key: string, x: number, y: number) {
  await page.keyboard.press(key);
  await page.mouse.click(x, y);
  await page.keyboard.press("Escape"); // ends text editing
  await page.keyboard.press("Escape"); // clears the selection
}

/** Two rectangles side by side. Returns the canvas box. */
async function twoShapes(page: Page) {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await drop(page, "r", box.x + 300, box.y + 250);
  await drop(page, "r", box.x + 700, box.y + 250);
  return box;
}

const pathOf = (page: Page, id: string) =>
  page.locator(`[data-testid=connector-${id}] path`).first().getAttribute("d");

test("connector tool: click two shapes to connect them", async ({ page }) => {
  const box = await twoShapes(page);
  await page.getByTestId("tool-connector").click();
  await page.mouse.click(box.x + 300, box.y + 250);
  await page.mouse.click(box.x + 700, box.y + 250);
  const [c] = await connectors(page);
  expect(c).toBeTruthy();
  expect(c!.routing).toBe("straight");
  await expect(page.getByTestId(`connector-${c!.id}`)).toBeVisible();
  await expect(page.getByTestId("connector-toolbar")).toBeVisible(); // the new connector is selected
});

test("the L key picks the connector tool", async ({ page }) => {
  await start(page);
  await page.locator("[data-testid=canvas]").click({ position: { x: 600, y: 500 } });
  await page.keyboard.press("l");
  await expect(page.getByTestId("tool-connector")).toHaveAttribute("aria-pressed", "true");
});

test("dragging from a hover handle to another shape connects them, pinning the start side", async ({
  page,
}) => {
  const box = await twoShapes(page);
  const [a] = await shapes(page);
  // Hover the first shape so its handles show, then drag from its right handle onto the second shape.
  await page.mouse.move(box.x + 300, box.y + 250);
  const handle = page.locator(`[data-testid=shape-${a!.id}] .react-flow__handle-right`);
  const hb = (await handle.boundingBox())!;
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 600, box.y + 250, { steps: 6 });
  await page.mouse.move(box.x + 700, box.y + 250, { steps: 6 });
  await page.mouse.up();
  const [c] = await connectors(page);
  expect(c).toBeTruthy();
  expect(c!.source).toMatchObject({ itemId: a!.id, side: "right" });
  expect(c!.target?.side).toBeUndefined(); // dropped on the body, so the end side is automatic
});

test("the connector follows when a shape moves", async ({ page }) => {
  const box = await twoShapes(page);
  await page.getByTestId("tool-connector").click();
  await page.mouse.click(box.x + 300, box.y + 250);
  await page.mouse.click(box.x + 700, box.y + 250);
  const [c] = await connectors(page);
  const before = await pathOf(page, c!.id);

  await page.keyboard.press("Escape");
  await page.mouse.move(box.x + 700, box.y + 250);
  await page.mouse.down();
  await page.mouse.move(box.x + 702, box.y + 252, { steps: 2 });
  await page.waitForTimeout(80);
  await page.mouse.move(box.x + 700, box.y + 450, { steps: 8 });
  await page.waitForTimeout(150);
  await page.mouse.up();

  const after = await pathOf(page, c!.id);
  expect(after).not.toBe(before);
  const moved = (await shapes(page))[1]!;
  expect(moved.y).toBeGreaterThan(300);
});

test("dragging an endpoint onto another shape reattaches it; near a side it pins that side", async ({
  page,
}) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await drop(page, "r", box.x + 250, box.y + 200);
  await drop(page, "r", box.x + 650, box.y + 200);
  await drop(page, "r", box.x + 650, box.y + 450);
  await page.getByTestId("tool-connector").click();
  await page.mouse.click(box.x + 250, box.y + 200);
  await page.mouse.click(box.x + 650, box.y + 200);
  const [c] = await connectors(page);
  const [, , third] = await shapes(page);

  // Drag the target end (selected connector) onto the body of the third shape: reattached, unpinned.
  const end = (await page.getByTestId("connector-end-target").boundingBox())!;
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 640, box.y + 400, { steps: 6 });
  await page.mouse.move(box.x + 650, box.y + 450, { steps: 6 });
  await page.mouse.up();
  let now = (await connectors(page))[0]!;
  expect(now.target).toEqual({ itemId: third!.id });

  // Drag it again, this time onto the third shape's top anchor: the side is pinned.
  const end2 = (await page.getByTestId("connector-end-target").boundingBox())!;
  await page.mouse.move(end2.x + end2.width / 2, end2.y + end2.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 650, box.y + 440, { steps: 6 });
  await page.mouse.move(box.x + 650, box.y + 450 - third!.h / 2 + 2, { steps: 6 });
  await page.mouse.up();
  now = (await connectors(page))[0]!;
  expect(now.target).toEqual({ itemId: third!.id, side: "top" });
  expect(now.id).toBe(c!.id);
});

test("the toolbar changes routing and markers; a pinned side survives save and reopen", async ({ page }) => {
  const box = await twoShapes(page);
  await page.getByTestId("tool-connector").click();
  await page.mouse.click(box.x + 300, box.y + 250);
  await page.mouse.click(box.x + 700, box.y + 250);
  await page.getByTestId("conn-routing").getByRole("radio", { name: "Elbow" }).click();
  expect((await connectors(page))[0]!.routing).toBe("elbow");
  await page.getByTestId("marker-start").click();
  await page.getByRole("option", { name: "Circle" }).click();
  await expect.poll(async () => (await connectors(page))[0]).toMatchObject({ routing: "elbow" });

  // Pin the source to the bottom, save through the menu, reload the board from Recent.
  await page.evaluate(() => {
    const vt = (
      window as never as {
        __vt: { board: { getState: () => { apply: (l: string, r: (d: never) => void) => void } } };
      }
    ).__vt;
    vt.board.getState().apply("pin", ((d: {
      items: Record<string, { type: string; source: { side?: string } }>;
    }) => {
      for (const i of Object.values(d.items)) if (i.type === "connector") i.source.side = "bottom";
    }) as never);
  });
  await page.getByTestId("menu-file").click();
  await page.getByTestId("menu-save").click();
  await page.evaluate(() => {
    const vt = (window as never as { __vt: { board: { getState: () => { load: (d: unknown) => void } } } })
      .__vt;
    vt.board.getState().load({
      items: {},
      order: [],
      groups: {},
      assets: {},
      canvas: { grid: true, minimap: false, viewport: { x: 0, y: 0, zoom: 1 } },
    });
  });
  await page.getByTestId("menu-file").click();
  await page.getByTestId("menu-recent").click();
  await page.getByRole("menuitem", { name: "board" }).click();
  await expect.poll(async () => (await connectors(page)).length).toBe(1);
  const c = (await connectors(page))[0]!;
  expect(c.source?.side).toBe("bottom");
  await expect(page.getByTestId(`connector-${c.id}`)).toBeVisible();
});

test("Delete removes a selected connector, undo brings it back", async ({ page }) => {
  const box = await twoShapes(page);
  await page.getByTestId("tool-connector").click();
  await page.mouse.click(box.x + 300, box.y + 250);
  await page.mouse.click(box.x + 700, box.y + 250);
  expect(await connectors(page)).toHaveLength(1);
  await page.locator("[data-testid=canvas]").focus();
  await page.keyboard.press("Delete");
  expect(await connectors(page)).toHaveLength(0);
  await page.keyboard.press("Control+z");
  expect(await connectors(page)).toHaveLength(1);
});
