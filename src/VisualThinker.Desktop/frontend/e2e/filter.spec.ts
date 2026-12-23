import { expect, test } from "@playwright/test";

test("filtering by text hides nodes and their branches without changing the board", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("tool-palette")).toBeVisible();
  await page.waitForFunction(() => "__vt" in window);
  await page.evaluate(async () => {
    const path = "/src/store/actions/mindmap.ts";
    const { addMindMap, updateMap } = await import(path);
    const { mapId, rootId } = addMindMap(400, 300, "Projects");
    updateMap(mapId, "Seed", (map: import("../src/model/types").MindMapItem) => ({
      ...map,
      topics: {
        ...map.topics,
        a: { id: "a", parentId: rootId, order: 0, label: [{ t: "Alpha" }], icon: "star" },
        a1: { id: "a1", parentId: "a", order: 0, label: [{ t: "Target" }] },
        b: { id: "b", parentId: rootId, order: 1, label: [{ t: "Beta" }] },
      },
    }));
  });
  const topics = page.locator(".react-flow__node-topic:visible");
  await expect(topics).toHaveCount(4);

  await page.getByTestId("tool-filter").click();
  await page.getByTestId("filter-text").fill("target");
  await expect(topics).toHaveCount(3);
  await expect(page.locator(".react-flow__node.filter-context")).toHaveCount(2);
  await expect(page.getByTestId("filter-status")).toHaveText("Hiding 1 of 4 nodes");

  await page.getByTestId("filter-mode").getByRole("radio", { name: "Hide" }).click();
  await expect(topics).toHaveCount(3);
  await expect(page.getByTestId("topic-a1")).toBeHidden();

  await page.getByTestId("filter-text").fill("");
  await page.getByTestId("filter-mode").getByRole("radio", { name: "Show only" }).click();
  await page.getByTestId("filter-icon-icon:star").click();
  await expect(page.getByTestId("filter-status")).toHaveText("Hiding 2 of 4 nodes");
  await expect(page.getByTestId("topic-b")).toBeHidden();

  await page.getByTestId("filter-panel").getByRole("button", { name: "Close" }).click();
  await page.getByTestId("filter-reminder").getByRole("button", { name: "Clear filter" }).click();
  await expect(topics).toHaveCount(4);
});
