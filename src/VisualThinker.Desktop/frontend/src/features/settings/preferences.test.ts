import { afterEach, expect, test, vi } from "vitest";
import { useUiStore } from "@/store/uiStore";
import { applyPreferences, followSystemTheme, resolveTheme } from "./preferences";

afterEach(() => vi.restoreAllMocks());

function fakeMedia(initialDark: boolean) {
  let dark = initialDark;
  const listeners = new Set<() => void>();
  vi.stubGlobal(
    "matchMedia",
    () =>
      ({
        get matches() {
          return dark;
        },
        addEventListener: (_: string, f: () => void) => listeners.add(f),
        removeEventListener: (_: string, f: () => void) => listeners.delete(f),
      }) as unknown as MediaQueryList,
  );
  return {
    set(next: boolean) {
      dark = next;
      listeners.forEach((f) => f());
    },
    count: () => listeners.size,
  };
}

test("explicit light and dark win over the OS; anything else follows it", () => {
  fakeMedia(true);
  expect(resolveTheme("light")).toBe("light");
  expect(resolveTheme("dark")).toBe("dark");
  expect(resolveTheme("system")).toBe("dark");
});

test("applyPreferences records the setting, the resolved theme and the html class", () => {
  fakeMedia(false);
  applyPreferences({ theme: "dark", language: "en" });
  expect(useUiStore.getState()).toMatchObject({ theme: "dark", themeSetting: "dark" });
  expect(document.documentElement.classList.contains("dark")).toBe(true);
  applyPreferences({ theme: "system", language: "en" });
  expect(useUiStore.getState()).toMatchObject({ theme: "light", themeSetting: "system" });
  expect(document.documentElement.classList.contains("dark")).toBe(false);
});

test("while the setting is system the theme follows the OS; an explicit setting ignores it", () => {
  const media = fakeMedia(false);
  applyPreferences({ theme: "system", language: "en" });
  const stop = followSystemTheme();
  media.set(true);
  expect(useUiStore.getState().theme).toBe("dark");
  applyPreferences({ theme: "light", language: "en" });
  media.set(false);
  media.set(true);
  expect(useUiStore.getState().theme).toBe("light");
  stop();
  expect(media.count()).toBe(0);
});

test("a named theme sets its mode, chrome variables and canvas neutrals; plain light restores them", async () => {
  fakeMedia(false);
  const { NEUTRALS } = await import("@/features/color/palette");
  applyPreferences({ theme: "nord", language: "en" });
  expect(useUiStore.getState()).toMatchObject({ theme: "dark", themeSetting: "nord" });
  expect(document.documentElement.classList.contains("dark")).toBe(true);
  expect(document.documentElement.style.getPropertyValue("--background")).not.toBe("");
  expect(NEUTRALS.dark.canvas).toBe("#2E3440");
  applyPreferences({ theme: "light", language: "en" });
  expect(document.documentElement.style.getPropertyValue("--background")).toBe("");
  expect(NEUTRALS.dark.canvas).toBe("#1C1D22");
  applyPreferences({ theme: "bogus", language: "en" });
  expect(useUiStore.getState().themeSetting).toBe("system");
});
