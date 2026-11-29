import { expect, test, type Page } from "@playwright/test";

// P3-06: an image file dropped on the canvas goes through the host (the preview's stub re-encodes with a canvas), shows
// up as an image item, survives save and reopen, and is embedded in the export.

type Item = { id: string; type: string; w?: number; h?: number; assetId?: string };
type Hook = {
  __vt: {
    board: {
      getState: () => {
        doc: { items: Record<string, Item>; assets: Record<string, { w: number; h: number }> };
        undo: () => void;
        load: (d: unknown) => void;
      };
    };
    ui: { getState: () => { filePath: string | null } };
  };
};

const images = (page: Page) =>
  page.evaluate(() =>
    Object.values((window as unknown as Hook).__vt.board.getState().doc.items).filter(
      (i) => i.type === "image",
    ),
  ) as Promise<Item[]>;

/** Drops an image file of the given size on the canvas at (x, y), as a browser would for a file dragged in. */
async function dropImage(page: Page, name: string, w: number, h: number, type: string, x: number, y: number) {
  await page.evaluate(
    async ([fileName, width, height, mime, px, py]) => {
      const canvas = document.createElement("canvas");
      canvas.width = width as number;
      canvas.height = height as number;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#3366cc";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const blob: Blob = await new Promise((res) => canvas.toBlob((b) => res(b!), mime as string));
      const file = new File([blob], fileName as string, { type: mime as string });
      const dt = new DataTransfer();
      dt.items.add(file);
      const target = document.querySelector(".react-flow")!;
      const init = {
        dataTransfer: dt,
        clientX: px as number,
        clientY: py as number,
        bubbles: true,
        cancelable: true,
      };
      target.dispatchEvent(new DragEvent("dragover", init));
      target.dispatchEvent(new DragEvent("drop", init));
    },
    [name, w, h, type, x, y],
  );
}

async function start(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
}

test("dropping a PNG places an image item at the drop point", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await dropImage(page, "a.png", 200, 100, "image/png", box.x + 400, box.y + 300);
  await expect.poll(async () => (await images(page)).length).toBe(1);
  const [img] = await images(page);
  expect([img!.w, img!.h]).toEqual([200, 100]);
  await expect(page.getByTestId(`image-${img!.id}`)).toBeVisible();
  await expect(page.locator(`[data-testid=image-${img!.id}] image`)).toHaveAttribute("href", /^blob:/);
  // The picture really loaded (not a broken image).
  await expect
    .poll(() =>
      page.evaluate(async (id) => {
        const el = document.querySelector(`[data-testid=image-${id}] image`) as SVGImageElement;
        const i = new Image();
        i.src = el.getAttribute("href")!;
        await i.decode();
        return [i.naturalWidth, i.naturalHeight];
      }, img!.id),
    )
    .toEqual([200, 100]);
  const centre = (await page.getByTestId(`image-${img!.id}`).boundingBox())!;
  expect(Math.abs(centre.x + centre.width / 2 - (box.x + 400))).toBeLessThan(4);
  expect(Math.abs(centre.y + centre.height / 2 - (box.y + 300))).toBeLessThan(4);
});

test("a big JPEG is shown at most 480 px on its long side, and a non-image drop does nothing", async ({
  page,
}) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await dropImage(page, "big.jpg", 1200, 600, "image/jpeg", box.x + 500, box.y + 300);
  await expect.poll(async () => (await images(page)).length).toBe(1);
  const [img] = await images(page);
  expect([img!.w, img!.h]).toEqual([480, 240]);

  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(["hello"], "note.txt", { type: "text/plain" }));
    document
      .querySelector(".react-flow")!
      .dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true }));
  });
  await page.waitForTimeout(200);
  expect((await images(page)).length).toBe(1);
});

test("an image is one undo step, survives save and reopen, and is embedded in the export", async ({
  page,
}) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await dropImage(page, "a.png", 120, 80, "image/png", box.x + 300, box.y + 250);
  await expect.poll(async () => (await images(page)).length).toBe(1);

  // One undo removes the image, one redo brings it back.
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await images(page)).length).toBe(0);
  await page.keyboard.press("Control+Shift+z");
  await expect.poll(async () => (await images(page)).length).toBe(1);

  // Export
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+Shift+E");
  await page.getByTestId("export-save").click();
  const sent = await page.evaluate(async () => {
    const stub = await import(/* @vite-ignore */ ["", "src", "rpc", "browserStub.ts"].join("/"));
    return stub.stubState.exports.at(-1)!.request as { svg: string };
  });
  expect(sent.svg).toMatch(/<image[^>]+href="data:image\/png;base64,/);

  // Save, empty the board, reopen from Recent.
  const before = (await images(page))[0]!;
  await page.getByTestId("menu-file").click();
  await page.getByTestId("menu-save").click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as Hook).__vt.ui.getState().filePath))
    .not.toBeNull();
  await page.evaluate(() =>
    (window as unknown as Hook).__vt.board.getState().load({
      items: {},
      order: [],
      groups: {},
      assets: {},
      canvas: { grid: true, minimap: false, viewport: { x: 0, y: 0, zoom: 1 } },
    }),
  );
  await page.getByTestId("menu-file").click();
  await page.getByTestId("menu-recent").click();
  await page.getByRole("menuitem", { name: "board" }).click();
  await expect.poll(async () => (await images(page)).length).toBe(1);
  const after = (await images(page))[0]!;
  expect([after.id, after.w, after.h, after.assetId]).toEqual([
    before.id,
    before.w,
    before.h,
    before.assetId,
  ]);
  await expect(page.locator(`[data-testid=image-${after.id}] image`)).toHaveAttribute("href", /^blob:/);
});
