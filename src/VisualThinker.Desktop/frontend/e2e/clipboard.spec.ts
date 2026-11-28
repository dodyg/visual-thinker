import { expect, test, type Page } from "@playwright/test";

type Hook = {
  __vt: {
    board: {
      getState: () => {
        doc: {
          items: Record<string, { x: number; y: number; kind?: string; label?: unknown[] }>;
          order: string[];
        };
      };
    };
  };
};
const items = (page: Page) =>
  page.evaluate(() => {
    const d = (window as unknown as Hook).__vt.board.getState().doc;
    return d.order.map((id) => d.items[id]!);
  });

async function start(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
}

async function drop(page: Page, key: string, x: number, y: number, text?: string) {
  await page.keyboard.press(key);
  await page.mouse.click(x, y);
  if (text) await page.keyboard.insertText(text);
  await page.keyboard.press("Escape"); // ends editing, shape stays selected
}

test("copy, paste at the pointer, paste again, and duplicate", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await drop(page, "r", box.x + 300, box.y + 200, "Hello");
  await page.keyboard.press("Control+c");

  // Paste with the pointer over the canvas: the copy is centred on the pointer.
  await page.mouse.move(box.x + 700, box.y + 400);
  await page.keyboard.press("Control+v");
  let all = await items(page);
  expect(all).toHaveLength(2);
  expect(all[1]!.label).toEqual([{ t: "Hello" }]);
  expect(Math.abs(all[1]!.x + 80 - 700)).toBeLessThanOrEqual(16);

  // A second paste cascades by 16 px from the original instead of landing on the first copy.
  await page.keyboard.press("Control+v");
  all = await items(page);
  expect(all).toHaveLength(3);
  expect(all[2]!.x).toBe(all[0]!.x + 32);

  // Ctrl+D duplicates the selection 16 px down and right.
  await page.keyboard.press("Control+d");
  all = await items(page);
  expect(all).toHaveLength(4);
  expect(all[3]!.x).toBe(all[2]!.x + 16);
  expect(all[3]!.y).toBe(all[2]!.y + 16);

  // Undo removes one paste/duplicate at a time.
  await page.keyboard.press("Control+z");
  expect(await items(page)).toHaveLength(3);
});

test("cut removes the shape and paste brings it back; Delete removes the selection", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await drop(page, "o", box.x + 400, box.y + 300, "Cut me");
  await page.keyboard.press("Control+x");
  expect(await items(page)).toHaveLength(0);
  await page.mouse.move(box.x + 500, box.y + 350);
  await page.keyboard.press("Control+v");
  const after = await items(page);
  expect(after).toHaveLength(1);
  expect(after[0]!.kind).toBe("ellipse");
  await page.keyboard.press("Delete");
  expect(await items(page)).toHaveLength(0);
});
