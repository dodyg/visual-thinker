import { expect, test, type Page } from "@playwright/test";

type Hook = {
  __vt: {
    board: {
      getState: () => {
        doc: { items: Record<string, { x: number; y: number; groupId?: string }>; order: string[] };
      };
    };
    ui: { getState: () => { selection: Set<string> } };
  };
};

const items = (page: Page) =>
  page.evaluate(() => {
    const d = (window as unknown as Hook).__vt.board.getState().doc;
    return d.order.map((id) => d.items[id]!);
  });
const selectionSize = (page: Page) =>
  page.evaluate(() => (window as unknown as Hook).__vt.ui.getState().selection.size);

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

async function drag(page: Page, from: [number, number], dx: number, dy: number, alt: boolean) {
  if (alt) await page.keyboard.down("Alt");
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  await page.mouse.move(from[0] + 2, from[1] + 2, { steps: 2 }); // React Flow starts the drag on the first move
  await page.waitForTimeout(80);
  await page.mouse.move(from[0] + dx, from[1] + dy, { steps: 8 });
  await page.waitForTimeout(150);
  await page.mouse.up();
  if (alt) await page.keyboard.up("Alt");
}

test("dragging snaps to the 8 px grid; Alt-drag does not snap", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await drop(page, "r", box.x + 400, box.y + 300);
  const start0 = (await items(page))[0]!;
  const centre: [number, number] = [box.x + 400, box.y + 300];

  await drag(page, centre, 43, 27, false);
  const snapped = (await items(page))[0]!;
  expect(snapped.x % 8).toBe(0);
  expect(snapped.y % 8).toBe(0);
  expect(Math.abs(snapped.x - (start0.x + 43))).toBeLessThanOrEqual(8);

  await page.keyboard.press("Escape");
  const c2: [number, number] = [centre[0] + 43, centre[1] + 27];
  await drag(page, c2, 13, 5, true);
  const free = (await items(page))[0]!;
  // Without snapping the node follows the pointer exactly (RF may swallow up to the 1 px drag threshold).
  expect(Math.abs(free.x - (snapped.x + 13))).toBeLessThanOrEqual(4);
  expect(Math.abs(free.y - (snapped.y + 5))).toBeLessThanOrEqual(4);
  expect(free.x % 8 === 0 && free.y % 8 === 0).toBe(false);
});

test("dragging near another shape shows pink alignment guides, which disappear on drop", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await drop(page, "r", box.x + 300, box.y + 200);
  await drop(page, "r", box.x + 700, box.y + 400);
  const [a] = await items(page);
  // Start dragging the second shape, then bring its left edge within a few px of the first one's.
  await page.mouse.move(box.x + 700, box.y + 400);
  await page.mouse.down();
  await page.mouse.move(box.x + 692, box.y + 400, { steps: 3 });
  await page.waitForTimeout(100);
  const cur = (await items(page))[1]!;
  const dx = a!.x + 3 - cur.x;
  await page.mouse.move(box.x + 692 + dx, box.y + 400, { steps: 6 });
  await expect
    .poll(() => page.getByTestId("guides").locator('line[stroke="#EC4899"]').count())
    .toBeGreaterThan(0);
  await page.mouse.up();
  await expect(page.getByTestId("guides")).toHaveCount(0);
  expect((await items(page))[1]!.x).toBe(a!.x);
});

test("Ctrl+G groups, clicking a member selects the group, Ctrl+Shift+G ungroups", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await drop(page, "r", box.x + 300, box.y + 200);
  await drop(page, "o", box.x + 600, box.y + 200);
  await drop(page, "d", box.x + 900, box.y + 200);
  // Marquee over the first two shapes.
  await page.mouse.move(box.x + 150, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + 700, box.y + 320, { steps: 6 });
  await page.mouse.up();
  expect(await selectionSize(page)).toBe(2);
  await page.keyboard.press("Control+g");
  const grouped = await items(page);
  expect(grouped[0]!.groupId).toBeTruthy();
  expect(grouped[0]!.groupId).toBe(grouped[1]!.groupId);
  expect(grouped[2]!.groupId).toBeUndefined();

  await page.keyboard.press("Escape");
  expect(await selectionSize(page)).toBe(0);
  await page.mouse.click(box.x + 300, box.y + 200);
  expect(await selectionSize(page)).toBe(2); // the whole group
  await page.keyboard.press("Control+Shift+g");
  expect((await items(page))[0]!.groupId).toBeUndefined();
});

test("arrow keys nudge by 1 px and Shift+arrow by 10, as one undo step", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await drop(page, "r", box.x + 400, box.y + 300);
  await page.mouse.click(box.x + 400, box.y + 300);
  const before = (await items(page))[0]!;
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowDown");
  await page.waitForTimeout(700);
  const after = (await items(page))[0]!;
  expect(after.x - before.x).toBe(2);
  expect(after.y - before.y).toBe(10);
  await page.keyboard.press("Control+z");
  const undone = (await items(page))[0]!;
  expect(undone).toMatchObject({ x: before.x, y: before.y });
});
