import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

// Phase 3 verification (P3-08): one board with a flowchart, a mind map, sticky notes and an image; saved, reopened from
// Recent, byte-equal on the second save, and exported at 1x and 2x. The SVGs it sends go to test-results/gate3 so the
// host renderer can be run over them (tests/VisualThinker.Core.Tests, Gate3Tests).

const OUT = "test-results/gate3";
const IMG = "../../../docs/gates/img";
/** The colour of the dropped image, so the host render can be checked for it. */
const IMAGE_COLOR = "#CC3366";

type Item = { id: string; type: string; x: number; y: number; w?: number; h?: number };
type Vt = {
  board: {
    getState: () => {
      doc: { items: Record<string, Item> };
      load: (d: unknown) => void;
      apply: (label: string, fn: (d: { items: Record<string, never> }) => void) => void;
    };
  };
  ui: { getState: () => { filePath: string | null } };
};

const counts = (page: Page) =>
  page.evaluate(() => {
    const items = Object.values((window as unknown as { __vt: Vt }).__vt.board.getState().doc.items);
    const c: Record<string, number> = {};
    for (const i of items) c[i.type] = (c[i.type] ?? 0) + 1;
    return c;
  });

const stubJson = (page: Page) =>
  page.evaluate(async () => {
    const stub = await import(/* @vite-ignore */ ["", "src", "rpc", "browserStub.ts"].join("/"));
    return [...stub.stubState.files.values()][0]!.json as string;
  });

const normalized = (json: string) => {
  const o = JSON.parse(json) as { canvas: { viewport: unknown } };
  o.canvas.viewport = null;
  return JSON.stringify(o);
};

async function paste(page: Page, text: string) {
  await page.evaluate((t) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", t);
    (document.querySelector(".react-flow__pane") ?? document.body).dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }),
    );
  }, text);
}

async function dropImage(page: Page, x: number, y: number) {
  await page.evaluate(
    async ([color, px, py]) => {
      const c = document.createElement("canvas");
      c.width = 200;
      c.height = 100;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = color as string;
      ctx.fillRect(0, 0, 200, 100);
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/png"));
      const dt = new DataTransfer();
      dt.items.add(new File([blob], "gate.png", { type: "image/png" }));
      const init = {
        dataTransfer: dt,
        clientX: px as number,
        clientY: py as number,
        bubbles: true,
        cancelable: true,
      };
      const target = document.querySelector(".react-flow")!;
      target.dispatchEvent(new DragEvent("dragover", init));
      target.dispatchEvent(new DragEvent("drop", init));
    },
    [IMAGE_COLOR, x, y],
  );
}

test("Gate 3: flowchart + mind map + notes + image; save, reopen, byte-equal, export 1x and 2x", async ({
  page,
}) => {
  test.setTimeout(90_000);
  mkdirSync(OUT, { recursive: true });
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
  const box = (await page.locator(".react-flow").boundingBox())!;

  // Flowchart, top left: Start -> Check? (diamond) -> Done, from the keyboard.
  await page.keyboard.press("r");
  await page.mouse.click(box.x + 200, box.y + 90);
  await page.keyboard.type("Start");
  await page.keyboard.press("Control+ArrowDown");
  await page.keyboard.type("Check");
  await page.keyboard.press("Control+ArrowDown");
  await page.keyboard.type("Done");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  // Mind map, right: M, a click, a root and three branches with children (Tab and Enter only).
  await page.keyboard.press("m");
  await page.mouse.click(box.x + 800, box.y + 230);
  await expect(page.getByTestId("text-editor")).toBeFocused();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("Plan");
  for (const [i, name] of ["Ideas", "Tasks", "Risks"].entries()) {
    if (i === 0) await page.keyboard.press("Tab");
    else {
      await page.keyboard.press("Enter"); // leaves editing
      await page.keyboard.press("Enter"); // adds the sibling
    }
    await page.keyboard.type(name);
  }
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  // Sticky notes, bottom left: three lines pasted as text.
  await page.mouse.move(box.x + 520, box.y + 730);
  await paste(page, "Call the client\nDraft the brief\nBook the room");
  await page.keyboard.press("Escape");

  // An image, bottom right.
  await dropImage(page, box.x + 900, box.y + 600);
  await expect.poll(() => counts(page).then((c) => c.image ?? 0)).toBe(1);
  await page.keyboard.press("Escape");

  const c = await counts(page);
  expect(c.shape).toBe(3);
  expect(c.connector).toBe(2);
  expect(c.mindmap).toBe(1);
  expect(c.sticky).toBe(3);
  expect(c.image).toBe(1);
  await page.keyboard.press("Shift+Digit1");
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${IMG}/gate3-canvas.png` });

  // Save, empty the board ("close"), reopen from Recent.
  await page.getByTestId("menu-file").click();
  await page.getByTestId("menu-save").click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __vt: Vt }).__vt.ui.getState().filePath))
    .not.toBeNull();
  const saved = await stubJson(page);
  await page.evaluate(() =>
    (window as unknown as { __vt: Vt }).__vt.board.getState().load({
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
  await expect.poll(() => counts(page)).toEqual(c);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${IMG}/gate3-reopened.png` });

  // Save again without editing: board.json must be byte-equal except for the viewport.
  await page.getByTestId("menu-file").click();
  await page.getByTestId("menu-save").click();
  expect(normalized(await stubJson(page))).toBe(normalized(saved));
  writeFileSync(`${OUT}/board.json`, saved);

  // Export the whole board at 1x and 2x.
  for (const scale of [1, 2] as const) {
    await page.keyboard.press("Control+Shift+E");
    const dialog = page.getByTestId("export-dialog");
    await expect(dialog).toBeVisible();
    await page.getByTestId("export-scope-board").click();
    await page.getByTestId(`export-scale-${scale}`).click();
    await page.getByTestId("export-background-canvas").click();
    const size = (await page.getByTestId("export-size").textContent())!;
    if (scale === 2) await page.screenshot({ path: `${IMG}/gate3-export-dialog.png` });
    await page.getByTestId("export-save").click();
    await expect(dialog).toBeHidden();
    const sent = await page.evaluate(async () => {
      const stub = await import(/* @vite-ignore */ ["", "src", "rpc", "browserStub.ts"].join("/"));
      return stub.stubState.exports.at(-1)!.request as { svg: string; widthPx: number; heightPx: number };
    });
    const [, w, h] = /^(\d+) × (\d+) px$/.exec(size)!;
    expect([sent.widthPx, sent.heightPx]).toEqual([Number(w), Number(h)]);
    for (const word of ["Start", "Check", "Done", "Plan", "Ideas", "Call the client", "Book the room"])
      expect(sent.svg).toContain(word);
    expect(sent.svg).toMatch(/<image[^>]+href="data:image\/png;base64,/);
    writeFileSync(`${OUT}/board-${scale}x.svg`, sent.svg);
    writeFileSync(`${OUT}/board-${scale}x.json`, JSON.stringify({ w: Number(w), h: Number(h), scale }));
  }
});
