import { expect, test } from "@playwright/test";

test("? opens the shortcut cheat sheet, Escape closes it; the help button opens it too", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
  await page.keyboard.press("?");
  await expect(page.getByTestId("shortcuts-dialog")).toBeVisible();
  await expect(page.getByTestId("shortcuts-dialog")).toContainText("Zoom to fit");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("shortcuts-dialog")).toHaveCount(0);
  await page.getByTestId("tool-help").click();
  await expect(page.getByTestId("shortcuts-dialog")).toBeVisible();
});

test("Shift+1 zooms to fit all shapes", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
  const box = (await page.locator(".react-flow").boundingBox())!;
  for (const x of [250, 900]) {
    await page.keyboard.press("r");
    await page.mouse.click(box.x + x, box.y + 300);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
  }
  const zoom = () =>
    page.evaluate(
      () =>
        new DOMMatrixReadOnly(getComputedStyle(document.querySelector(".react-flow__viewport")!).transform).a,
    );
  const before = await zoom();
  await page.keyboard.press("Shift+1");
  await expect.poll(zoom).not.toBeCloseTo(before, 2);
});
