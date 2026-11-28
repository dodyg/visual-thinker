import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { App } from "./App";

test("App renders the toolbar and canvas areas", () => {
  render(<App />);
  expect(screen.getByTestId("toolbar")).toBeTruthy();
  expect(screen.getByTestId("canvas")).toBeTruthy();
});
