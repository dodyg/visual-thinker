import { itemGeometry } from "@/geometry/shapes";
import type { Measurer } from "@/geometry/text";
import { DEFAULT_SIZES } from "@/model/defaults";
import { generateShades } from "@/features/color/customColor";
import type { ColorRef, Hue, Id, ShapeItem, ShapeKind, ShapeStyle, TextStyle } from "@/model/types";
import { getMeasurer } from "@/canvas/measurer";
import { useBoardStore } from "../boardStore";
import { symbolById } from "@/features/library/symbols";
import { growShapes } from "./items";

type ShapeDraft = ShapeItem;

function eachShape(ids: Iterable<Id>, fn: (s: ShapeDraft) => void, label: string, m: Measurer) {
  const list = [...ids];
  useBoardStore.getState().apply(label, (d) => {
    for (const id of list) {
      const item = d.items[id];
      if (item?.type === "shape") fn(item as ShapeDraft);
    }
    growShapes(d, list, m);
  });
}

export function updateStyle(
  ids: Iterable<Id>,
  patch: Partial<Omit<ShapeStyle, "text">>,
  m = getMeasurer(),
): void {
  eachShape(ids, (s) => void Object.assign(s.style, patch), "Change style", m);
}

export function updateTextStyle(ids: Iterable<Id>, patch: Partial<TextStyle>, m = getMeasurer()): void {
  eachShape(ids, (s) => void Object.assign(s.style.text, patch), "Change text style", m);
}

/** Sets fill, stroke and the text default from one hue: Base (solid) fill, Strong stroke. */
export function setHue(ids: Iterable<Id>, hue: Hue, m = getMeasurer()): void {
  eachShape(
    ids,
    (s) => {
      if (s.kind !== "text") s.style.fill = `${hue}.base`;
      if (s.kind !== "text") s.style.stroke = `${hue}.strong`;
      delete s.style.text.color;
    },
    "Change colour",
    m,
  );
}

/** A custom colour: its generated Soft as the fill and Strong as the stroke (P4-01). */
export function setCustomColor(ids: Iterable<Id>, hex: string, m = getMeasurer()): void {
  const { soft, strong } = generateShades(hex);
  eachShape(
    ids,
    (s) => {
      if (s.kind !== "text") s.style.fill = soft as ColorRef;
      if (s.kind !== "text") s.style.stroke = strong as ColorRef;
      delete s.style.text.color;
    },
    "Change colour",
    m,
  );
}

/** Swaps a library icon for another one; a label that still shows the old icon's name follows it. */
export function setSymbol(ids: Iterable<Id>, symbol: string, m = getMeasurer()): void {
  const next = symbolById.get(symbol);
  if (!next) return;
  eachShape(
    ids,
    (s) => {
      if (!s.symbol) return;
      const old = symbolById.get(s.symbol);
      const text = s.label.map((r) => r.t).join("");
      s.symbol = symbol;
      if (old && text === old.name) s.label = [{ t: next.name }];
    },
    "Replace icon",
    m,
  );
}

/** Switches shape kind. Text shapes lose or gain fill and stroke so the switch is reversible in spirit. */
export function setShapeKind(ids: Iterable<Id>, kind: ShapeKind, m = getMeasurer()): void {
  eachShape(
    ids,
    (s) => {
      if (s.symbol) {
        delete s.symbol;
        if (s.style.stroke === "none" && s.style.fill === "none") s.style.stroke = "sky.strong";
      }
      if (kind === "text") {
        s.style.fill = "none";
        s.style.stroke = "none";
      } else if (s.kind === "text") {
        s.style.fill = "sky.soft";
        s.style.stroke = "sky.strong";
      }
      s.kind = kind;
      if (kind === "circle" || kind === "smallCircle") {
        const side = Math.min(s.w, s.h);
        s.x += (s.w - side) / 2;
        s.y += (s.h - side) / 2;
        s.w = side;
        s.h = side;
      } else if (s.w < 24 || s.h < 24) {
        Object.assign(s, DEFAULT_SIZES[kind]);
      }
    },
    "Change shape",
    m,
  );
}

/** Corner radius only has an effect on rounded rectangles, so switch kind when it is changed on a plain rectangle. */
export function setCornerRadius(
  ids: Iterable<Id>,
  radius: ShapeStyle["cornerRadius"],
  m = getMeasurer(),
): void {
  eachShape(
    ids,
    (s) => {
      s.style.cornerRadius = radius;
      if (radius > 0 && s.kind === "rectangle") s.kind = "roundedRectangle";
      if (radius === 0 && s.kind === "roundedRectangle") s.kind = "rectangle";
    },
    "Change corners",
    m,
  );
}

/** Text box of a shape right now, for editors that need to place themselves. */
export function textBoxOf(item: ShapeItem) {
  return itemGeometry(item).textBox;
}
