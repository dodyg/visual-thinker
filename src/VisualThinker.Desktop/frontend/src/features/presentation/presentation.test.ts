import { beforeEach, describe, expect, test, vi } from "vitest";
import { setMeasurerForTests } from "@/canvas/measurer";
import type { Measurer } from "@/geometry/text";
import { DEFAULT_SIZES, defaultShapeStyleFor, emptyDocState } from "@/model/defaults";
import type { DocState, MindMapItem, ShapeItem, StickyItem } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { buildMindMap } from "@/store/actions/importDoc";
import { moveSlide, resetSlidePlan, setSlideHidden } from "@/store/actions/slidePlan";
import {
  gotoSlide,
  handlePresentationKey,
  nextSlide,
  plannedSlides,
  previousSlide,
  startPresentation,
  stopPresentation,
} from "./presentation";
import { handleKey } from "@/features/shortcuts/keymap";
import { buildSlides, MIN_SLIDE, moveEntry, planSlides } from "./slides";
import { buildBoardPresentationHtml } from "./exportHtml";
import * as assets from "@/features/files/assets";

vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));

const measurer: Measurer = { width: (t, f) => [...t].length * f.sizePx * 0.6 };
const labels = { overview: "Overview", map: "Map", image: "Image", item: "Item" };

function shape(id: string, x: number, y: number, text: string): ShapeItem {
  return {
    id,
    type: "shape",
    kind: "rectangle",
    x,
    y,
    ...DEFAULT_SIZES.rectangle,
    style: defaultShapeStyleFor("rectangle"),
    label: text ? [{ t: text }] : [],
    autoGrow: false,
  };
}

const note = (id: string, x: number, y: number, text: string): StickyItem => ({
  id,
  type: "sticky",
  x,
  y,
  w: 200,
  h: 200,
  color: "butter",
  label: [{ t: text }],
  font: "inter",
});

function docWith(...items: (ShapeItem | StickyItem | MindMapItem)[]): DocState {
  const d = emptyDocState();
  for (const i of items) {
    d.items[i.id] = i;
    d.order.push(i.id);
  }
  return d;
}

beforeEach(() => {
  setMeasurerForTests(measurer);
  useBoardStore.getState().load(emptyDocState());
  useUiStore.setState({ presentation: null, selection: new Set(), language: "en" });
});

describe("buildSlides", () => {
  test("an empty board has no slides", () => {
    expect(buildSlides(emptyDocState(), measurer, labels)).toEqual([]);
  });

  test("a single item is one slide, at least the minimum size, centred on the item", () => {
    const slides = buildSlides(docWith(shape("a", 100, 100, "Only")), measurer, labels);
    expect(slides).toHaveLength(1);
    const { rect } = slides[0]!;
    expect(slides[0]!.title).toBe("Only");
    expect(rect.w).toBeGreaterThanOrEqual(MIN_SLIDE.w);
    expect(rect.h).toBeGreaterThanOrEqual(MIN_SLIDE.h);
    expect(rect.x + rect.w / 2).toBeCloseTo(100 + 80, 0);
  });

  test("several items give an overview first, then reading order (rows top to bottom, then left to right)", () => {
    const slides = buildSlides(
      docWith(shape("c", 400, 400, "Third row"), shape("b", 400, 0, "Right"), shape("a", 0, 10, "Left"), note("n", 0, 800, "Note")),
      measurer,
      labels,
    );
    expect(slides.map((s) => s.title)).toEqual(["Overview", "Left", "Right", "Third row", "Note"]);
  });

  test("shapes without text are skipped, but notes always count", () => {
    const slides = buildSlides(docWith(shape("a", 0, 0, ""), shape("b", 300, 0, "Named")), measurer, labels);
    expect(slides.map((s) => s.title)).toEqual(["Named"]);
  });

  test("a mind map is a slide for the whole map, then one per main branch", () => {
    const map = buildMindMap(
      {
        text: "Plan",
        children: [
          { text: "Goals", children: [{ text: "Ship", children: [] }] },
          { text: "Risks", children: [] },
        ],
      },
      0,
      0,
    );
    const slides = buildSlides(docWith(map), measurer, labels);
    expect(slides.map((s) => s.title)).toEqual(["Overview", "Plan", "Goals", "Risks"]);
    // A branch slide shows less than the whole map.
    const whole = slides[1]!.rect;
    const goals = slides[2]!.rect;
    expect(goals.w * goals.h).toBeLessThanOrEqual(whole.w * whole.h);
  });

  test("a map with one branch is not split further", () => {
    const map = buildMindMap({ text: "Solo", children: [{ text: "Only", children: [] }] }, 0, 0);
    expect(buildSlides(docWith(map), measurer, labels).map((s) => s.title)).toEqual(["Solo"]);
  });
});

