import { expect, test, type Page } from "@playwright/test";

// P4-01: the colour popover. Hover previews without touching the document or history; click applies in one undo step;
// custom colours are generated into Soft/Strong, remembered as recents, and "No fill" / "No stroke" are always there.

type Item = { id: string; type: string; style: { fill: string; stroke: string; text: { color?: string } } };
type Hook = {
  __vt: {
    board: { getState: () => { doc: { items: Record<string, Item> }; past: unknown[] } };
  };
};

const shape = (page: Page) =>
  page.evaluate(
    () =>
      Object.values((window as unknown as Hook).__vt.board.getState().doc.items).find(
        (i) => i.type === "shape",
      )!,
  );
const undoDepth = (page: Page) =>
  page.evaluate(() => (window as unknown as Hook).__vt.board.getState().past.length);

async function oneShapeSelected(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("r");
  await page.mouse.click(box.x + 300, box.y + 250);
  await page.keyboard.type("Hi");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("floating-toolbar")).toBeVisible();
  await page.getByTestId("color-picker").click();
  await expect(page.getByTestId("color-popover")).toBeVisible();
}

test("hovering a hue previews it on the shape without applying; clicking applies one undo step", async ({
  page,
}) => {
  await oneShapeSelected(page);
  const before = await shape(page);
  const depth = await undoDepth(page);

  await page.getByTestId("hue-coral").hover();
  const path = page.locator(`[data-testid=shape-${before.id}] path`).first();
  await expect(path).toHaveAttribute("fill", "#FDE8E6");
  expect((await shape(page)).style.fill).toBe(before.style.fill);
  expect(await undoDepth(page)).toBe(depth);

  await page.getByTestId("hue-coral").click();
  expect((await shape(page)).style).toMatchObject({ fill: "coral.soft", stroke: "coral.strong" });
  expect(await undoDepth(page)).toBe(depth + 1);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  expect((await shape(page)).style.fill).toBe(before.style.fill);
});

test("a hue swatch has a localized tooltip and name", async ({ page }) => {
  await oneShapeSelected(page);
  await expect(page.getByTestId("hue-teal")).toHaveAttribute("title", "Teal");
  await expect(page.getByTestId("hue-teal")).toHaveAttribute("aria-label", "Teal");
});

test("custom hex: applies generated Soft and Strong, remembered as a recent colour", async ({ page }) => {
  await oneShapeSelected(page);
  await page.getByTestId("custom-color").click();
  await page.getByTestId("custom-hex").fill("#e91e63");
  await page.getByTestId("custom-apply").click();
  const s = (await shape(page)).style;
  expect(s.fill).toMatch(/^#[0-9A-F]{6}$/);
  expect(s.stroke).toMatch(/^#[0-9A-F]{6}$/);
  expect(s.fill).not.toBe(s.stroke);
  expect(s.text.color).toBeUndefined();

  // Reopen: the colour is in the recent row, and clicking it applies the same shades.
  await page.getByTestId("color-picker").click();
  await expect(page.getByTestId("color-popover")).toBeHidden();
  await page.getByTestId("color-picker").click();
  const recent = page.getByTestId("recent-E91E63");
  await expect(recent).toBeVisible();
  await page.getByTestId("hue-sky").click();
  await page.getByTestId("color-picker").click();
  await expect(page.getByTestId("color-popover")).toBeHidden();
  await page.getByTestId("color-picker").click();
  await page.getByTestId("recent-E91E63").click();
  expect((await shape(page)).style).toMatchObject({ fill: s.fill, stroke: s.stroke });
});

test("an invalid hex cannot be applied; the HSL sliders change the colour being previewed", async ({
  page,
}) => {
  await oneShapeSelected(page);
  await page.getByTestId("custom-color").click();
  await page.getByTestId("custom-hex").fill("#12");
  await expect(page.getByTestId("custom-apply")).toBeDisabled();
  await page.getByTestId("custom-hex").fill("#336699");
  await expect(page.getByTestId("custom-apply")).toBeEnabled();

  const before = (await page.getByTestId("custom-hex").inputValue()).toUpperCase();
  await page.getByTestId("custom-h").getByRole("slider").focus();
  await page.keyboard.press("PageUp");
  await expect.poll(async () => (await page.getByTestId("custom-hex").inputValue()).toUpperCase()).not.toBe(before);
});

test("No fill and No stroke are always visible and apply", async ({ page }) => {
  await oneShapeSelected(page);
  await page.getByTestId("no-fill").click();
  expect((await shape(page)).style.fill).toBe("none");
  await page.getByTestId("no-stroke").click();
  expect((await shape(page)).style.stroke).toBe("none");
});
