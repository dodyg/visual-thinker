import { expect, test, type Page } from "@playwright/test";

// P4-06: Ctrl+Alt+C copies the style of the selected item, Ctrl+Alt+V pastes it onto selected items of the same kind
// as one undo step; other kinds are left alone.

type Item = { id: string; type: string; x: number; style?: { fill: string; stroke: string; strokeWidth: number }; color?: string };
type Hook = {
  __vt: {
    board: { getState: () => { doc: { items: Record<string, Item> }; past: unknown[] } };
    ui: { getState: () => { setSelection: (ids: string[]) => void } };
  };
};

const byType = (page: Page, type: string) =>
  page.evaluate(
    (t) =>
      Object.values((window as unknown as Hook).__vt.board.getState().doc.items)
        .filter((i) => i.type === t)
        .sort((a, b) => a.x - b.x),
    type,
  ) as Promise<Item[]>;
const select = (page: Page, ids: string[]) =>
  page.evaluate((i) => (window as unknown as Hook).__vt.ui.getState().setSelection(i), ids);

test("copy a shape's style, paste on another shape (one undo) and skip a sticky note", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("r");
  await page.mouse.click(box.x + 200, box.y + 200);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.keyboard.press("r");
  await page.mouse.click(box.x + 500, box.y + 200);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.keyboard.press("n");
  await page.mouse.click(box.x + 800, box.y + 200);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  const [s1, s2] = await byType(page, "shape");
  const [note] = await byType(page, "sticky");
  await select(page, [s1!.id]);
  await page.getByTestId("color-picker").click();
  await page.getByTestId("hue-coral").click();
  await page.keyboard.press("Escape");
  await select(page, [s1!.id]);
  await page.getByTestId("text-font").waitFor();
  await page.keyboard.press("Control+Alt+c");

  await select(page, [s2!.id, note!.id]);
  const depth = await page.evaluate(() => (window as unknown as Hook).__vt.board.getState().past.length);
  await page.keyboard.press("Control+Alt+v");
  const [, after] = await byType(page, "shape");
  expect(after!.style).toMatchObject({ fill: "coral.soft", stroke: "coral.strong" });
  expect((await byType(page, "sticky"))[0]!.color).toBe(note!.color);
  expect(await page.evaluate(() => (window as unknown as Hook).__vt.board.getState().past.length)).toBe(depth + 1);

  await page.keyboard.press("Control+z");
  expect((await byType(page, "shape"))[1]!.style!.fill).toBe(s2!.style!.fill);
});

test("pasting with nothing copied does nothing", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("r");
  await page.mouse.click(box.x + 300, box.y + 250);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  const [s] = await byType(page, "shape");
  await select(page, [s!.id]);
  const depth = await page.evaluate(() => (window as unknown as Hook).__vt.board.getState().past.length);
  await page.keyboard.press("Control+Alt+v");
  expect(await page.evaluate(() => (window as unknown as Hook).__vt.board.getState().past.length)).toBe(depth);
});
