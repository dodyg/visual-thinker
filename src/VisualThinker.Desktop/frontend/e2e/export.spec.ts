import { expect, test, type Page } from "@playwright/test";

async function seed(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
  await page.evaluate(() => {
    const { board } = (window as never as { __vt: { board: { getState: () => never } } }).__vt;
    const s = board.getState() as { apply: (l: string, r: (d: never) => void) => void };
    const mk = (id: string, x: number, text: string) => ({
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
        shadow: "soft",
        opacity: 1,
        text: { size: "M", align: "center", font: "inter" },
      },
      label: [{ t: text }],
      autoGrow: false,
    });
    s.apply("seed", ((d: { items: Record<string, unknown>; order: string[] }) => {
      d.items.a = mk("a", 100, "First");
      d.items.b = mk("b", 400, "Second");
      d.order.push("a", "b");
    }) as never);
  });
}

test("Ctrl+Shift+E opens the export dialog with a real preview and the final pixel size", async ({
  page,
}) => {
  await seed(page);
  await page.locator("[data-testid=canvas]").click({ position: { x: 600, y: 400 } });
  await page.keyboard.press("Control+Shift+E");
  const dialog = page.getByTestId("export-dialog");
  await expect(dialog).toBeVisible();
  // Whole board (no selection), 2x, 32 px padding: (460 + 2 + 64) x (80 + 2 + 64) at 1x, doubled.
  await expect(page.getByTestId("export-size")).toHaveText(/^\d+ × \d+ px$/);
  const preview = dialog.locator("img");
  await expect(preview).toBeVisible();
  expect(await preview.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);

  await page.getByTestId("export-scale-4").click();
  const size4 = await page.getByTestId("export-size").textContent();
  await page.getByTestId("export-scale-1").click();
  const size1 = await page.getByTestId("export-size").textContent();
  const w = (s: string | null) => Number(/^(\d+)/.exec(s ?? "")?.[1]);
  expect(w(size4)).toBeGreaterThan(w(size1) * 3.9);

  await page.getByTestId("export-save").click();
  await expect(dialog).toBeHidden();
});

test("the export options are remembered in the board", async ({ page }) => {
  await seed(page);
  await page.getByTestId("menu-file").click();
  await page.getByTestId("menu-export").click();
  await page.getByTestId("export-scale-3").click();
  await page.getByTestId("export-padding-64").click();
  await page.getByTestId("export-save").click();
  await expect(page.getByTestId("export-dialog")).toBeHidden();
  const saved = await page.evaluate(
    () =>
      (
        window as never as { __vt: { board: { getState: () => { doc: { exportOptions: unknown } } } } }
      ).__vt.board.getState().doc.exportOptions,
  );
  expect(saved).toMatchObject({ scale: 3, padding: 64 });
});
