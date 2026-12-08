import { expect, test, type Page } from "@playwright/test";

// P3-03: a mind map renders from the model, the root drags the whole map, other topics re-parent by drag.

type Topic = { id: string; parentId: string | null; order: number; label: { t: string }[] };
type Map = {
  id: string;
  type: "mindmap";
  x: number;
  y: number;
  rootId: string;
  topics: Record<string, Topic>;
};
type Hook = {
  __vt: {
    board: {
      getState: () => {
        doc: { items: Record<string, Map | { type: string }>; order: string[] };
        apply: (label: string, fn: (d: { items: Record<string, Map> }) => void) => void;
        undo: () => Promise<void> | void;
      };
    };
    ui: { getState: () => { selection: Set<string>; topic: { mapId: string; topicId: string } | null } };
  };
};

const theMap = (page: Page) =>
  page.evaluate(() => {
    const d = (window as unknown as Hook).__vt.board.getState().doc;
    return Object.values(d.items).find((i) => i.type === "mindmap") as Map | undefined;
  });

async function start(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
}

/** Adds topics to the map under their parents (labels are the ids). */
async function seed(page: Page, spec: [string, string][]) {
  await page.evaluate((pairs) => {
    const vt = (window as unknown as Hook).__vt.board.getState();
    const mapId = Object.keys(vt.doc.items).find((k) => vt.doc.items[k]!.type === "mindmap")!;
    vt.apply("seed", (d) => {
      const m = d.items[mapId]!;
      const counts: Record<string, number> = {};
      for (const [id, parent] of pairs) {
        const p = parent === "root" ? m.rootId : parent;
        counts[p] = counts[p] ?? 0;
        m.topics[id] = { id, parentId: p, order: counts[p]++, label: [{ t: id }] };
      }
    });
  }, spec);
}

const topic = (page: Page, id: string) => page.getByTestId(`topic-${id}`);

async function drag(page: Page, from: string, to: { x: number; y: number }) {
  const box = (await topic(page, from).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  return async () => page.mouse.up();
}

async function center(page: Page, id: string) {
  const b = (await topic(page, id).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

test("M places a map with a root in edit mode; topics and branches render", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("m");
  await page.mouse.click(box.x + 400, box.y + 300);
  await expect(page.getByTestId("text-editor")).toBeFocused();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("Hub");
  await page.keyboard.press("Escape");
  let m = (await theMap(page))!;
  expect(m.topics[m.rootId]!.label.map((r) => r.t).join("")).toBe("Hub");

  await seed(page, [
    ["a", "root"],
    ["b", "root"],
    ["c", "root"],
    ["a1", "a"],
  ]);
  await expect(page.locator("[data-topic-key]")).toHaveCount(5);
  await expect(page.locator(".react-flow__edge")).toHaveCount(4);
  await page.screenshot({ path: "test-results/mindmap.png" });
  m = (await theMap(page))!;
  expect(Object.keys(m.topics)).toHaveLength(5);
});

test("dragging the root moves the whole map; one undo puts it back", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("m");
  await page.mouse.click(box.x + 400, box.y + 300);
  await page.keyboard.press("Escape");
  await seed(page, [
    ["a", "root"],
    ["b", "root"],
  ]);
  const before = (await theMap(page))!;
  const a0 = await center(page, "a");
  const root = await center(page, before.rootId);
  const up = await drag(page, before.rootId, { x: root.x + 120, y: root.y + 80 });
  await up();
  const after = (await theMap(page))!;
  expect(after.x - before.x).toBeGreaterThan(80);
  expect(after.y - before.y).toBeGreaterThan(50);
  // The branches came along (the 150 ms glide may still be running, so poll).
  await expect.poll(async () => (await center(page, "a")).x - a0.x).toBeGreaterThan(80);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await theMap(page))!.x).toBe(before.x);
});

