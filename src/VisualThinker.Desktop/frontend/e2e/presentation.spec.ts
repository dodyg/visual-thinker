import { expect, test } from "@playwright/test";

test("a custom frame reveals its contents locally and in standalone HTML without sharing notes", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
  await page.evaluate(async () => {
    const items = "/src/store/actions/items.ts",
      edges = "/src/store/actions/connectors.ts",
      ui = "/src/store/uiStore.ts";
    const { addShape, setLabel } = await import(items);
    const a = addShape("roundedRectangle", 180, 220, "sky");
    const b = addShape("diamond", 420, 220, "tangerine");
    const c = addShape("pill", 670, 220, "teal");
    const d = addShape("rectangle", 410, 460);
    for (const [id, t] of [
      [a, "Draft"],
      [b, "Approved?"],
      [c, "Publish"],
      [d, "Confidential"],
    ])
      setLabel(id, [{ t }]);
    const { addConnector } = await import(edges);
    addConnector({ itemId: a }, { itemId: b });
    addConnector({ itemId: b }, { itemId: c });
    (await import(ui)).useUiStore.getState().setSelection([a, b, c]);
  });
  const byId = (id: string) => page.getByTestId(id);
  await byId("menu-slideshow").click();
  await byId("menu-slides").click();
  await byId("slide-hide-4").click();
  await byId("frame-add").click();
  await byId("frame-name").fill("Review process");
  await byId("slide-notes").fill("Private speaker cue");
  await byId("slide-transition").selectOption("cut");
  await byId("slide-reveal").check();
  await byId("slide-spotlight").check();
  await expect(byId("slide-thumb-5")).toBeVisible();
  await byId("slide-play-5").click();
  await expect(byId("present-status")).toContainText("Review process");
  await expect(byId("reveal-count")).toContainText("1/3");
  await expect(byId("slide-spotlight")).toBeAttached();
  await expect(byId("present-notes")).toHaveCount(0);
  await byId("toggle-notes").click();
  await expect(byId("present-notes")).toHaveText(/Private speaker cue/);
  await page.keyboard.press("ArrowRight");
  await expect(byId("reveal-count")).toContainText("2/3");
  await page.keyboard.press("ArrowLeft");
  await expect(byId("reveal-count")).toContainText("1/3");
  await byId("present-exit").click();
  await byId("slides-pdf").click();
  await byId("menu-file").click();
  await byId("menu-export-presentation").click();
  const requests = await page.evaluate(async () => {
    const stub = "/src/rpc/browserStub.ts";
    return (await import(stub)).stubState.exports;
  });
  expect(JSON.stringify(requests)).not.toMatch(/Private speaker cue|Confidential/);
  expect(requests[0].kind).toBe("pdf");
  expect(requests[0].request.frames).toHaveLength(5);
  expect(requests[0].request.frames[1].w).toBeLessThan(200);
  const html = requests[1].request.content;
  const viewer = await page.context().newPage();
  await viewer.route("http://127.0.0.1:5174/deck", (route) =>
    route.fulfill({ contentType: "text/html", body: html }),
  );
  await viewer.goto("http://127.0.0.1:5174/deck");
  await viewer.keyboard.press("End");
  await expect(viewer.locator("#name")).toHaveText("Review process");
  await expect(viewer.locator("#count")).toContainText("1/3");
  await expect(viewer.locator("[data-layer]:visible")).toHaveCount(1);
  await viewer.keyboard.press("ArrowRight");
  await expect(viewer.locator("[data-layer]:visible")).toHaveCount(3);
  await viewer.keyboard.press("ArrowRight");
  await expect(viewer.locator("[data-layer]:visible")).toHaveCount(5);
});
