import { newId } from "@/model/ids";
import type { SlideDetails, SlideFrame } from "@/model/types";
// Edits to the presentation's slide plan (order and hidden slides), saved in the board as one undo step each.
import { moveEntry, planOf, type PlannedSlide } from "@/features/presentation/slides";
import type { SlidePlan } from "@/model/types";
import { useBoardStore } from "../boardStore";

function save(plan: SlidePlan | undefined, label: string): void {
  useBoardStore.getState().apply(label, (d) => {
    const merged = { ...d.slidePlan, ...(plan ?? { order: [], hidden: [] }) };
    if (plan || merged.frames?.length || merged.details?.length || merged.transition) d.slidePlan = merged;
    else delete d.slidePlan;
  });
}

/** Moves a slide within the list as it now stands. */
export function moveSlide(list: readonly PlannedSlide[], from: number, to: number): void {
  const next = moveEntry(list, from, to);
  if (next.every((e, i) => e === list[i])) return;
  save(planOf(next), "Reorder slides");
}

/** Leaves a slide out of the presentation, or puts it back. */
export function setSlideHidden(list: readonly PlannedSlide[], index: number, hidden: boolean): void {
  if (!list[index] || list[index]!.hidden === hidden) return;
  save(
    planOf(list.map((e, i) => (i === index ? { ...e, hidden } : e))),
    hidden ? "Hide slide" : "Show slide",
  );
}

/** Goes back to the automatic order with every slide shown. */
export function resetSlidePlan(): void {
  if (useBoardStore.getState().doc.slidePlan) save(undefined, "Reset slide order");
}

function change(label: string, fn: (plan: SlidePlan) => void) {
  useBoardStore.getState().apply(label, (d) => fn((d.slidePlan ??= { order: [], hidden: [] })));
}

export function addFrame(title: string, rect: SlideFrame["rect"], list: PlannedSlide[]) {
  const key = "frame:" + newId();
  change("Add slide frame", (plan) => {
    (plan.frames ??= []).push({ key, title, rect });
    plan.order = [...list.map((e) => e.slide.key), key];
  });
  return key;
}

export function editFrame(key: string, patch: Partial<Pick<SlideFrame, "title" | "rect">>) {
  change("Edit slide frame", (plan) => {
    const frame = plan.frames?.find((f) => f.key === key);
    if (frame) Object.assign(frame, patch);
  });
}

export function removeFrame(key: string) {
  change("Remove slide frame", (plan) => {
    if (plan.frames) plan.frames = plan.frames.filter((f) => f.key !== key);
    if (plan.details) plan.details = plan.details.filter((d) => d.key !== key);
    plan.order = plan.order.filter((k) => k !== key);
    plan.hidden = plan.hidden.filter((k) => k !== key);
  });
}

export function editSlide(key: string, patch: Partial<Omit<SlideDetails, "key">>) {
  change("Edit slide", (plan) => {
    const details = (plan.details ??= []);
    const found = details.find((d) => d.key === key);
    if (found) Object.assign(found, patch);
    else details.push({ key, ...patch });
  });
}

export function setTransition(value: NonNullable<SlidePlan["transition"]>) {
  change("Change slide transition", (plan) => {
    plan.transition = value;
  });
}
