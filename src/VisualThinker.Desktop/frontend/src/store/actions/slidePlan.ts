// Edits to the presentation's slide plan (order and hidden slides), saved in the board as one undo step each.
import { moveEntry, planOf, type PlannedSlide } from "@/features/presentation/slides";
import type { SlidePlan } from "@/model/types";
import { useBoardStore } from "../boardStore";

function save(plan: SlidePlan | undefined, label: string): void {
  useBoardStore.getState().apply(label, (d) => {
    if (plan) d.slidePlan = plan;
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
  save(planOf(list.map((e, i) => (i === index ? { ...e, hidden } : e))), hidden ? "Hide slide" : "Show slide");
}

/** Goes back to the automatic order with every slide shown. */
export function resetSlidePlan(): void {
  if (useBoardStore.getState().doc.slidePlan) save(undefined, "Reset slide order");
}
