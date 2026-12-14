import { expect, test, type Page } from "@playwright/test";

async function items(page: Page) {
  return page.evaluate(async () => {
    const path = "/src/store/boardStore.ts";
    const { doc } = (await import(path)).useBoardStore.getState();
    return doc.order.map((id: string) => doc.items[id]);
  });
}

test("search and drop offline cloud icons, then reopen favorites and recent", async ({ page }) => {
  await page.goto("/");
  const byId = (id: string) => page.getByTestId(id);
  await byId("tool-library").click();
  const ec2 = byId("library-item-aws-ec2");
  await expect(ec2).toBeVisible();
  await byId("library-search").fill("aws compute");
  await byId("library-star-aws-ec2").click();
  await ec2.dragTo(byId("canvas"), { targetPosition: { x: 300, y: 220 } });
  expect(await items(page)).toMatchObject([{ symbol: "aws-ec2" }]);
  await expect(ec2.locator("image")).toHaveAttribute("href", /^data:image\/png;base64,/);
  const svg = await page.evaluate(async () => {
    const path = "/src/features/library/components.ts";
    const { capture, thumbnail } = await import(path);
    return decodeURIComponent(thumbnail(capture("Service", ""), "light"));
  });
  expect(svg).toContain('href="data:image/png;base64,');
  await byId("library-category").selectOption("basic");
  await byId("library-item-basic-diamond").click();
  expect((await items(page)).at(-1)).toMatchObject({ kind: "diamond" });
  await page.reload();
  await byId("tool-library").click();
  for (const tab of ["recent", "favorites"]) {
    await byId("library-tab-" + tab).click();
    await expect(ec2).toBeVisible();
  }
});

test("a set collapses under its name and a search still shows its matches", async ({ page }) => {
  await page.goto("/");
  const byId = (id: string) => page.getByTestId(id);
  await byId("tool-library").click();
  const toggle = byId("library-section-toggle-aws");
  await expect(byId("library-item-aws-ec2")).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(byId("library-item-aws-ec2")).toHaveCount(0);
  await expect(byId("library-item-azure-virtual-machine")).toBeVisible();
  await byId("library-search").fill("aws compute");
  await expect(byId("library-item-aws-ec2")).toBeVisible();
  await byId("library-search").fill("");
  await toggle.click();
  await expect(byId("library-item-aws-ec2")).toBeVisible();
});

test("a saved collection survives reload and inserts a connected group in one undo step", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
  await page.evaluate(async () => {
    const shapes = "/src/store/actions/items.ts",
      edges = "/src/store/actions/connectors.ts",
      ui = "/src/store/uiStore.ts";
    const { addShape } = await import(shapes);
    const a = addShape("rectangle", 150, 250),
      b = addShape("diamond", 450, 250);
    (await import(edges)).addConnector({ itemId: a }, { itemId: b });
    (await import(ui)).useUiStore.getState().setSelection([a, b]);
  });
  const byId = (id: string) => page.getByTestId(id);
  await byId("tool-library").click();
  await byId("library-save").click();
  await byId("library-name").fill("Approval");
  await byId("library-collection").fill("Process");
  await byId("library-submit").click();
  const entry = page.locator('[data-testid^="library-item-custom-"]');
  await expect(entry).toHaveText("Approval");
  await page.reload();
  await byId("tool-library").click();
  await byId("library-category").selectOption("collection:Process");
  const before = await items(page);
  await entry.click();
  const copies = (await items(page)).slice(before.length);
  expect(copies).toHaveLength(3);
  expect(copies[0].groupId).toBeTruthy();
  expect(copies[1].groupId).toBe(copies[0].groupId);
  expect(copies[2]).toMatchObject({
    type: "connector",
    source: { itemId: copies[0].id },
    target: { itemId: copies[1].id },
  });
  await page.keyboard.press("Control+z");
  expect(await items(page)).toEqual(before);
});

test("an image component imports a fresh PNG after the original board closes", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
  const byId = (id: string) => page.getByTestId(id);
  await page.evaluate(async () => {
    const path = "/src/features/images/importImage.ts";
    const canvas = new OffscreenCanvas(64, 32);
    canvas.getContext("2d")!.fillRect(0, 0, 64, 32);
    await (await import(path)).importImageBlob(await canvas.convertToBlob(), { x: 180, y: 160 });
  });
  const [original] = await items(page);
  await byId("tool-library").click();
  await byId("library-save").click();
  await byId("library-name").fill("Badge");
  await byId("library-submit").click();
  const entry = page.locator('[data-testid^="library-item-custom-"]');
  await expect(entry).toHaveText("Badge");
  await page.reload();
  await byId("tool-library").click();
  await byId("library-tab-custom").click();
  await entry.click();
  await expect.poll(async () => (await items(page)).at(-1)?.assetId).toMatch(/^img/);
  expect((await items(page)).at(-1).assetId).not.toBe(original.assetId);
  await page.locator('[data-testid^="library-edit-custom-"]').click();
  await byId("library-delete").click();
  await byId("library-submit").click();
  await expect(entry).toHaveCount(0);
  expect((await items(page)).at(-1).type).toBe("image");
});
