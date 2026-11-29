import { expect, test, type Page } from "@playwright/test";

// P4-03: per-item hand-drawn font, Arabic text in every kind of item, and no system font among the loaded faces.

type Item = { id: string; type: string; style?: { text: { font: string } } };
type Hook = { __vt: { board: { getState: () => { doc: { items: Record<string, Item> } } } } };

const OURS = new Set(["Inter", "IBM Plex Sans Arabic", "Caveat"]);

async function start(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
}

const shape = (page: Page) =>
  page.evaluate(
    () => Object.values((window as unknown as Hook).__vt.board.getState().doc.items).find((i) => i.type === "shape")!,
  );

test("the font toggle switches one shape to Caveat and back, as undoable changes", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("r");
  await page.mouse.click(box.x + 300, box.y + 250);
  await page.keyboard.type("Sketchy");
  await page.keyboard.press("Escape");
  const s = await shape(page);
  await page.getByTestId("text-font").getByRole("radio", { name: "Caveat" }).click();
  expect((await shape(page)).style!.text.font).toBe("hand");
  await expect(page.locator(`[data-testid=shape-${s.id}] [font-family]`).first()).toHaveAttribute(
    "font-family",
    /Caveat/,
  );
  await page.keyboard.press("Control+z");
  expect((await shape(page)).style!.text.font).toBe("inter");
});

test("Arabic text in a shape, a note and a topic uses our faces; only bundled faces are loaded", async ({
  page,
}) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  const arabic = "مرحبا بالعالم";
  await page.keyboard.press("r");
  await page.mouse.click(box.x + 200, box.y + 150);
  await page.keyboard.type(arabic);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.keyboard.press("n");
  await page.mouse.click(box.x + 500, box.y + 150);
  await page.keyboard.type(arabic);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.keyboard.press("m");
  await page.mouse.click(box.x + 800, box.y + 300);
  await page.keyboard.press("Control+a");
  await page.keyboard.type(arabic);
  await page.keyboard.press("Escape");

  const families = await page.evaluate(async () => {
    await document.fonts.ready;
    const out: Record<string, string[]> = { faces: [], text: [] };
    document.fonts.forEach((f) => out.faces!.push(`${f.family.replace(/["']/g, "")}|${f.status}`));
    for (const el of document.querySelectorAll(".react-flow text, .react-flow tspan, .react-flow foreignObject *"))
      if (/[\u0600-\u06FF]/.test(el.textContent ?? "") && el.children.length === 0)
        out.text!.push(el.getAttribute("font-family") ?? getComputedStyle(el).fontFamily);
    return out;
  });
  // Every face the document knows is one of ours, and the ones for Arabic and Latin are loaded.
  for (const entry of families.faces!) expect(OURS.has(entry.split("|")[0]!), entry).toBe(true);
  expect(families.faces!.some((f) => f.startsWith("IBM Plex Sans Arabic|loaded"))).toBe(true);
  expect(families.faces!.some((f) => f.startsWith("Inter|loaded"))).toBe(true);
  // Arabic text was found and its stack names the Arabic face.
  expect(families.text!.length).toBeGreaterThan(0);
  for (const f of families.text!) expect(f).toMatch(/IBM Plex Sans Arabic/);
});
