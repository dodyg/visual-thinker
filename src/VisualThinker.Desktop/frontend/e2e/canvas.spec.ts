import { expect, test, type Page } from "@playwright/test";

async function seed(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
  await page.evaluate(() => {
    const { board } = (window as never as { __vt: { board: { getState: () => never } } }).__vt;
    const s = board.getState() as {
      apply: (l: string, r: (d: never) => void) => void;
    };
    const mk = (id: string, x: number) => ({
      id,
      type: "shape",
      kind: "rectangle",
      x,
      y: 100,
      w: 160,
      h: 80,
      style: {
        fill: "sky.soft",
        stroke: "sky.strong",
        strokeWidth: 2,
        strokeStyle: "solid",
        cornerRadius: 8,
        shadow: "none",
        opacity: 1,
        text: { size: "M", align: "center", font: "inter" },
      },
      label: [],
      autoGrow: false,
    });
    s.apply("seed", ((d: { items: Record<string, unknown>; order: string[] }) => {
      for (const [id, x] of [
        ["a", 100],
        ["b", 400],
      ] as const) {
        d.items[id] = mk(id, x);
        d.order.push(id);
      }
    }) as never);
  });
  await expect(page.locator(".react-flow__node")).toHaveCount(2);
}

const zoomOf = (page: Page) =>
  page.evaluate(() => {
    const t = getComputedStyle(document.querySelector(".react-flow__viewport")!).transform;
    return new DOMMatrixReadOnly(t).a;
  });

test("Ctrl+wheel zooms and clamps at 10% and 400%", async ({ page }) => {
  await seed(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.mouse.move(box.x + 300, box.y + 300);
  await page.keyboard.down("Control");
  for (let i = 0; i < 40; i++) await page.mouse.wheel(0, -200);
  await page.waitForTimeout(300);
  expect(await zoomOf(page)).toBeCloseTo(4, 1);
  for (let i = 0; i < 80; i++) await page.mouse.wheel(0, 300);
  await page.waitForTimeout(300);
  expect(await zoomOf(page)).toBeCloseTo(0.1, 2);
  await page.keyboard.up("Control");
});

test("Space+drag pans the canvas", async ({ page }) => {
  await seed(page);
  const before = await page.locator(".react-flow__viewport").evaluate((e) => getComputedStyle(e).transform);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.down("Space");
  await page.mouse.move(box.x + 300, box.y + 400);
  await page.mouse.down();
  await page.mouse.move(box.x + 400, box.y + 450, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up("Space");
  const after = await page.locator(".react-flow__viewport").evaluate((e) => getComputedStyle(e).transform);
  expect(after).not.toBe(before);
});

test("marquee on empty canvas selects both shapes", async ({ page }) => {
  await seed(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 900, box.y + 500, { steps: 8 });
  await page.mouse.up();
  const n = await page.evaluate(
    () =>
      (window as never as { __vt: { ui: { getState: () => { selection: Set<string> } } } }).__vt.ui.getState()
        .selection.size,
  );
  expect(n).toBe(2);
});
