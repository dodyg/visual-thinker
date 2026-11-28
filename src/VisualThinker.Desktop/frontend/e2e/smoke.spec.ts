import { expect, test } from "@playwright/test";

test("app shell loads in the browser preview", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("tool-palette")).toBeVisible();
  await expect(page.getByTestId("canvas")).toBeVisible();
});
