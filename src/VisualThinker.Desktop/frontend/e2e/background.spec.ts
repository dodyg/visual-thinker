import { expect, test, type Page } from "@playwright/test";

// Canvas background pictures: chosen in View > Background, drawn behind the board, saved in doc.canvas.background.

type Hook = { __vt: { board: { getState: () => { doc: { canvas: { background?: string } } } } } };

async function start(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
}

const saved = (page: Page) =>
  page.evaluate(() => (window as unknown as Hook).__vt.board.getState().doc.canvas.background);
const paneImage = (page: Page) =>
  page.locator(".react-flow").evaluate((el) => getComputedStyle(el).backgroundImage);

async function openPicker(page: Page) {
  await page.getByTestId("menu-view").click();
  await page.getByTestId("menu-background").click();
  await expect(page.getByTestId("background-dialog")).toBeVisible();
}

test("picking a background draws it on the canvas and clearing it restores the plain colour", async ({ page }) => {
  await start(page);
  expect(await saved(page)).toBeUndefined();
  await openPicker(page);
  expect(await page.locator('[data-testid^="bg-"]:not([data-testid="bg-none"])').count()).toBeGreaterThanOrEqual(30);
  await page.getByTestId("bg-scene-sunset").click();
  expect(await saved(page)).toBe("scene-sunset");
  await expect.poll(() => paneImage(page)).toContain("data:image/svg+xml");
  await page.getByTestId("bg-none").click();
  expect(await saved(page)).toBeUndefined();
  await expect.poll(() => paneImage(page)).toBe("none");
});
