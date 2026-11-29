// The only module that knows the on-disk shape. In memory the store uses records; on disk, arrays.
import { migrate } from "./migrate";
import type { BoardDoc, DocState } from "./types";

export function docToState(doc: BoardDoc): DocState {
  const state: DocState = {
    items: Object.fromEntries(doc.items.map((i) => [i.id, i])),
    order: doc.items.map((i) => i.id),
    groups: Object.fromEntries(doc.groups.map((g) => [g.id, g])),
    assets: Object.fromEntries(doc.assets.map((a) => [a.id, a])),
    canvas: doc.canvas,
  };
  if (doc.exportOptions) state.exportOptions = doc.exportOptions;
  if (doc.exportedTheme) state.exportedTheme = doc.exportedTheme;
  if (doc.lastStickyColor) state.lastStickyColor = doc.lastStickyColor;
  if (doc.slidePlan) state.slidePlan = doc.slidePlan;
  return state;
}

export function stateToDoc(state: DocState, app: { name: string; version: string }): BoardDoc {
  const doc: BoardDoc = {
    schemaVersion: 1,
    app,
    canvas: state.canvas,
    items: state.order.flatMap((id) => {
      const item = state.items[id];
      return item ? [item] : [];
    }),
    groups: Object.values(state.groups),
    assets: Object.values(state.assets),
  };
  if (state.exportOptions) doc.exportOptions = state.exportOptions;
  if (state.exportedTheme) doc.exportedTheme = state.exportedTheme;
  if (state.lastStickyColor) doc.lastStickyColor = state.lastStickyColor;
  if (state.slidePlan) doc.slidePlan = state.slidePlan;
  return doc;
}

/** Object keys in alphabetical order (arrays keep theirs), so equal documents always give equal bytes. */
function sortKeys(_key: string, value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/** Canonical JSON: saving, opening and saving again yields the same bytes (Gate 1), whatever order keys were built in. */
export function serialize(state: DocState, app: { name: string; version: string }): string {
  return JSON.stringify(stateToDoc(state, app), sortKeys);
}

/** Parses, migrates and validates board JSON. Throws on invalid JSON, non-objects or too-new files. */
export function deserialize(json: string): { state: DocState; warnings: string[] } {
  const { doc, warnings } = migrate(JSON.parse(json));
  return { state: docToState(doc), warnings };
}
