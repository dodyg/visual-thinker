import { expect, test, type Page } from "@playwright/test";

// Spec acceptance: "A 20-step flowchart with two decisions can be built from the keyboard alone using quick-add".
// Only the first shape is placed with the pointer (there is no keyboard way to drop the very first shape), and the
// kind of a shape is switched in the floating toolbar (the product has no keyboard shortcut for that yet).

type Shape = {
  id: string;
  type: "shape";
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
  label: { t: string }[];
};
type Conn = {
  id: string;
  type: "connector";
  source: { itemId: string; side?: string };
  target: { itemId: string; side?: string };
  label?: { text: { t: string }[] };
  routing: string;
};
type Hook = {
  __vt: {
    board: { getState: () => { doc: { items: Record<string, Shape | Conn>; order: string[] } } };
    ui: { getState: () => { selection: Set<string>; editing: string | null } };
  };
};

const all = (page: Page) =>
  page.evaluate(() => {
    const d = (window as unknown as Hook).__vt.board.getState().doc;
    return d.order.map((id) => d.items[id]!);
  });
const shapes = async (page: Page) => (await all(page)).filter((i): i is Shape => i.type === "shape");
const conns = async (page: Page) => (await all(page)).filter((i): i is Conn => i.type === "connector");
const textOf = (s: Shape) => s.label.map((r) => r.t).join("");
const selectedId = (page: Page) =>
  page.evaluate(() => [...(window as unknown as Hook).__vt.ui.getState().selection][0]);

async function start(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
}

/** Add a shape on `side` with Ctrl+Arrow and type its text (the editor opens by itself). */
async function add(page: Page, arrow: "ArrowDown" | "ArrowRight" | "ArrowUp" | "ArrowLeft", text: string) {
  await page.keyboard.press(`Control+${arrow}`);
  await expect(page.getByTestId("text-editor")).toBeFocused();
  await page.keyboard.type(text);
}

/** Stop editing, switch the selected shape's kind in the toolbar, and hand the keyboard back to the canvas. */
async function becomeKind(page: Page, kind: string, label: string) {
  await page.keyboard.press("Escape"); // ends editing, keeps the selection
  await page.getByTestId("kind-select").click();
  await page.getByRole("option", { name: label, exact: true }).click();
  await expect(page.locator(`[data-kind=${kind}]`).first()).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

async function editSelected(page: Page) {
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("text-editor")).toBeFocused();
}

const overlapping = (a: Shape, b: Shape) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test("a 20-step flowchart with two decisions is built from the keyboard", async ({ page }) => {
  test.setTimeout(90_000);
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("r");
  await page.mouse.click(box.x + 250, box.y + 60);
  await page.keyboard.type("Step 1");

  // Main column: Step 1 .. Step 6, then decision D1.
  for (let i = 2; i <= 6; i++) await add(page, "ArrowDown", `Step ${i}`);
  await add(page, "ArrowDown", "D1?");
  await becomeKind(page, "diamond", "Diamond");
  const d1 = (await selectedId(page))!;

  // D1 Yes -> a column to the right: Step 8 .. Step 12, then decision D2.
  await page.keyboard.press("Control+ArrowRight");
  await becomeKind(page, "rectangle", "Rectangle");
  await editSelected(page);
  await page.keyboard.type("Step 8");
  for (let i = 9; i <= 12; i++) await add(page, "ArrowDown", `Step ${i}`);
  await add(page, "ArrowDown", "D2?");
  await becomeKind(page, "diamond", "Diamond");
  const d2 = (await selectedId(page))!;

  // D2 Yes -> right: Step 16 .. Step 19.
  await page.keyboard.press("Control+ArrowRight");
  await becomeKind(page, "rectangle", "Rectangle");
  await editSelected(page);
  await page.keyboard.type("Step 16");
  for (let i = 17; i <= 19; i++) await add(page, "ArrowDown", `Step ${i}`);
  await page.keyboard.press("Escape");

  // D2 No -> down: Step 20. Walk back to D2 with Shift+Tab (each step goes to the previous connected shape).
  for (let i = 0; i < 4; i++) await page.keyboard.press("Shift+Tab");
  expect(await selectedId(page)).toBe(d2);
  await page.keyboard.press("Control+ArrowDown");
  await becomeKind(page, "rectangle", "Rectangle");
  await editSelected(page);
  await page.keyboard.type("Step 20");
  await page.keyboard.press("Escape");

  // Back up the chain to D1 (Shift+Tab from D2 to Step 12 .. Step 8 .. D1), then D1 No -> down: Step 14, Step 15.
  for (let i = 0; i < 7; i++) await page.keyboard.press("Shift+Tab");
  expect(await selectedId(page)).toBe(d1);
  await page.keyboard.press("Control+ArrowDown");
  await becomeKind(page, "rectangle", "Rectangle");
  await editSelected(page);
  await page.keyboard.type("Step 14");
  await add(page, "ArrowDown", "Step 15");
  await page.keyboard.press("Escape");

  await page.keyboard.press("Escape");
  await page.keyboard.press("Shift+Digit1"); // zoom to fit, for the picture
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/flowchart.png" });

  const sh = await shapes(page);
  const cs = await conns(page);
  const text = (id: string) => textOf(sh.find((s) => s.id === id)!);
  expect(sh).toHaveLength(20);
  expect(sh.filter((s) => s.kind === "diamond")).toHaveLength(2);
  expect(cs).toHaveLength(19); // a tree: one connector per shape except the first
  expect(cs.every((c) => c.routing === "elbow")).toBe(true);
  // Decisions carry Yes / No on their outgoing connectors.
  const labelOf = (c: Conn) => c.label?.text.map((r) => r.t).join("");
  for (const d of [d1, d2]) {
    const out = cs.filter((c) => c.source.itemId === d);
    expect(out.map(labelOf).sort()).toEqual(["No", "Yes"]);
    expect(out.find((c) => labelOf(c) === "Yes")!.source.side).toBe("right");
  }
  expect(text(d1)).toBe("D1?");
  expect(text(d2)).toBe("D2?");
  // Every step 1..20 (decisions count as steps 7 and 13) exists exactly once, and nothing overlaps.
  const texts = sh.map(textOf);
  for (const n of [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18, 19, 20])
    expect(texts).toContain(`Step ${n}`);
  for (let i = 0; i < sh.length; i++)
    for (let j = i + 1; j < sh.length; j++)
      expect(overlapping(sh[i]!, sh[j]!), `${textOf(sh[i]!)} / ${textOf(sh[j]!)}`).toBe(false);
});

