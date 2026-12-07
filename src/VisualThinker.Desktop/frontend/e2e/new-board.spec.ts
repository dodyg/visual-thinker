import { expect, test } from "@playwright/test";

test("File > New clears a mind map after Don't save and starts a fresh undo history", async ({ page }) => {
  await page.goto("/");
  const canvas = page.locator(".react-flow");
  await expect(canvas).toBeVisible();
  await page.keyboard.press("m");
  await canvas.click({ position: { x: 500, y: 250 } });
  await page.keyboard.type("Old board");
  await page.keyboard.press("Escape");
  const nodes = page.locator(".react-flow__node");
  await expect(nodes).toHaveCount(1);
  await page.getByTestId("menu-file").click();
  await page.getByTestId("menu-new").click();
  await page.getByTestId("new-board-discard").click();
  await expect(page.getByTestId("new-board-dialog")).toHaveCount(0);
  await expect(nodes).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(nodes).toHaveCount(0);
});
