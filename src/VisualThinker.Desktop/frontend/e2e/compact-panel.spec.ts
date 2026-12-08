import { expect, test, type Page } from "@playwright/test";

// Format panels start compact (common controls, no labels) and expand to the full labelled panel; the choice is remembered.
test.use({
  storageState: {
    cookies: [],
    origins: [{ origin: "http://127.0.0.1:5174", localStorage: [] }],
  },
});

async function start(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
}

test("mind map panel is compact by default and expands and collapses", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("m");
  await page.mouse.click(box.x + 400, box.y + 300);
  await page.keyboard.press("Escape");
  const panel = page.getByTestId("map-toolbar");
  await expect(panel).toBeVisible();
  await expect(page.getByTestId("topic-bold")).toBeVisible();
  await expect(page.getByTestId("branch-sky")).toBeVisible();
  await expect(page.getByTestId("map-layout")).toHaveCount(0);
  await expect(panel.getByText("Branch colour")).toHaveCount(0);

  await page.getByTestId("format-expand").click();
  await expect(page.getByTestId("map-layout")).toBeVisible();
  await expect(panel.getByText("Branch colour")).toBeVisible();

  await page.reload();
  await page.waitForFunction(() => "__vt" in window);
  expect(await page.evaluate(() => localStorage.getItem("vt.formatExpanded"))).toBe("1");
});

test("shape panel is compact by default", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("r");
  await page.mouse.click(box.x + 300, box.y + 250);
  await page.keyboard.press("Escape"); // leaves the editor; the shape stays selected and the panel shows
  const panel = page.getByTestId("floating-toolbar");
  await expect(panel).toBeVisible();
  await expect(page.getByTestId("bold")).toBeVisible();
  await expect(page.getByTestId("stroke-width")).toHaveCount(0);
  await page.getByTestId("format-expand").click();
  await expect(page.getByTestId("stroke-width")).toBeVisible();
});

test("Escape after expanding the mind map panel closes it and keeps the topic selected", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("m");
  await page.mouse.click(box.x + 400, box.y + 300);
  await page.keyboard.press("Escape");
  await page.getByTestId("format-expand").click();
  await expect(page.getByTestId("map-layout")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("map-toolbar")).toBeHidden();
  await expect(page.getByTestId("topic-selected")).toBeVisible();
  expect(await page.evaluate(() => document.activeElement?.id)).toBe("canvas");
});
