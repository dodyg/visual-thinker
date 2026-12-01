import { expect, test, type Page } from "@playwright/test";

async function openImport(page: Page) {
  await page.goto("/");
  await page.getByTestId("menu-file").click();
  await page.getByTestId("menu-import").click();
}

test("skipped statements are visible before insertion and can be corrected in place", async ({ page }) => {
  await openImport(page);
  const editor = page.getByTestId("import-text");
  const warnings = page.getByTestId("import-skipped");
  const run = page.getByTestId("import-run");
  await editor.fill("%% comment\nflowchart TD\n\n  A -->");
  await expect(run).toBeDisabled();
  await expect(warnings).toContainText("Line 4");
  await editor.fill("graph TD\nA --> B; C -->");
  await expect(run).toHaveText("Import supported parts");
  await expect(page.locator(".react-flow__node")).toHaveCount(0);
  await warnings.getByRole("button", { name: /Line 2/ }).click();
  await expect(editor).toBeFocused();
  await page.keyboard.insertText("B --> C");
  await expect(editor).toHaveValue("graph TD\nA --> B; B --> C");
  await expect(warnings).toHaveCount(0);
  await expect(run).toHaveText("Import");
  await run.click();
  await expect(page.getByTestId("import-dialog")).toHaveCount(0);
  await expect(page.locator(".react-flow__node-shape")).toHaveCount(3);
  await expect(page.locator(".react-flow__edge-connector")).toHaveCount(2);
});

test("a picked file previews every skip and imports only its supported statements once", async ({ page }) => {
  await openImport(page);
  await page.evaluate(async () => {
    const path = "/src/rpc/browserStub.ts";
    const { stubCommands } = await import(path);
    stubCommands["exporter.importText"] = () => ({
      status: "ok",
      fileName: "partial.mmd",
      error: null,
      text: ["flowchart LR", "A --> B; C --> D ???", ...Array(5).fill("style A fill:red")].join("\r\n"),
    });
  });
  await page.getByTestId("import-open-file").click();
  const warnings = page.getByTestId("import-skipped");
  await expect(warnings.getByRole("listitem")).toHaveCount(6);
  await expect(warnings.getByRole("listitem").last()).toContainText("Line 7");
  await expect(page.locator(".react-flow__node")).toHaveCount(0);
  await page.getByRole("button", { name: "Import supported parts" }).click();
  await expect(page.getByTestId("import-dialog")).toHaveCount(0);
  await expect(page.locator(".react-flow__node-shape")).toHaveCount(2);
  await expect(page.locator(".react-flow__edge-connector")).toHaveCount(1);
  await page.keyboard.press("Control+z");
  await expect(page.locator(".react-flow__node")).toHaveCount(0);
});
