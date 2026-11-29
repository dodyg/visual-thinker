import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setMeasurerForTests } from "@/canvas/measurer";
import type { Measurer } from "@/geometry/text";
import { DEFAULT_SIZES, defaultShapeStyleFor, emptyDocState } from "@/model/defaults";
import type { ShapeItem } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { SlidesPanel } from "./SlidesPanel";

vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));

const measurer: Measurer = { width: (t, f) => [...t].length * f.sizePx * 0.6 };

const shape = (id: string, x: number, text: string): ShapeItem => ({
  id,
  type: "shape",
  kind: "rectangle",
  x,
  y: 0,
  ...DEFAULT_SIZES.rectangle,
  style: defaultShapeStyleFor("rectangle"),
  label: [{ t: text }],
  autoGrow: false,
});

const titles = () => screen.getAllByTestId(/^slide-title-/).map((b) => b.textContent);

beforeEach(() => {
  setMeasurerForTests(measurer);
  const d = emptyDocState();
  for (const s of [shape("a", 0, "A"), shape("b", 400, "B"), shape("c", 800, "C")]) {
    d.items[s.id] = s;
    d.order.push(s.id);
  }
  useBoardStore.getState().load(d);
  useUiStore.setState({ slidesPanelOpen: true, presentation: null, language: "en" });
});
afterEach(() => {
  cleanup();
  setMeasurerForTests(null);
});

test("lists the slides, and the arrows, keyboard and hide button change the plan", () => {
  render(<SlidesPanel />);
  expect(titles()).toEqual(["Overview", "A", "B", "C"]);
  expect(screen.getByRole("status").textContent).toBe("4 of 4 shown");

  fireEvent.click(screen.getByTestId("slide-down-1")); // A down
  expect(titles()).toEqual(["Overview", "B", "A", "C"]);

  fireEvent.keyDown(screen.getByTestId("slide-row-3"), { key: "ArrowUp", altKey: true }); // C up
  expect(titles()).toEqual(["Overview", "B", "C", "A"]);

  fireEvent.click(screen.getByTestId("slide-hide-1")); // hide B
  expect(screen.getByRole("status").textContent).toBe("3 of 4 shown");
  expect((screen.getByTestId("slide-play-1") as HTMLButtonElement).disabled).toBe(true);

  fireEvent.click(screen.getByTestId("slides-reset"));
  expect(titles()).toEqual(["Overview", "A", "B", "C"]);
  expect(screen.getByRole("status").textContent).toBe("4 of 4 shown");
});

test("dragging a row onto another moves it there", () => {
  render(<SlidesPanel />);
  const data = new Map<string, string>();
  const dataTransfer = { setData: (k: string, v: string) => data.set(k, v), effectAllowed: "" };
  fireEvent.dragStart(screen.getByTestId("slide-row-3"), { dataTransfer });
  fireEvent.dragOver(screen.getByTestId("slide-row-1"), { dataTransfer });
  fireEvent.drop(screen.getByTestId("slide-row-1"), { dataTransfer });
  expect(titles()).toEqual(["Overview", "C", "A", "B"]);
});

test("the play button starts the show from that slide", () => {
  render(<SlidesPanel />);
  fireEvent.click(screen.getByTestId("slide-play-2")); // B
  const p = useUiStore.getState().presentation!;
  expect(p.slides[p.index]!.title).toBe("B");
});

test("it is closed by its button, and absent while presenting", () => {
  const { rerender } = render(<SlidesPanel />);
  useUiStore.setState({ presentation: { slides: [], index: 0 } });
  rerender(<SlidesPanel />);
  expect(screen.queryByTestId("slides-panel")).toBeNull();
  useUiStore.setState({ presentation: null });
  rerender(<SlidesPanel />);
  fireEvent.click(screen.getByTestId("slides-close"));
  expect(useUiStore.getState().slidesPanelOpen).toBe(false);
});
