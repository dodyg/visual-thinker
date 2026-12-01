import { expect, test, type Page } from "@playwright/test";

// Spec acceptance (P3-04): a 50-topic mind map is typed with Tab / Enter only; it comes out balanced, branches
// collapse, and each "add and type" is one undo step. The first map is placed with M and a click.

type Topic = { id: string; parentId: string | null; order: number; label: { t: string }[] };
type MapItem = { id: string; type: "mindmap"; rootId: string; topics: Record<string, Topic> };
type Hook = {
  __vt: {
    board: { getState: () => { doc: { items: Record<string, { type: string }> } } };
    ui: { getState: () => { topic: { mapId: string; topicId: string } | null } };
  };
};

const theMap = (page: Page) =>
  page.evaluate(() => {
    const d = (window as unknown as Hook).__vt.board.getState().doc;
    return Object.values(d.items).find((i) => i.type === "mindmap") as unknown as MapItem;
  });
const selectedTopic = (page: Page) =>
  page.evaluate(() => (window as unknown as Hook).__vt.ui.getState().topic?.topicId ?? null);
const textOf = (t: Topic) => t.label.map((r) => r.t).join("");

async function start(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("m");
  await page.mouse.click(box.x + 600, box.y + 360);
  await expect(page.getByTestId("text-editor")).toBeFocused();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("Root");
  await page.keyboard.press("Escape");
}

/** Which way the parent is from a topic: Left when it sits right of the root, else Right. */
async function towardsParent(page: Page, topicId: string, rootId: string) {
  const a = (await page.getByTestId(`topic-${topicId}`).boundingBox())!;
  const r = (await page.getByTestId(`topic-${rootId}`).boundingBox())!;
  return a.x + a.width / 2 >= r.x + r.width / 2 ? "ArrowLeft" : "ArrowRight";
}

test("a 50-topic map is typed with Tab and Enter only; balanced, collapsible", async ({ page }) => {
  test.setTimeout(120_000);
  await start(page);
  const rootId = (await theMap(page)).rootId;

  // Seven first-level branches: Tab adds the first child of the root, Enter adds the next ones.
  await page.keyboard.press("Tab");
  await page.keyboard.type("B1");
  for (let b = 2; b <= 7; b++) {
    await page.keyboard.press("Enter"); // leaves editing
    await page.keyboard.press("Enter"); // adds the sibling
    await page.keyboard.type(`B${b}`);
  }
  await page.keyboard.press("Escape");

  // Six children under each branch, from B7 up to B1 (Up goes to the previous sibling).
  for (let b = 7; b >= 1; b--) {
    await page.keyboard.press("Tab");
    await page.keyboard.type(`B${b}-1`);
    for (let c = 2; c <= 6; c++) {
      await page.keyboard.press("Enter");
      await page.keyboard.press("Enter");
      await page.keyboard.type(`B${b}-${c}`);
    }
    await page.keyboard.press("Escape");
    const here = (await selectedTopic(page))!;
    await page.keyboard.press(await towardsParent(page, here, rootId)); // back to B_b
    if (b > 1) await page.keyboard.press("ArrowUp"); // to B_(b-1)
  }

  const map = await theMap(page);
  const topics = Object.values(map.topics);
  expect(topics).toHaveLength(50);
  expect(textOf(map.topics[(await selectedTopic(page))!]!)).toBe("B1");
  for (let b = 1; b <= 7; b++) {
    const branch = topics.find((t) => textOf(t) === `B${b}`)!;
    expect(branch.parentId).toBe(rootId);
    expect(topics.filter((t) => t.parentId === branch.id)).toHaveLength(6);
  }

  // Balance: both sides carry topics and neither side is far ahead.
  await expect(page.locator("[data-topic-key]")).toHaveCount(50);
  const rootBox = (await page.getByTestId(`topic-${rootId}`).boundingBox())!;
  const mid = rootBox.x + rootBox.width / 2;
  let left = 0;
  let right = 0;
  for (const t of topics) {
    if (t.id === rootId) continue;
    const b = (await page.getByTestId(`topic-${t.id}`).boundingBox())!;
    if (b.x + b.width / 2 < mid) left++;
    else right++;
  }
  expect(left).toBeGreaterThan(0);
  expect(right).toBeGreaterThan(0);
  expect(Math.abs(left - right)).toBeLessThanOrEqual(7);

  // Collapse B1 with Ctrl+. : its six children go away and a badge shows; again expands.
  await page.keyboard.press("Control+.");
  await expect(page.locator("[data-topic-key]")).toHaveCount(44);
  await page.keyboard.press("Control+.");
  await expect(page.locator("[data-topic-key]")).toHaveCount(50);
  await page.screenshot({ path: "test-results/mindmap-50.png" });
});

test("each add-and-type is one undo step; Delete removes a branch; arrows navigate", async ({ page }) => {
  await start(page);
  const rootId = (await theMap(page)).rootId;
  await page.keyboard.press("Tab");
  await page.keyboard.type("One");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Two");
  await page.keyboard.press("Escape");
  expect(Object.keys((await theMap(page)).topics)).toHaveLength(3);

  // One undo removes "Two" together with its text; another removes "One".
  await page.keyboard.press("Control+z");
  let m = await theMap(page);
  expect(Object.values(m.topics).map(textOf).sort()).toEqual(["One", "Root"]);
  await page.keyboard.press("Control+Shift+z");
  m = await theMap(page);
  expect(Object.values(m.topics).map(textOf).sort()).toEqual(["One", "Root", "Two"]);

  // Up / Down move between siblings; Delete removes the branch and selects a neighbour.
  const id = (name: string) => Object.values(m.topics).find((t) => textOf(t) === name)!.id;
  await page.keyboard.press("Escape"); // keep the topic selected
  await page.evaluate(
    ([mapId, topicId]) => {
      const ui = (
        window as unknown as { __vt: { ui: { getState: () => { setTopic: (t: unknown) => void } } } }
      ).__vt.ui;
      ui.getState().setTopic({ mapId, topicId });
    },
    [m.id, id("One")],
  );
  await page.keyboard.press("ArrowDown");
  expect(await selectedTopic(page)).toBe(id("Two"));
  await page.keyboard.press("ArrowUp");
  expect(await selectedTopic(page)).toBe(id("One"));
  await page.keyboard.press("Delete");
  m = await theMap(page);
  expect(Object.values(m.topics).map(textOf).sort()).toEqual(["Root", "Two"]);
  expect(await selectedTopic(page)).toBe(id("Two"));

  // Delete on the root deletes the whole map.
  await page.evaluate(
    ([mapId, topicId]) => {
      const ui = (
        window as unknown as { __vt: { ui: { getState: () => { setTopic: (t: unknown) => void } } } }
      ).__vt.ui;
      ui.getState().setTopic({ mapId, topicId });
    },
    [m.id, rootId],
  );
  await page.keyboard.press("Delete");
  expect(
    await page.evaluate(() => Object.keys((window as never as Hook).__vt.board.getState().doc.items).length),
  ).toBe(0);
});
