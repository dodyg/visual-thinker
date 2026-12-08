import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// P4-07: axe-core on the main screen and the dialogs, in both themes. No serious or critical violations.

async function start(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
}

async function setTheme(page: Page, name: "Light" | "Dark") {
  await page.getByTestId("menu-view").click();
  await page.getByRole("menuitem", { name: "Theme" }).click();
  await page.getByRole("menuitemradio", { name: name }).click();
}

async function violations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).slice(0, 4).join(" | ")}`);
}

async function oneShape(page: Page) {
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.keyboard.press("r");
  await page.mouse.click(box.x + 300, box.y + 250);
  await page.keyboard.type("Label");
  await page.keyboard.press("Escape");
}

for (const theme of ["Light", "Dark"] as const) {
  test(`${theme}: main screen with a selected shape has no serious or critical violations`, async ({ page }) => {
    await start(page);
    await setTheme(page, theme);
    await oneShape(page);
    await expect(page.getByTestId("floating-toolbar")).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });

  test(`${theme}: export and shortcut dialogs have no serious or critical violations`, async ({ page }) => {
    await start(page);
    await setTheme(page, theme);
    await oneShape(page);
    await page.keyboard.press("Control+Shift+E");
    await expect(page.getByTestId("export-dialog")).toBeVisible();
    expect(await violations(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Shift+?");
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
}

test("F6 cycles focus between the tool palette, the canvas and the format bar; Escape returns to the canvas", async ({
  page,
}) => {
  await start(page);
  await oneShape(page);
  await expect(page.getByTestId("floating-toolbar")).toBeVisible();
  const where = () =>
    page.evaluate(() => {
      const a = document.activeElement;
      if (a?.closest('[data-testid="tool-palette"]')) return "palette";
      if (a?.closest('[role="toolbar"]')) return "format";
      if (a?.id === "canvas") return "canvas";
      return "other";
    });
  // Escape out of the editor leaves focus on the canvas with the shape still selected and the bar still showing.
  expect(await where()).toBe("canvas");
  await page.keyboard.press("F6");
  expect(await where()).toBe("format");
  await page.keyboard.press("F6");
  expect(await where()).toBe("palette");
  await page.keyboard.press("F6");
  expect(await where()).toBe("canvas");
  await page.keyboard.press("Shift+F6");
  expect(await where()).toBe("palette");
  await page.keyboard.press("Escape");
  expect(await where()).toBe("canvas");
  // Escape from the format bar closes the bar but keeps the selection and canvas focus; F6 brings the bar back.
  await page.keyboard.press("F6");
  expect(await where()).toBe("format");
  await page.keyboard.press("Escape");
  expect(await where()).toBe("canvas");
  await expect(page.getByTestId("floating-toolbar")).toBeHidden();
  await page.keyboard.press("F6");
  expect(await where()).toBe("format");
  await expect(page.getByTestId("floating-toolbar")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("floating-toolbar")).toBeHidden();
});

test("tool tooltips show the key, every control has a name, and focus is visible", async ({ page }) => {
  await start(page);
  await page.getByTestId("tool-rectangle").focus();
  await expect(page.getByRole("tooltip").first()).toContainText("(R)");
  const outline = await page.getByTestId("tool-rectangle").evaluate((el) => getComputedStyle(el).outlineStyle + getComputedStyle(el).boxShadow);
  expect(outline).not.toBe("nonenone");
  const unnamed = await page.evaluate(() =>
    [...document.querySelectorAll("button, [role=radio], [role=slider], input")]
      .filter((el) => !(el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || (el.textContent ?? "").trim() || el.getAttribute("title")))
      .map((el) => el.outerHTML.slice(0, 80)),
  );
  expect(unnamed).toEqual([]);
});

test("React Flow's own labels follow the UI language", async ({ page }) => {
  await start(page);
  await page.getByTestId("menu-view").click();
  await page.getByRole("menuitem", { name: "Language" }).click();
  await page.getByRole("menuitemradio", { name: "العربية" }).click();
  await expect(page.locator('[id^="react-flow__node-desc"]')).toContainText("اضغط");
});

test("reduced motion switches animations and transitions off", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await start(page);
  const duration = await page.getByTestId("tool-rectangle").evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(duration.split(",").every((d) => parseFloat(d) <= 0.001)).toBe(true);
});
