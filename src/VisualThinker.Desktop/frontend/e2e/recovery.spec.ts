import { expect, test, type Page } from "@playwright/test";

// P5-02: after a crash the host lists the recovery copies; the page offers them in a dialog. The preview's stub host
// is seeded before the page loads (window.__vtRecovered).

const BOARD = JSON.stringify({
  schemaVersion: 1,
  app: { name: "VisualThinker", version: "0.0.0" },
  canvas: { grid: true, minimap: false, viewport: { x: 0, y: 0, zoom: 1 } },
  items: [
    {
      id: "s1",
      type: "shape",
      kind: "rectangle",
      x: 100,
      y: 100,
      w: 160,
      h: 80,
      style: {
        fill: "sky.soft",
        stroke: "sky.strong",
        strokeWidth: 2,
        strokeStyle: "solid",
        cornerRadius: 0,
        shadow: "none",
        opacity: 1,
        text: { size: "M", align: "center", font: "inter" },
      },
      label: [{ t: "Recovered work" }],
      autoGrow: true,
    },
  ],
  groups: [],
  assets: [],
});

const seed = (page: Page, count = 1) =>
  page.addInitScript(
    ([json, n]) => {
      (globalThis as { __vtRecovered?: unknown }).__vtRecovered = Array.from({ length: n as number }, (_, i) => ({
        boardId: `rec-${i}`,
        displayName: i === 0 ? "Untitled" : `Untitled ${i + 1}`,
        savedUtc: new Date(2026, 10, 29, 10, i).toISOString(),
        originalPath: null,
        json,
      }));
    },
    [BOARD, count] as const,
  );

type Hook = {
  __vt: {
    board: { getState: () => { doc: { items: Record<string, { label: { t: string }[] }> } } };
    ui: { getState: () => { dirty: boolean; filePath: string | null } };
  };
};

test("a crashed session's board is offered at startup and Restore opens it as unsaved work", async ({ page }) => {
  await seed(page);
  await page.goto("/");
  await expect(page.getByTestId("recovery-dialog")).toBeVisible();
  await expect(page.getByTestId("recovered-rec-0")).toContainText("Untitled");

  await page.getByTestId("recovery-restore").click();
  await expect(page.getByTestId("recovery-dialog")).toBeHidden();
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.values((window as unknown as Hook).__vt.board.getState().doc.items).map((i) => i.label.map((r) => r.t).join("")),
      ),
    )
    .toEqual(["Recovered work"]);
  expect(await page.evaluate(() => (window as unknown as Hook).__vt.ui.getState().filePath)).toBeNull();
  // The restored work counts as changed, so the autosave will write it again.
  await expect.poll(() => page.evaluate(() => (window as unknown as Hook).__vt.ui.getState().dirty)).toBe(true);
  await expect(page.getByText("Recovered work").first()).toBeVisible();
});

test("Discard removes one copy and the dialog stays for the rest; Discard all closes it", async ({ page }) => {
  await seed(page, 3);
  await page.goto("/");
  await expect(page.getByTestId("recovery-dialog")).toBeVisible();
  await expect(page.locator('[data-testid^="recovered-rec-"]')).toHaveCount(3);

  await page.getByTestId("recovered-rec-1").getByTestId("recovery-discard").click();
  await expect(page.locator('[data-testid^="recovered-rec-"]')).toHaveCount(2);

  await page.getByTestId("recovery-discard-all").click();
  await expect(page.getByTestId("recovery-dialog")).toBeHidden();
  const left = await page.evaluate(async () => {
    const stub = await import(/* @vite-ignore */ ["", "src", "rpc", "browserStub.ts"].join("/"));
    return stub.stubState.recovered.length as number;
  });
  expect(left).toBe(0);
});

test("with nothing to recover there is no dialog, and Decide later keeps the copies", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
  await expect(page.getByTestId("recovery-dialog")).toHaveCount(0);

  await seed(page, 2);
  await page.reload();
  await page.getByTestId("recovery-later").click();
  await expect(page.getByTestId("recovery-dialog")).toBeHidden();
  const left = await page.evaluate(async () => {
    const stub = await import(/* @vite-ignore */ ["", "src", "rpc", "browserStub.ts"].join("/"));
    return stub.stubState.recovered.length as number;
  });
  expect(left).toBe(2);
});
