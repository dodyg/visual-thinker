import { produce, enableMapSet, type Draft } from "immer";
import { create } from "zustand";
import { emptyDocState } from "@/model/defaults";
import type { DocState } from "@/model/types";
import { pushPast } from "./history";

enableMapSet();

export interface BoardStore {
  doc: DocState;
  /** Incremented on every document change, including silent ones (viewport). Used for autosave. */
  revision: number;
  past: DocState[];
  future: DocState[];
  gestureBase: DocState | null;
  /** All undoable edits go through here (principle P-5). Identical results are not recorded. */
  apply(label: string, recipe: (d: Draft<DocState>) => void): void;
  /** Like apply, but never creates an undo step (e.g. persisting the viewport). */
  applySilent(recipe: (d: Draft<DocState>) => void): void;
  beginGesture(): void;
  endGesture(label: string): void;
  /** Drops everything done since beginGesture, leaving no undo step. */
  cancelGesture(): void;
  undo(): void;
  redo(): void;
  /** Replaces the document and clears history. */
  load(doc: DocState): void;
}

export const useBoardStore = create<BoardStore>()((set, get) => ({
  doc: emptyDocState(),
  revision: 0,
  past: [],
  future: [],
  gestureBase: null,

  apply(_label, recipe) {
    const { doc, gestureBase, past, revision } = get();
    const next = produce(doc, recipe);
    if (next === doc) return;
    if (gestureBase) {
      set({ doc: next, revision: revision + 1 });
    } else {
      set({ doc: next, revision: revision + 1, past: pushPast(past, doc), future: [] });
    }
  },

  applySilent(recipe) {
    const { doc, revision } = get();
    const next = produce(doc, recipe);
    if (next === doc) return;
    set({ doc: next, revision: revision + 1 });
  },

  beginGesture() {
    if (get().gestureBase) return;
    set({ gestureBase: get().doc });
  },

  endGesture() {
    const { gestureBase, doc, past } = get();
    if (!gestureBase) return;
    if (doc === gestureBase) {
      set({ gestureBase: null });
      return;
    }
    set({ gestureBase: null, past: pushPast(past, gestureBase), future: [] });
  },

  cancelGesture() {
    const { gestureBase, revision } = get();
    if (!gestureBase) return;
    set({ doc: gestureBase, gestureBase: null, revision: revision + 1 });
  },

  undo() {
    const { past, future, doc, revision, gestureBase } = get();
    const prev = past.at(-1);
    if (!prev || gestureBase) return;
    set({ doc: prev, past: past.slice(0, -1), future: [doc, ...future], revision: revision + 1 });
  },

  redo() {
    const { past, future, doc, revision, gestureBase } = get();
    const [next, ...rest] = future;
    if (!next || gestureBase) return;
    set({ doc: next, past: pushPast(past, doc), future: rest, revision: revision + 1 });
  },

  load(doc) {
    set({ doc, past: [], future: [], gestureBase: null, revision: 0 });
  },
}));
