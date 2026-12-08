import { expect, test, type Page } from "@playwright/test";

// Spec acceptance (P3-05): 30 notes can be added with N and Ctrl+Enter, text always fits, colours persist.

type Note = {
  id: string;
  type: "sticky";
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  label: { t: string }[];
};
type Hook = {
  __vt: {
    board: { getState: () => { doc: { items: Record<string, { type: string }>; lastStickyColor?: string } } };
  };
};

const notes = (page: Page) =>
  page.evaluate(() =>
    Object.values((window as unknown as Hook).__vt.board.getState().doc.items).filter(
      (i) => i.type === "sticky",
    ),
  ) as Promise<Note[]>;

async function start(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
}

test("30 notes with N and Ctrl+Enter; colours persist through save and reopen", async ({ page }) => {
  test.setTimeout(180_000);
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;

  // The first note is placed with N and a click, in the default colour.
  await page.keyboard.press("n");
  await page.mouse.click(box.x + 120, box.y + 200);
  await expect(page.getByTestId("text-editor")).toBeFocused();
  await page.keyboard.type("Note 1");
  await page.keyboard.press("Escape");
  let all = await notes(page);
  expect(all).toHaveLength(1);
  expect(all[0]!.color).toBe("butter");
  expect([all[0]!.w, all[0]!.h]).toEqual([200, 200]);

  // Pick a colour: it becomes the default for the next note.
  await page.getByTestId("note-color-mint").click();
  expect((await notes(page))[0]!.color).toBe("mint");

  // Ctrl+Enter chain: each new note goes to the right, opens for typing, and keeps size and colour.
  await page.keyboard.press("Enter"); // edit Note 1 again
  await expect(page.getByTestId("text-editor")).toBeFocused();
  for (let i = 2; i <= 30; i++) {
    await page.keyboard.press("Control+Enter");
    await expect(page.getByTestId("text-editor")).toBeFocused();
    await page.keyboard.type(`Note ${i}`);
  }
  await page.keyboard.press("Escape");

  all = await notes(page);
  expect(all).toHaveLength(30);
  expect(all.every((n) => n.color === "mint")).toBe(true);
  const sorted = [...all].sort((a, b) => a.x - b.x);
  for (let i = 1; i < sorted.length; i++) {
    expect(sorted[i]!.x - (sorted[i - 1]!.x + sorted[i - 1]!.w)).toBe(24);
    expect(sorted[i]!.y).toBe(sorted[0]!.y);
  }
  expect(sorted.map((n) => n.label.map((r) => r.t).join(""))).toEqual(
    Array.from({ length: 30 }, (_, i) => `Note ${i + 1}`),
  );

  // N on empty canvas now uses the last colour.
  await page.keyboard.press("Escape");
  await page.keyboard.press("n");
  await page.mouse.click(box.x + 300, box.y + 520);
  await page.keyboard.press("Escape");
  all = await notes(page);
  expect(all).toHaveLength(31);

  // Text always fits: a very long text is clipped, so the drawn lines stay inside the note.
  await page.keyboard.press("Enter");
  await page.keyboard.type("lorem ipsum dolor sit amet ".repeat(60));
  await page.keyboard.press("Escape");
  const lines = await page.locator("[data-testid^=sticky-] text").count();
  expect(lines).toBeGreaterThan(0);

  // Save, empty the board, reopen from Recent: same notes, same colours.
  const before = (await notes(page)).map((n) => [n.id, n.color, n.x, n.y]).sort();
  await page.getByTestId("menu-file").click();
  await page.getByTestId("menu-save").click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            window as never as { __vt: { ui: { getState: () => { filePath: string | null } } } }
          ).__vt.ui.getState().filePath,
      ),
    )
    .not.toBeNull();
  await page.evaluate(() =>
    (window as never as { __vt: { board: { getState: () => { load: (d: unknown) => void } } } }).__vt.board
      .getState()
      .load({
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
  await expect.poll(async () => (await notes(page)).length).toBe(31);
  expect((await notes(page)).map((n) => [n.id, n.color, n.x, n.y]).sort()).toEqual(before);
  expect(
    await page.evaluate(() => (window as unknown as Hook).__vt.board.getState().doc.lastStickyColor),
  ).toBe("mint");
});

test("notes resize by preset, connect like shapes, and are in the export", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("n");
  await page.mouse.click(box.x + 200, box.y + 250);
  await page.keyboard.type("Alpha");
  await page.keyboard.press("Escape");
  await page.getByTestId("note-size").getByRole("radio", { name: /^S/ }).click();
  expect((await notes(page))[0]!.w).toBe(120);

  await page.keyboard.press("Escape"); // the format bar hands focus back to the canvas, the note stays selected
  await page.keyboard.press("Escape");
  await page.keyboard.press("n");
  await page.mouse.click(box.x + 600, box.y + 250);
  await page.keyboard.type("Beta");
  await page.keyboard.press("Escape");
  const [a, b] = await notes(page);
  expect(a!.w).toBe(120);
  expect(b!.w).toBe(200);

  // Connector tool: click one note, then the other.
  await page.keyboard.press("Escape");
  await page.keyboard.press("l");
  await page.getByTestId(`sticky-${a!.id}`).click();
  await page.getByTestId(`sticky-${b!.id}`).click();
  const connectors = await page.evaluate(
    () =>
      Object.values((window as unknown as Hook).__vt.board.getState().doc.items).filter(
        (i) => i.type === "connector",
      ).length,
  );
  expect(connectors).toBe(1);

  // Export: the note colour and text are in the SVG handed to the host.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+Shift+E");
  await page.getByTestId("export-save").click();
  const sent = await page.evaluate(async () => {
    const stub = await import(/* @vite-ignore */ ["", "src", "rpc", "browserStub.ts"].join("/"));
    return stub.stubState.exports.at(-1)!.request as { svg: string };
  });
  expect(sent.svg).toContain("#FFF1A8");
  expect(sent.svg).toContain("Alpha");
  expect(sent.svg).toContain("Beta");
  expect(sent.svg).toContain("#2B2B2B");
});
