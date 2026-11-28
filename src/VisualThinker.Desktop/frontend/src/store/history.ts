import type { DocState } from "@/model/types";

/** Spec asks for at least 200 undo steps; we keep 300. */
export const HISTORY_LIMIT = 300;

export function pushPast(past: DocState[], snapshot: DocState): DocState[] {
  const next = [...past, snapshot];
  return next.length > HISTORY_LIMIT ? next.slice(next.length - HISTORY_LIMIT) : next;
}
