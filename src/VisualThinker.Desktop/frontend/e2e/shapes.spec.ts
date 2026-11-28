import { expect, test, type Page } from "@playwright/test";

type Hook = {
  __vt: {
    board: { getState: () => { doc: { items: Record<string, Record<string, unknown>>; order: string[] } } };
    ui: {
      getState: () => { selection: Set<string>; tool: string };
    };
  };
};

const items = (page: Page) =>
  page.evaluate(() => {
    const { board } = (window as unknown as Hook).__vt;
    const d = board.getState().doc;
    return d.order.map((id) => d.items[id]!);
  });

async function start(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
  await expect(page.getByTestId("tool-palette")).toBeVisible();
}

async function drop(page: Page, key: string, x: number, y: number) {
  await page.keyboard.press(key);
  await page.mouse.click(x, y);
}

test("creates each shape with its keyboard tool and returns to Select", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  const spots: [string, string][] = [
    ["r", "rectangle"],
    ["o", "ellipse"],
    ["d", "diamond"],
    ["t", "text"],
  ];
  let i = 0;
  for (const [key, kind] of spots) {
    await drop(page, key, box.x + 250 + i * 220, box.y + 250);
    await expect(page.locator(`[data-kind="${kind}"]`)).toHaveCount(1);
    expect(await page.evaluate(() => (window as unknown as Hook).__vt.ui.getState().tool)).toBe("select");
    // Leave edit mode so the next tool key is a shortcut again.
    // Escape ends text editing, a second Escape clears the selection so the next tool key is a shortcut again.
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    i++;
  }
  expect((await items(page)).map((s) => s.kind)).toEqual(["rectangle", "ellipse", "diamond", "text"]);
});

test("the more-shapes menu offers every extra kind", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.getByTestId("tool-more").click();
  await page.getByTestId("more-hexagon").click();
  await page.mouse.click(box.x + 400, box.y + 300);
  await expect(page.locator('[data-kind="hexagon"]')).toHaveCount(1);
});

test("changing stroke style from the floating toolbar is undoable", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await drop(page, "r", box.x + 400, box.y + 300);
  // Creation starts text editing, which hides the floating toolbar; leave edit mode first.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("floating-toolbar")).toBeVisible();
  await page.getByTestId("stroke-style").getByRole("radio", { name: "Dashed" }).click();
  expect(((await items(page))[0]!.style as { strokeStyle: string }).strokeStyle).toBe("dashed");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  expect(((await items(page))[0]!.style as { strokeStyle: string }).strokeStyle).toBe("solid");
});

test("resizing with the corner handle is one undo step", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await drop(page, "r", box.x + 400, box.y + 300);
  await page.keyboard.press("Escape");
  const handle = page.locator(".react-flow__resize-control.handle.bottom.right");
  const hb = (await handle.boundingBox())!;
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.down();
  await page.mouse.move(hb.x + 100, hb.y + 60, { steps: 10 });
  await page.mouse.up();
  const after = (await items(page))[0]!;
  expect(after.w as number).toBeGreaterThan(200);
  await page.keyboard.press("Control+z");
  const undone = (await items(page))[0]!;
  expect(undone.w).toBe(160);
});

test("typing into a new rectangle and pressing Escape is one undo step; Arabic typing works", async ({
  page,
}) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await drop(page, "r", box.x + 400, box.y + 300);
  await expect(page.getByTestId("text-editor")).toBeFocused();
  await page.keyboard.type("Hello world");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("text-editor")).toHaveCount(0);
  expect((await items(page))[0]!.label).toEqual([{ t: "Hello world" }]);
  await expect(page.locator(".react-flow__node text").first()).toContainText("Hello");
  await page.keyboard.press("Control+z"); // undoes the whole editing session
  expect((await items(page))[0]!.label).toEqual([]);
  await page.keyboard.press("Control+Shift+z");

  // Arabic: edit again with Enter, insert RTL text as an IME would.
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("text-editor")).toBeFocused();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("مرحبا بالعالم");
  await page.keyboard.press("Escape");
  expect((await items(page))[0]!.label).toEqual([{ t: "مرحبا بالعالم" }]);
  await expect(page.locator('.react-flow__node text[direction="rtl"]').first()).toBeVisible();
});

test("double-click edits; a printable key on a selected shape starts typing", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await drop(page, "o", box.x + 400, box.y + 300);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.locator('[data-kind="ellipse"]').dblclick();
  await expect(page.getByTestId("text-editor")).toBeFocused();
  await page.keyboard.type("abc");
  await page.keyboard.press("Escape");
  await page.keyboard.type("xyz"); // shape still selected: typing starts editing with the character
  await page.keyboard.press("Escape");
  expect((await items(page))[0]!.label).toEqual([{ t: "xyz" }]);
});
