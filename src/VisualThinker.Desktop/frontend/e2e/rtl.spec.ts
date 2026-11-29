import { expect, test, type Page } from "@playwright/test";

// P4-04: Arabic switches the chrome to right-to-left and translates it; the canvas is not mirrored.

async function arabic(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
  await page.getByTestId("menu-view").click();
  await page.getByRole("menuitem", { name: "Language" }).click();
  await page.getByRole("menuitemradio", { name: "العربية" }).click();
}

test("Arabic sets lang and dir, translates the chrome, and keeps the canvas left to right", async ({ page }) => {
  await arabic(page);
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByTestId("menu-file")).toHaveText("ملف");
  await expect(page.getByRole("navigation", { name: "الأدوات" })).toBeVisible();
  // The main menu sits at the right in RTL; the canvas keeps absolute coordinates.
  const menu = (await page.getByTestId("main-menu").boundingBox())!;
  const vw = page.viewportSize()!.width;
  expect(menu.x + menu.width / 2).toBeGreaterThan(vw / 2);
  expect(await page.getByTestId("canvas").evaluate((el) => getComputedStyle(el).direction)).toBe("ltr");
  await page.screenshot({ path: "test-results/chrome-ar.png" });
});

test("a new mind map root is named in Arabic", async ({ page }) => {
  await arabic(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("m");
  await page.mouse.click(box.x + 500, box.y + 300);
  await page.keyboard.press("Escape");
  await expect(page.locator(".react-flow__node-topic").first()).toContainText("الموضوع الرئيسي");
});
