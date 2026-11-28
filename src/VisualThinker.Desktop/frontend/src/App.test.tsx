import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { App } from "./App";

test("App renders the tool palette and the canvas area", () => {
  render(<App />);
  expect(screen.getByTestId("tool-palette")).toBeTruthy();
  expect(screen.getByTestId("canvas")).toBeTruthy();
});