describe("presentation HTML privacy", () => {
  function render(doc: DocState) {
    useBoardStore.getState().load(doc);
    const result = buildBoardPresentationHtml("Test");
    if ("error" in result) throw new Error(result.error);
    return result.html;
  }

  test("excludes hidden notes, images and attached connector labels even in the overview", () => {
    const doc = docWith(shape("a", 0, 0, "Public"), note("b", 99999, 0, "Confidential"));
    doc.items.photo = { type: "image", id: "photo", x: 0, y: 0, w: 90, h: 90, assetId: "private" };
    doc.items.edge = {
      type: "connector", id: "edge", source: { itemId: "a" }, target: { itemId: "b" },
      routing: "straight", start: "none", end: "arrow", stroke: "#000000", strokeWidth: 2,
      strokeStyle: "solid", label: { text: [{ t: "SecretEdge" }], t: 0.5 },
    };
    doc.order.push("photo", "edge");
    doc.slidePlan = { order: ["item:a", "overview"], hidden: ["item:b", "item:photo"] };
    const lookup = vi.spyOn(assets, "assetDataUri").mockReturnValue("data:image/png;base64,c2VjcmV0");
    try {
      const html = render(doc);
      expect(html).toContain("Public");
      expect(html).toContain("Overview");
      expect(html).not.toMatch(/Confidential|SecretEdge|c2VjcmV0|<image/);
      expect(lookup).not.toHaveBeenCalled();
      expect(useBoardStore.getState().doc.order).toEqual(["a", "b", "photo", "edge"]);
    } finally {
      lookup.mockRestore();
    }
  });

  test("prunes hidden subtrees from every frame and keeps the remaining branch slide", () => {
    const map = buildMindMap({
      text: "Plan", children: [
        { text: "Private", children: [{ text: "Secret", children: [] }] },
        { text: "Public", children: [] },
      ],
    }, 0, 0);
    const doc = docWith(map, shape("a", 500, 0, "Other"));
    const branch = buildSlides(doc, measurer, labels).find((s) => s.title === "Private")!;
    const html = render({ ...doc, slidePlan: { order: [], hidden: [branch.key] } });
    expect(html).not.toMatch(/Private|Secret/);
    expect(html).toContain('"title":"Public"');
    expect(html).toContain('"title":"Plan"');
    const withoutMap = render({ ...doc, slidePlan: { order: [], hidden: [`map:${map.id}`] } });
    expect(withoutMap).not.toMatch(/Private|Secret|Plan|Public/);
    expect(withoutMap).toContain("Other");
  });
});