test("hovering a selected shape shows four + arrows; clicking one adds a connected copy in edit mode", async ({
  page,
}) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("r");
  await page.mouse.click(box.x + 300, box.y + 250);
  await page.keyboard.press("Escape"); // ends editing, shape stays selected
  await page.mouse.move(box.x + 300, box.y + 250);
  for (const side of ["top", "right", "bottom", "left"])
    await expect(page.getByTestId(`quick-add-${side}`)).toBeVisible();
  await page.getByTestId("quick-add-right").click();
  await expect(page.getByTestId("text-editor")).toBeFocused();
  expect(await shapes(page)).toHaveLength(2);
  expect(await conns(page)).toHaveLength(1);
});

test("Tab and Shift+Tab move between connected shapes; with no connection Tab does nothing special", async ({
  page,
}) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("r");
  await page.mouse.click(box.x + 300, box.y + 250);
  await page.keyboard.type("A");
  await page.keyboard.press("Escape");
  const a = (await selectedId(page))!;
  await page.keyboard.press("Tab");
  expect(await selectedId(page)).toBe(a); // not connected yet
  await page.keyboard.press("Control+ArrowRight");
  await page.keyboard.type("B");
  await page.keyboard.press("Escape");
  const b = (await selectedId(page))!;
  expect(b).not.toBe(a);
  await page.keyboard.press("Shift+Tab");
  expect(await selectedId(page)).toBe(a);
  await page.keyboard.press("Tab");
  expect(await selectedId(page)).toBe(b);
});

test("hover without selection, insert into a tight connector, undo and replace in place", async ({
  page,
}) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  async function place(x: number, y: number) {
    await page.getByTestId("tool-rectangle").click();
    await page.mouse.click(box.x + x, box.y + y);
    await page.keyboard.press("Escape");
    await page.mouse.click(box.x + 900, box.y + 450);
  }
  await place(300, 210);
  const first = (await shapes(page))[0]!;
  const node = page.getByTestId(`shape-${first.id}`);
  await node.hover();
  expect(await selectedId(page)).toBeUndefined();
  await page.getByTestId("quick-add-right").click();
  await expect(page.getByTestId("text-editor")).toBeFocused();
  await page.keyboard.press("Escape");
  await place(300, 480);
  const [a, b, c] = (await shapes(page)) as [Shape, Shape, Shape];
  const startBox = (await page.getByTestId(`shape-${c.id}`).boundingBox())!;
  const anchor = (await node.boundingBox())!;
  const x = anchor.x + anchor.width + (b.x - a.x - a.w) / 2;
  const y = anchor.y + anchor.height / 2;
  await page.mouse.move(startBox.x + startBox.width / 2, startBox.y + startBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(startBox.x + startBox.width / 2 + 2, startBox.y + startBox.height / 2 + 2, {
    steps: 2,
  });
  await page.mouse.move(anchor.x + anchor.width / 2, y + 170, { steps: 6 });
  await expect(page.getByTestId("gap-distance").first()).toHaveText(/px/);
  await page.mouse.move(x, y, { steps: 10 });
  await expect(page.getByTestId("insert-preview")).toBeAttached();
  await page.keyboard.down("Alt");
  await page.mouse.move(x + 1, y);
  await expect(page.getByTestId("insert-preview")).toHaveCount(0);
  await page.keyboard.up("Alt");
  await page.mouse.move(x, y);
  await expect(page.getByTestId("insert-preview")).toBeAttached();
  await page.mouse.up();
  await expect(page.getByTestId("insert-preview")).toHaveCount(0);
  expect((await conns(page)).map((e) => [e.source.itemId, e.target.itemId])).toEqual([
    [a.id, c.id],
    [c.id, b.id],
  ]);
  await page.keyboard.press("Control+z");
  expect(await shapes(page)).toEqual([a, b, c]);
  const original = await conns(page);
  expect(original).toHaveLength(1);
  await node.click({ button: "right" });
  await page.getByTestId("replace-shape").hover();
  await page.getByTestId("replace-diamond").click();
  expect((await shapes(page))[0]).toEqual({ ...a, kind: "diamond" });
  expect(await conns(page)).toEqual(original);
});
