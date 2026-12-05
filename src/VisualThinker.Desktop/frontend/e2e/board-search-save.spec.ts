import { expect, test, type Page } from "@playwright/test";

async function ready(page: Page) {
  await page.goto("/");
  await expect(page.getByTestId("tool-palette")).toBeVisible();
  await page.waitForFunction(() => "__vt" in window);
}

test("find cycles through rich labels and hidden topics and Escape restores the viewport", async ({
  page,
}) => {
  await ready(page);
  await page.evaluate(async () => {
    const path = "/src/store/actions/mindmap.ts";
    const { addMindMap, updateMap } = await import(path);
    const { mapId, rootId } = addMindMap(3200, 1000, "Match root");
    updateMap(mapId, "Seed branch", (map: import("../src/model/types").MindMapItem) => ({
      ...map,
      topics: {
        ...map.topics,
        [rootId]: { ...map.topics[rootId], collapsed: true },
        child: { id: "child", parentId: rootId, order: 0, label: [{ t: "Ma" }, { t: "tch child", b: true }] },
      },
    }));
  });
  const viewport = page.locator(".react-flow__viewport");
  const origin = await viewport.evaluate((el) => getComputedStyle(el).transform);
  await page.keyboard.press("Control+f");
  const search = page.getByRole("searchbox");
  await expect(search).toBeFocused();
  await search.fill("MATCH");
  const child = page.getByRole("button", { name: "Mind map topic Match child" });
  await child.click();
  await expect(page.getByRole("search")).toContainText("2 of 2");
  await search.press("ArrowDown");
  await expect(page.getByRole("button", { name: "Mind map topic Match root" })).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page.getByRole("search")).toContainText("1 of 2");
  await expect(page.locator(".react-flow__viewport-portal .outline-blue-500")).toBeVisible();
  await expect.poll(() => viewport.evaluate((el) => getComputedStyle(el).transform)).not.toBe(origin);
  await search.press("Enter");
  await expect(page.getByRole("search")).toContainText("2 of 2");
  await expect(page.locator(".react-flow__node-topic")).toHaveCount(2);
  await search.press("Shift+Enter");
  await expect(page.getByRole("search")).toContainText("1 of 2");
  await search.press("Escape");
  await expect(search).toHaveCount(0);
  await expect.poll(() => viewport.evaluate((el) => getComputedStyle(el).transform)).toBe(origin);
});

for (const action of ["Retry", "Save as…"]) {
  test(`an autosave failure persists until ${action} succeeds`, async ({ page }) => {
    await ready(page);
    await page.evaluate(async () => {
      const rpc = "/src/rpc/browserStub.ts";
      const { stubCommands, stubState } = await import(rpc);
      const save = stubCommands["board.autosave"];
      stubCommands["board.autosave"] = () => {
        stubCommands["board.autosave"] = save;
        return { status: "error", error: { message: "Disk full", code: "io" }, target: null };
      };
      stubState.nextDialogPath = null;
      const path = "/src/store/actions/mindmap.ts";
      (await import(path)).addMindMap(80, 90, "Work to preserve");
    });
    await expect(page.getByRole("alert").filter({ hasText: "Disk full" })).toBeVisible();
    await page.getByRole("button", { name: "Save as…" }).click();
    await expect(page.getByRole("button", { name: "Retry" })).toBeEnabled();
    await page.evaluate(async () => {
      const rpc = "/src/rpc/browserStub.ts";
      (await import(rpc)).stubState.nextDialogPath = "new.board";
    });
    await page.getByRole("button", { name: action }).click();
    await expect(page.getByRole("button", { name: "Retry" })).toHaveCount(0);
    expect(
      await page.evaluate(async () => {
        const rpc = "/src/rpc/browserStub.ts";
        const { stubState } = await import(rpc);
        return (
          stubState.files.get("new.board")?.json.includes("Work to preserve") ||
          stubState.autosaves.length > 0
        );
      }),
    ).toBe(true);
  });
}

test("Retry repeats a failed Save As even after autosave wrote a recovery copy", async ({ page }) => {
  await ready(page);
  await page.evaluate(async () => {
    const path = "/src/rpc/browserStub.ts";
    const { stubCommands, stubState } = await import(path);
    const save = stubCommands["board.saveBoardAs"];
    stubCommands["board.saveBoardAs"] = () => {
      stubCommands["board.saveBoardAs"] = save;
      throw new Error("Destination unavailable");
    };
    stubState.nextDialogPath = "chosen.board";
    const actions = "/src/store/actions/mindmap.ts";
    (await import(actions)).addMindMap(100, 80, "Current revision");
  });
  await page.keyboard.press("Control+Shift+s");
  await expect(page.getByRole("alert").filter({ hasText: "Destination unavailable" })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const path = "/src/rpc/browserStub.ts";
        return (await import(path)).stubState.autosaves.length;
      }),
    )
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("button", { name: "Retry" })).toHaveCount(0);
  expect(
    await page.evaluate(async () => {
      const path = "/src/rpc/browserStub.ts";
      return (await import(path)).stubState.files.get("chosen.board")?.json;
    }),
  ).toContain("Current revision");
});