describe("presenting", () => {
  test("a map reveals its topics with their branches, and reverses steps across slides", () => {
    const map = buildMindMap({text:"Plan",children:[{text:"Build",children:[]},{text:"Test",children:[]}]},0,0);
    const doc = docWith(map);
    const key = "map:" + map.id;
    doc.slidePlan = {order:[],hidden:[],transition:"slow",details:[{key,notes:"Private",spotlight:true,reveal:true}]};
    useBoardStore.getState().load(doc);
    startPresentation(false,key);
    const show = ()=>useUiStore.getState().presentation!;
    expect(show().duration).toBe(900);
    expect(show().slides[1]?.steps).toHaveLength(3);
    expect(show().picture?.svg).toContain('data-layer=');
    expect(JSON.stringify(show())).not.toContain("Private");
    nextSlide();
    nextSlide();
    expect(show()).toMatchObject({index:1,step:2});
    nextSlide();
    expect(show()).toMatchObject({index:2,step:0});
    previousSlide();
    expect(show()).toMatchObject({index:1,step:2});
    stopPresentation();
  });
  test("starting with an empty board does nothing", () => {
    expect(startPresentation()).toBe(false);
    expect(useUiStore.getState().presentation).toBeNull();
  });

  test("starting clears the selection and shows the first slide; stepping stays within the slides", () => {
    useBoardStore.getState().load(docWith(shape("a", 0, 0, "A"), shape("b", 400, 0, "B")));
    useUiStore.getState().setSelection(["a"]);
    expect(startPresentation()).toBe(true);
    const p = () => useUiStore.getState().presentation!;
    expect(useUiStore.getState().selection.size).toBe(0);
    expect(p().slides.map((s) => s.title)).toEqual(["Overview", "A", "B"]);
    expect(p().index).toBe(0);
    previousSlide();
    expect(p().index).toBe(0);
    nextSlide();
    nextSlide();
    nextSlide();
    expect(p().index).toBe(2);
    gotoSlide(0);
    expect(p().index).toBe(0);
    stopPresentation();
    expect(useUiStore.getState().presentation).toBeNull();
  });

  test("presenting the selection shows only the selected items, and needs a selection", () => {
    useBoardStore.getState().load(docWith(shape("a", 0, 0, "A"), shape("b", 400, 0, "B"), shape("c", 800, 0, "C")));
    expect(startPresentation(true)).toBe(false);
    expect(useUiStore.getState().presentation).toBeNull();

    useUiStore.getState().setSelection(["a", "c"]);
    expect(startPresentation(true)).toBe(true);
    expect(useUiStore.getState().presentation!.slides.map((s) => s.title)).toEqual(["Overview", "A", "C"]);
    stopPresentation();

    useUiStore.getState().setSelection(["b"]);
    startPresentation(true);
    expect(useUiStore.getState().presentation!.slides.map((s) => s.title)).toEqual(["B"]);
  });

  test("F5 presents the whole board and Shift+F5 only the selection", () => {
    useBoardStore.getState().load(docWith(shape("a", 0, 0, "A"), shape("b", 400, 0, "B")));
    const press = (shiftKey: boolean) =>
      handleKey({ key: "F5", ctrlKey: false, metaKey: false, shiftKey, altKey: false, target: document.body });
    const titles = () => useUiStore.getState().presentation?.slides.map((s) => s.title);

    expect(press(true)).toBe(true); // nothing selected: refused, with a message
    expect(titles()).toBeUndefined();
    useUiStore.getState().setSelection(["b"]);
    press(true);
    expect(titles()).toEqual(["B"]);
    stopPresentation();
    useUiStore.getState().setSelection(["b"]);
    press(false);
    expect(titles()).toEqual(["Overview", "A", "B"]);
  });

  test("keys step, jump and exit; everything else is ignored", () => {
    useBoardStore.getState().load(docWith(shape("a", 0, 0, "A"), shape("b", 400, 0, "B")));
    startPresentation();
    const key = (k: string, extra: Partial<KeyboardEvent> = {}) =>
      handlePresentationKey({ key: k, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...extra });
    const index = () => useUiStore.getState().presentation?.index;

    expect(key("ArrowRight")).toBe(true);
    expect(index()).toBe(1);
    expect(key(" ")).toBe(true);
    expect(index()).toBe(2);
    expect(key(" ", { shiftKey: true })).toBe(true);
    expect(index()).toBe(1);
    expect(key("Home")).toBe(true);
    expect(index()).toBe(0);
    expect(key("End")).toBe(true);
    expect(index()).toBe(2);
    expect(key("Delete")).toBe(false); // nothing on the board can be changed
    expect(key("z", { ctrlKey: true })).toBe(false);
    expect(key("Escape")).toBe(true);
    expect(useUiStore.getState().presentation).toBeNull();
  });
});