test("dragging a topic onto another re-parents it; refused and empty drops snap back", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("m");
  await page.mouse.click(box.x + 400, box.y + 300);
  await page.keyboard.press("Escape");
  await seed(page, [
    ["a", "root"],
    ["b", "root"],
    ["c", "root"],
    ["a1", "a"],
  ]);
  const parentOf = async (id: string) => (await theMap(page))!.topics[id]!.parentId;
  const mapRoot = (await theMap(page))!.rootId;
  expect(await parentOf("c")).toBe(mapRoot);

  // c onto b: the drop target is highlighted while hovering, and the branch moves on release.
  await page.getByTestId("topic-c").click();
  const panel = page.getByTestId("map-toolbar");
  await expect(panel).toBeVisible();
  let up = await drag(page, "c", await center(page, "b"));
  await expect(panel).toBeHidden();
  await expect(page.getByTestId("topic-drop-target")).toBeVisible();
  await up();
  expect(await parentOf("c")).toBe("b");
  await expect(panel).toBeHidden(); // stays hidden after the drop
  await page.getByTestId("topic-c").click();
  await expect(panel).toBeVisible(); // selecting again shows it

  // a onto its own child a1: refused, nothing changes.
  up = await drag(page, "a", await center(page, "a1"));
  await expect(page.getByTestId("topic-drop-target")).toHaveCount(0);
  await up();
  expect(await parentOf("a")).toBe(mapRoot);

  // b dropped on empty canvas: snaps back, no free positioning.
  up = await drag(page, "b", { x: box.x + 120, y: box.y + 120 });
  await up();
  expect(await parentOf("b")).toBe(mapRoot);

  // The re-parent is one undo step.
  await page.keyboard.press("Control+z");
  await expect.poll(parentOf.bind(null, "c")).toBe(mapRoot);
});

test("dragging a topic onto the edge of a sibling reorders it instead of nesting", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("m");
  await page.mouse.click(box.x + 400, box.y + 300);
  await page.keyboard.press("Escape");
  await seed(page, [
    ["a", "root"],
    ["b", "root"],
    ["c", "root"],
  ]);
  const order = async () => {
    const m = (await theMap(page))!;
    return Object.values(m.topics)
      .filter((t) => t.parentId === m.rootId)
      .sort((x, y) => x.order - y.order)
      .map((t) => t.id);
  };
  const before = await order();
  expect(before).toEqual(["a", "b", "c"]);

  // c onto the top edge of a: a drop line shows, and c lands first.
  const a = (await topic(page, "a").boundingBox())!;
  let up = await drag(page, "c", { x: a.x + a.width / 2, y: a.y + 2 });
  await expect(page.getByTestId("topic-drop-line")).toHaveAttribute("data-place", "before");
  await expect(page.getByTestId("topic-drop-target")).toHaveCount(0);
  await up();
  expect(await order()).toEqual(["c", "a", "b"]);

  // a onto the bottom edge of b: a lands after b, still a child of the root.
  await expect(async () => {
    const first = await topic(page, "b").boundingBox();
    await page.waitForTimeout(100);
    expect(await topic(page, "b").boundingBox()).toEqual(first); // the relayout has settled
  }).toPass();
  const b = (await topic(page, "b").boundingBox())!;
  up = await drag(page, "a", { x: b.x + b.width / 2, y: b.y + b.height - 2 });
  await expect(page.getByTestId("topic-drop-line")).toHaveAttribute("data-place", "after");
  await up();
  expect(await order()).toEqual(["c", "b", "a"]);

  // One undo puts the last move back.
  await page.keyboard.press("Control+z");
  await expect.poll(order).toEqual(["c", "a", "b"]);
});

test("navigating topics by keyboard hides the format panel until a click selects again", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("m");
  await page.mouse.click(box.x + 400, box.y + 300);
  await page.keyboard.press("Escape");
  await seed(page, [
    ["a", "root"],
    ["b", "root"],
  ]);
  const panel = page.getByTestId("map-toolbar");
  await topic(page, "a").click();
  await expect(panel).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowRight");
  await expect(panel).toBeHidden();
  await topic(page, "b").click();
  await expect(panel).toBeVisible();
});

test("F6 brings back a format panel hidden by keyboard navigation and focuses it", async ({ page }) => {
  await start(page);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("m");
  await page.mouse.click(box.x + 400, box.y + 300);
  await page.keyboard.press("Escape");
  await seed(page, [["a", "root"]]);
  const panel = page.getByTestId("map-toolbar");
  await topic(page, "a").click();
  await page.keyboard.press("ArrowLeft");
  await expect(panel).toBeHidden();
  await page.keyboard.press("F6");
  await expect(panel).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[role="toolbar"]') !== null)).toBe(true);
  await page.keyboard.press("Escape"); // back to the canvas
  await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("canvas");
});
