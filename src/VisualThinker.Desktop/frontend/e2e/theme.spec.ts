import { expect, test, type Page } from "@playwright/test";

// P4-02: dark theme. Canvas #1C1D22, dots #34363D, shape fills are Base at 22% over the canvas; "System" follows the OS;
// an export in the dialog's theme is independent of the UI theme and is remembered as doc.exportedTheme.

type Hook = {
  __vt: { board: { getState: () => { doc: { exportedTheme?: string; items: Record<string, { id: string; type: string }> } } } };
};

async function start(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
}

async function setTheme(page: Page, name: "System" | "Light" | "Dark") {
  await page.getByTestId("menu-view").click();
  await page.getByRole("menuitem", { name: "Theme" }).click();
  await page.getByRole("menuitemradio", { name: name }).click();
}

const canvasBg = (page: Page) =>
  page.locator(".react-flow").evaluate((el) => getComputedStyle(el).backgroundColor);

async function oneShape(page: Page) {
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("r");
  await page.mouse.click(box.x + 300, box.y + 250);
  await page.keyboard.type("Dark");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
}

test("dark: app chrome, canvas colour and shape fill follow the theme", async ({ page }) => {
  await start(page);
  await oneShape(page);
  await setTheme(page, "Light");
  expect(await canvasBg(page)).toBe("rgb(250, 250, 247)");
  const id = await page.evaluate(
    () => Object.values((window as unknown as Hook).__vt.board.getState().doc.items).find((i) => i.type === "shape")!.id,
  );
  const fill = page.locator(`[data-testid=shape-${id}] path`).first();
  const light = await fill.getAttribute("fill");

  await setTheme(page, "Dark");
  await expect(page.locator("html")).toHaveClass(/dark/);
  expect(await canvasBg(page)).toBe("rgb(28, 29, 34)");
  const dark = await fill.getAttribute("fill");
  expect(dark).not.toBe(light);
  // Base at 22% over #1C1D22 stays close to the canvas: every channel is dark.
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(dark!.slice(i, i + 2), 16));
  expect(Math.max(r!, g!, b!)).toBeLessThan(110);
  const dot = await page
    .locator(".react-flow__background-pattern")
    .first()
    .evaluate((el) => getComputedStyle(el).fill);
  expect(dot).toBe("rgb(52, 54, 61)");
});

test("System follows the OS colour scheme live; an explicit choice ignores it", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await start(page);
  await setTheme(page, "System");
  expect(await canvasBg(page)).toBe("rgb(250, 250, 247)");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => canvasBg(page)).toBe("rgb(28, 29, 34)");
  await setTheme(page, "Light");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.emulateMedia({ colorScheme: "light" });
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await canvasBg(page)).toBe("rgb(250, 250, 247)");
});

test("exporting in dark from a light UI uses the dark canvas and records exportedTheme", async ({ page }) => {
  await start(page);
  await oneShape(page);
  await setTheme(page, "Light");
  await page.keyboard.press("Control+Shift+E");
  await page.getByTestId("export-scope-board").click();
  await page.getByTestId("export-theme-dark").click();
  await page.getByTestId("export-background-canvas").click();
  await page.getByTestId("export-save").click();
  const sent = await page.evaluate(async () => {
    const stub = await import(/* @vite-ignore */ ["", "src", "rpc", "browserStub.ts"].join("/"));
    return stub.stubState.exports.at(-1)!.request as { svg: string; background: string };
  });
  expect(sent.background.toUpperCase()).toBe("#1C1D22");
  expect(sent.svg).toContain("#1C1D22");
  expect(await canvasBg(page)).toBe("rgb(250, 250, 247)");
  expect(await page.evaluate(() => (window as unknown as Hook).__vt.board.getState().doc.exportedTheme)).toBe("dark");
});
