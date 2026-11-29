import { expect, test, type Page } from "@playwright/test";

// P3-07: pastes from other apps. Synthetic ClipboardEvents stand in for Ctrl+V with something copied elsewhere.

type Item = { id: string; type: string; x: number; y: number; w: number; label?: { t: string }[] };
type Hook = { __vt: { board: { getState: () => { doc: { items: Record<string, Item> } } } } };

const byType = (page: Page, type: string) =>
  page.evaluate(
    (t) =>
      Object.values((window as unknown as Hook).__vt.board.getState().doc.items).filter((i) => i.type === t),
    type,
  ) as Promise<Item[]>;

async function start(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
}

/** Fires a paste on the document with the given text and/or an image file of the given size. */
async function paste(page: Page, opts: { text?: string; image?: { w: number; h: number } }) {
  await page.evaluate(async ({ text, image }) => {
    const dt = new DataTransfer();
    if (text !== undefined) dt.setData("text/plain", text);
    if (image) {
      const c = document.createElement("canvas");
      c.width = image.w;
      c.height = image.h;
      c.getContext("2d")!.fillRect(0, 0, image.w, image.h);
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/png"));
      dt.items.add(new File([blob], "clip.png", { type: "image/png" }));
    }
    const target = document.querySelector(".react-flow__pane") ?? document.body;
    target.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, opts);
}

test("pasting one line of text makes one note near the pointer", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.mouse.move(box.x + 500, box.y + 300);
  await paste(page, { text: "Remember the milk" });
  await expect.poll(async () => (await byType(page, "sticky")).length).toBe(1);
  const [n] = await byType(page, "sticky");
  expect(n!.label!.map((r) => r.t).join("")).toBe("Remember the milk");
  const shown = (await page.getByTestId(`sticky-${n!.id}`).boundingBox())!;
  expect(Math.abs(shown.x + shown.width / 2 - (box.x + 500))).toBeLessThan(8);
  expect(Math.abs(shown.y + shown.height / 2 - (box.y + 300))).toBeLessThan(8);
});

test("pasting several lines makes a grid of notes, and one undo removes them all", async ({ page }) => {
  await start(page);
  const lines = ["Idea one", "Idea two", "", "Idea three", "Idea four", "Idea five"];
  await paste(page, { text: lines.join("\n") });
  await expect.poll(async () => (await byType(page, "sticky")).length).toBe(5);
  const notes = await byType(page, "sticky");
  expect(notes.map((n) => n.label!.map((r) => r.t).join(""))).toEqual(lines.filter((l) => l !== ""));
  expect(new Set(notes.map((n) => n.x)).size).toBe(3); // ceil(sqrt(5)) columns
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await byType(page, "sticky")).length).toBe(0);
});

test("pasting an image makes an image item, even when the clipboard also carries text", async ({ page }) => {
  await start(page);
  await paste(page, { text: "https://example.com/clip.png", image: { w: 160, h: 90 } });
  await expect.poll(async () => (await byType(page, "image")).length).toBe(1);
  expect((await byType(page, "sticky")).length).toBe(0);
  const [img] = await byType(page, "image");
  await expect(page.getByTestId(`image-${img!.id}`)).toBeVisible();
});

test("a paste into a text field is left alone", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("r");
  await page.mouse.click(box.x + 300, box.y + 250);
  await expect(page.getByTestId("text-editor")).toBeFocused();
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData("text/plain", "one\ntwo");
    document
      .querySelector("[data-testid=text-editor]")!
      .dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(150);
  expect((await byType(page, "sticky")).length).toBe(0);
});
