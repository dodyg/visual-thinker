import { expect, test, type Page } from "@playwright/test";

// P4-05: rich runs in a shape label. Ctrl+B, Ctrl+I, Ctrl+Shift+X and Ctrl+K act on the selection, pasted HTML is
// sanitized, and Ctrl+click on a link opens it through the host.

type Item = { id: string; type: string; label: { t: string; b?: true; i?: true; s?: true; href?: string }[] };
type Hook = { __vt: { board: { getState: () => { doc: { items: Record<string, Item> } } } } };

const label = (page: Page) =>
  page.evaluate(
    () => Object.values((window as unknown as Hook).__vt.board.getState().doc.items).find((i) => i.type === "shape")!.label,
  );

/** Selects `len` characters starting `from` characters into the text (plain arrows: Ctrl+arrows quick-add a shape). */
async function select(page: Page, from: number, len: number) {
  await page.keyboard.press("Home");
  for (let i = 0; i < from; i++) await page.keyboard.press("ArrowRight");
  for (let i = 0; i < len; i++) await page.keyboard.press("Shift+ArrowRight");
}

async function editing(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("r");
  await page.mouse.click(box.x + 300, box.y + 250);
  await expect(page.getByTestId("text-editor")).toBeFocused();
}

test("bold, italic and strikethrough apply to the selected word only", async ({ page }) => {
  await editing(page);
  await page.keyboard.type("one two three");
  await select(page, 4, 3); // "two"
  await page.keyboard.press("Control+b");
  await page.keyboard.press("Control+i");
  await page.keyboard.press("Control+Shift+x");
  const runs = await label(page);
  expect(runs.map((r) => r.t).join("")).toBe("one two three");
  const two = runs.find((r) => r.t.trim() === "two")!;
  expect(two).toMatchObject({ b: true, i: true, s: true });
  expect(runs.find((r) => r.t.includes("one"))!.b).toBeUndefined();
  await page.keyboard.press("Escape");
  // The picture shows it: the bold run is drawn bold.
  await expect(page.locator('[data-testid^="shape-"] tspan[font-weight="700"]').first()).toContainText("two");
});

test("Ctrl+K links the selection; an unsafe address is refused; Ctrl+click opens it through the host", async ({ page }) => {
  await editing(page);
  await page.keyboard.type("see docs now");
  await select(page, 4, 4); // "docs"
  await page.keyboard.press("Control+k");
  const input = page.getByTestId("link-input");
  await expect(input).toBeFocused();
  await input.fill("javascript:alert(1)");
  await page.keyboard.press("Enter");
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await input.fill("example.com/docs");
  await page.keyboard.press("Enter");
  await expect(input).toBeHidden();
  const linked = (await label(page)).find((r) => r.href);
  expect(linked).toMatchObject({ href: "https://example.com/docs" });
  expect(linked!.t.trim()).toBe("docs");
  await page.keyboard.press("Escape");

  const link = page.locator("tspan[data-href]").first();
  await link.click({ modifiers: ["Control"] });
  const opened = await page.evaluate(async () => {
    const stub = await import(/* @vite-ignore */ ["", "src", "rpc", "browserStub.ts"].join("/"));
    return stub.stubState.links as string[];
  });
  expect(opened).toEqual(["https://example.com/docs"]);
});

test("pasted HTML keeps bold and safe links and drops everything else", async ({ page }) => {
  await editing(page);
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData("text/html", '<p style="color:red">Hi <b onclick="x()">bold</b> <img src=x onerror=alert(1)><a href="javascript:1">bad</a></p>');
    dt.setData("text/plain", "Hi bold bad");
    document.querySelector("[data-testid=text-editor]")!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  const runs = await label(page);
  expect(runs.map((r) => r.t).join("").trim()).toBe("Hi bold bad");
  expect(runs.find((r) => r.t === "bold")).toMatchObject({ b: true });
  expect(runs.some((r) => r.href)).toBe(false);
  await expect(page.getByTestId("text-editor").locator("img, script, [onclick], [style]")).toHaveCount(0);
});

test("the editor reopens with a label's formatting and closing it changes nothing", async ({ page }) => {
  await editing(page);
  await page.keyboard.type("plain bold");
  await select(page, 6, 4); // "bold"
  await page.keyboard.press("Control+b");
  await page.keyboard.press("Escape");
  const before = await label(page);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("text-editor").locator("b")).toHaveCount(1);
  await page.keyboard.press("Escape");
  expect(await label(page)).toEqual(before);
});