describe("slide plan", () => {
  const three = () => docWith(shape("a", 0, 0, "A"), shape("b", 400, 0, "B"), shape("c", 800, 0, "C"));
  const keys = () => plannedSlides().map((e) => e.slide.key);
  const titles = () => plannedSlides().map((e) => (e.hidden ? `(${e.slide.title})` : e.slide.title));

  test("slides have stable keys and no plan means the generated order", () => {
    useBoardStore.getState().load(three());
    expect(keys()).toEqual(["overview", "item:a", "item:b", "item:c"]);
  });

  test("moving, hiding and resetting are saved in the board and undoable", () => {
    useBoardStore.getState().load(three());
    moveSlide(plannedSlides(), 3, 1); // C up to second place
    expect(titles()).toEqual(["Overview", "C", "A", "B"]);
    setSlideHidden(plannedSlides(), 2, true); // hide A
    expect(titles()).toEqual(["Overview", "C", "(A)", "B"]);
    expect(useBoardStore.getState().doc.slidePlan?.hidden).toEqual(["item:a"]);

    useBoardStore.getState().undo();
    expect(titles()).toEqual(["Overview", "C", "A", "B"]);
    useBoardStore.getState().undo();
    expect(titles()).toEqual(["Overview", "A", "B", "C"]);
    expect(useBoardStore.getState().doc.slidePlan).toBeUndefined();

    useBoardStore.getState().redo();
    resetSlidePlan();
    expect(useBoardStore.getState().doc.slidePlan).toBeUndefined();
    expect(titles()).toEqual(["Overview", "A", "B", "C"]);
  });

  test("new slides go to the end, and slides that are gone are ignored", () => {
    useBoardStore.getState().load(three());
    moveSlide(plannedSlides(), 3, 1);
    useBoardStore.getState().apply("Add", (d) => {
      d.items.d = shape("d", 1200, 0, "D");
      d.order.push("d");
      delete d.items.a;
      d.order = d.order.filter((id) => id !== "a");
    });
    expect(titles()).toEqual(["Overview", "C", "B", "D"]);
  });

  test("presenting follows the plan, skips hidden slides and can start from one", () => {
    useBoardStore.getState().load(three());
    moveSlide(plannedSlides(), 3, 1);
    setSlideHidden(plannedSlides(), 2, true);
    expect(startPresentation()).toBe(true);
    expect(useUiStore.getState().presentation!.slides.map((s) => s.title)).toEqual(["Overview", "C", "B"]);
    stopPresentation();

    startPresentation(false, "item:b");
    expect(useUiStore.getState().presentation!.index).toBe(2);
    stopPresentation();
    startPresentation(false, "item:a"); // hidden: starts at the first slide
    expect(useUiStore.getState().presentation!.index).toBe(0);
    stopPresentation();

    // Presenting the selection keeps the chosen order but ignores which are hidden.
    useUiStore.getState().setSelection(["a", "c"]);
    startPresentation(true);
    expect(useUiStore.getState().presentation!.slides.map((s) => s.title)).toEqual(["Overview", "C", "A"]);
  });

  test("with every slide hidden nothing starts", () => {
    useBoardStore.getState().load(docWith(shape("a", 0, 0, "A")));
    setSlideHidden(plannedSlides(), 0, true);
    expect(startPresentation()).toBe(false);
  });

  test("planSlides and moveEntry are pure helpers", () => {
    const slides = ["x", "y", "z"].map((key) => ({ key, title: key, rect: { x: 0, y: 0, w: 1, h: 1 } }));
    expect(planSlides(slides, { order: ["z", "gone", "x"], hidden: ["x"] }).map((e) => [e.slide.key, e.hidden])).toEqual([
      ["z", false],
      ["x", true],
      ["y", false],
    ]);
    expect(moveEntry([1, 2, 3, 4], 0, 2)).toEqual([2, 3, 1, 4]);
    expect(moveEntry([1, 2, 3], 1, 9)).toEqual([1, 2, 3]);
  });
});
