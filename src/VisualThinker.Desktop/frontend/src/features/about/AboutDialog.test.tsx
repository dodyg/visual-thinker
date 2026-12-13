import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { useUiStore } from "@/store/uiStore";
import { AboutDialog } from "./AboutDialog";
import { CREDITS } from "./credits";

beforeEach(() => useUiStore.setState({ aboutOpen: false }));
afterEach(cleanup);

test("stays closed until opened", () => {
  render(<AboutDialog />);
  expect(screen.queryByTestId("about-dialog")).toBeNull();
});

test("lists every direct dependency when open", () => {
  useUiStore.setState({ aboutOpen: true });
  render(<AboutDialog />);
  for (const c of CREDITS) expect(screen.getByText(c.name)).toBeTruthy();
});

test("credits are unique and use https GitHub addresses", () => {
  expect(new Set(CREDITS.map((c) => c.name)).size).toBe(CREDITS.length);
  for (const c of CREDITS) expect(c.url).toMatch(/^https:\/\/github\.com\/[^/]+\/[^/]+$/);
});
