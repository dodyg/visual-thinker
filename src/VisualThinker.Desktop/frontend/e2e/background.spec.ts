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
  page.evaluate(() => {
    const el = document.querySelector(".vt-backdrop");
    return el ? getComputedStyle(el).backgroundImage : "none";
  });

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

test("an export embeds the background as a bitmap, which the host's SVG renderer can draw", async ({ page }) => {
  await start(page);
  await page.keyboard.press("r");
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.mouse.click(box.x + 300, box.y + 250);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  for (const [id, mime] of [["scene-sunset", "jpeg"], ["pattern-graph", "png"]] as const) {
    await openPicker(page);
    await page.getByTestId(`bg-${id}`).click();
    await page.keyboard.press("Escape");
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const x = (window as unknown as { __vt: { buildSvg: (o: unknown) => { svg: string } | null } }).__vt;
          return x.buildSvg({ scope: "board", scale: 1, background: "canvas", theme: "light", padding: 32, grid: false })?.svg ?? "";
        }),
      )
      .toMatch(new RegExp(`<image [^>]*href="data:image/${mime};base64,`));
  }
});

test("the viewer page, shared page and presentation carry the background", async ({ page }) => {
  await start(page);
  await page.keyboard.press("r");
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.mouse.click(box.x + 300, box.y + 250);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await openPicker(page);
  await page.getByTestId("bg-scene-sunset").click();
  await page.keyboard.press("Escape");
  const html = await page.evaluate(async () => {
    const w = window as unknown as { __vt: { prepare: (id: string) => Promise<void>; viewer: (t: string) => string | null; deck: () => string | null } };
    await w.__vt.prepare("scene-sunset");
    return { viewer: w.__vt.viewer("T"), deck: w.__vt.deck() };
  });
  expect(html.viewer).toMatch(/<image [^>]*href="data:image\/jpeg;base64,/);
  expect(html.deck).toMatch(/<image [^>]*href="data:image\/jpeg;base64,/);
});

test("the background moves gently, can be stopped, and stays still with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await start(page);
  const animation = (pseudo?: string) =>
    page.getByTestId("backdrop").evaluate((el, p) => getComputedStyle(el, p).animationName, pseudo);
  await openPicker(page);
  await page.getByTestId("bg-scene-sunset").click();
  await expect.poll(() => animation()).toBe("vt-zoom");
  await page.getByTestId("bg-pattern-graph").click();
  await expect.poll(() => animation("::after")).toBe("vt-sheen");
  expect(await animation()).toBe("none");
  await page.getByTestId("bg-motion").uncheck();
  await expect.poll(() => animation("::after")).toBe("none");
  await page.getByTestId("bg-motion").check();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByTestId("bg-scene-sunset").click();
  await expect.poll(() => animation()).toBe("none");
});
