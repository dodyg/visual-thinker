import { expect, test, type Page } from "@playwright/test";

// Phase 4 verification (P4-08), colours acceptance criterion: every hue and every note colour is one click, and the
// text drawn on the result is at least 4.5:1 against its fill in both themes (the colours as rendered, not the tables).

const HUES = [
  "white", "silver", "slate", "charcoal", "sky", "indigo", "lavender", "magenta",
  "teal", "forest", "olive", "clay", "rose", "tangerine", "sunflower",
] as const;
const NOTES = ["butter", "peach", "blush", "lilac", "sky", "mint", "pistachio", "paper"] as const;
const IMG = "../../../docs/gates/img";

type Item = { id: string; type: string; style?: { fill: string; stroke: string }; color?: string };
type Hook = {
  __vt: {
    board: { getState: () => { doc: { items: Record<string, Item> }; past: unknown[] } };
    ui: { getState: () => { setSelection: (ids: string[]) => void } };
  };
};

const first = (page: Page, type: string) =>
  page.evaluate(
    (t) => Object.values((window as unknown as Hook).__vt.board.getState().doc.items).find((i) => i.type === t)!,
    type,
  );

async function setTheme(page: Page, name: "Light" | "Dark") {
  await page.getByTestId("menu-view").click();
  await page.getByRole("menuitem", { name: "Theme" }).click();
  await page.getByRole("menuitemradio", { name: name }).click();
}

/** WCAG ratio of two #RRGGBB colours, computed in the page with the app's own function. */
async function ratio(page: Page, a: string, b: string) {
  return page.evaluate(
    async ([x, y]) => {
      const m = await import(/* @vite-ignore */ ["", "src", "features", "color", "contrast.ts"].join("/"));
      return m.contrastRatio(x, y) as number;
    },
    [a, b],
  );
}

async function drawn(page: Page, id: string, kind: "shape" | "sticky") {
  return page.evaluate(
    ([i, k]) => {
      const root = document.querySelector(`[data-testid=${k}-${i}]`)!;
      const fill = root.querySelector("path, rect")!.getAttribute("fill")!;
      const text = root.querySelector("tspan")!.getAttribute("fill") ?? root.querySelector("text")!.closest("g")!.getAttribute("fill")!;
      return { fill, text };
    },
    [id, kind],
  );
}

test("Gate 4: every hue and note colour is one click, with 4.5:1 text in light and dark", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
  const box = (await page.locator(".react-flow").boundingBox())!;

  await page.keyboard.press("r");
  await page.mouse.click(box.x + 300, box.y + 250);
  await page.keyboard.type("Colour");
  await page.keyboard.press("Escape");
  const shape = await first(page, "shape");
  await page.keyboard.press("Escape");
  await page.keyboard.press("n");
  await page.mouse.click(box.x + 700, box.y + 250);
  await page.keyboard.type("Note");
  await page.keyboard.press("Escape");
  const note = await first(page, "sticky");

  for (const theme of ["Light", "Dark"] as const) {
    await setTheme(page, theme);
    for (const hue of HUES) {
      await page.evaluate((id) => (window as unknown as Hook).__vt.ui.getState().setSelection([id]), shape.id);
      await page.getByTestId("color-picker").click();
      const before = await page.evaluate(() => (window as unknown as Hook).__vt.board.getState().past.length);
      await page.getByTestId(`hue-${hue}`).click(); // the one click
      expect(await page.evaluate(() => (window as unknown as Hook).__vt.board.getState().past.length)).toBe(before + 1);
      expect((await first(page, "shape")).style).toMatchObject({ fill: `${hue}.base`, stroke: `${hue}.strong` });
      await page.keyboard.press("Escape");
      const { fill, text } = await drawn(page, shape.id, "shape");
      expect(await ratio(page, text, fill), `${theme} ${hue}: ${text} on ${fill}`).toBeGreaterThanOrEqual(4.5);
    }
    for (const colour of NOTES) {
      await page.evaluate((id) => (window as unknown as Hook).__vt.ui.getState().setSelection([id]), note.id);
      await page.getByTestId(`note-color-${colour}`).click(); // the one click
      expect((await first(page, "sticky")).color).toBe(colour);
      const { fill, text } = await drawn(page, note.id, "sticky");
      expect(await ratio(page, text, fill), `${theme} note ${colour}: ${text} on ${fill}`).toBeGreaterThanOrEqual(4.5);
    }
    if (theme === "Dark") await page.screenshot({ path: `${IMG}/gate4-dark.png` });
    else await page.screenshot({ path: `${IMG}/gate4-light.png` });
  }
});
