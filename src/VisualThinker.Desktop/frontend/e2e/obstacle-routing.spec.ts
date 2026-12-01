import { expect, test } from "@playwright/test";

test("an elbow reroutes during a shape drag and the exported SVG follows the canvas", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("tool-palette")).toBeVisible();
  const { edgeId, blocker } = await page.evaluate(async () => {
    const items = "/src/store/actions/items.ts";
    const edges = "/src/store/actions/connectors.ts";
    const { addShape } = await import(items);
    const { addConnector } = await import(edges);
    const source = addShape("rectangle", 200, 240);
    const target = addShape("rectangle", 840, 240);
    const blocker = addShape("rectangle", 520, 440);
    const edgeId = addConnector(
      { itemId: source },
      { itemId: target },
      { routing: "elbow", end: "triangle" },
    );
    return { edgeId, blocker };
  });
  const path = page.getByTestId(`connector-${edgeId}`).locator("g > path").first();
  const direct = await path.getAttribute("d");
  const box = (await page.locator(`.react-flow__node[data-id="${blocker}"]`).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 200, { steps: 10 });
  await expect(path).not.toHaveAttribute("d", direct!);
  const detour = await path.getAttribute("d");
  const exported = await page.evaluate(async () => {
    const actions = "/src/features/export/exportActions.ts";
    const options = "/src/features/export/exportOptions.ts";
    const { svg } = (await import(actions)).buildSvg(
      (await import(options)).defaultExportOptions(false, "light"),
    );
    return [...new DOMParser().parseFromString(svg, "image/svg+xml").querySelectorAll("path")].map((p) =>
      p.getAttribute("d"),
    );
  });
  expect(exported).toContain(detour);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect(path).toHaveAttribute("d", direct!);
});
