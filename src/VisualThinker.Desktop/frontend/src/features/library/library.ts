import { create } from "zustand";
import { toast } from "sonner";
import { translate } from "@/features/i18n/i18n";
import { useUiStore } from "@/store/uiStore";
import type { Api } from "@/rpc/api";
import { builtins, type Entry } from "./catalog";
import { place, type Point } from "./components";

export const LIBRARY_DRAG = "application/x-visualthinker-component";
const table = "components";

// Store independent records so two board windows saving different components cannot overwrite each other.
function transact<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("VisualThinker.Library", 1);
    open.onupgradeneeded = () => open.result.createObjectStore(table, { keyPath: "id" });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction(table, mode);
        const req = run(tx.objectStore(table));
        tx.oncomplete = () => resolve(req.result);
        tx.onabort = () => reject(tx.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

const error = () => toast.error(translate(useUiStore.getState().language, "library.storageError"));
function read(key: string): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(ids)) return ids.filter((id) => typeof id === "string");
  } catch {
    /* Keep the built-in library available in a restricted profile. */
  }
  return [];
}
function persist(key: string, ids: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(ids));
  } catch {
    error();
  }
  return ids;
}
const FAV = "vt.library.favorites";
const RECENT = "vt.library.recent";
interface Library {
  open: boolean;
  saving: boolean;
  custom: Entry[];
  favorites: string[];
  recent: string[];
  show(saving?: boolean): void;
  close(): void;
  refresh(): Promise<void>;
  remember(id: string): void;
  favorite(id: string): void;
  save(entry: Entry): Promise<boolean>;
  remove(id: string): Promise<boolean>;
  insert(id: string, api: Api, at?: Point, panelWidth?: number): Promise<void>;
}

let revision = 0;
export const useLibrary = create<Library>((set, get) => ({
  open: false,
  saving: false,
  custom: [],
  favorites: read(FAV),
  recent: read(RECENT),
  show(saving = false) {
    useUiStore.getState().setSlidesPanelOpen(false);
    set({ open: true, saving, favorites: read(FAV), recent: read(RECENT) });
    void get().refresh();
  },
  close() {
    set({ open: false, saving: false });
  },
  async refresh() {
    const current = ++revision;
    try {
      const custom = await transact<Entry[]>("readonly", (s) => s.getAll());
      if (current === revision) set({ custom });
    } catch {
      error();
    }
  },
  favorite(id) {
    const { favorites } = get();
    set({
      favorites: persist(
        FAV,
        favorites.includes(id) ? favorites.filter((k) => k !== id) : [id, ...favorites],
      ),
    });
  },
  async save(entry) {
    try {
      await transact("readwrite", (s) => s.put(entry));
      await get().refresh();
      set({ saving: false });
      return true;
    } catch {
      error();
      return false;
    }
  },
  async remove(id) {
    try {
      await transact("readwrite", (s) => s.delete(id));
      await get().refresh();
      set({
        favorites: persist(
          FAV,
          get().favorites.filter((k) => k !== id),
        ),
        recent: persist(
          RECENT,
          get().recent.filter((k) => k !== id),
        ),
      });
      return true;
    } catch {
      error();
      return false;
    }
  },
  remember(id) {
    set({ recent: persist(RECENT, [id, ...get().recent.filter((k) => k !== id)].slice(0, 16)) });
  },
  async insert(id, api, at, panelWidth) {
    const entry = builtins.find((e) => e.id === id) ?? get().custom.find((e) => e.id === id);
    if (!entry) return;
    try {
      await place(entry, api, at, panelWidth);
      get().remember(id);
    } catch {
      toast.error(translate(useUiStore.getState().language, "library.insertError"));
    }
  },
}));

export function filterEntries(
  entries: Entry[],
  category: string,
  query: string,
  favorites: string[],
  recent: string[],
) {
  const ids = category === "favorites" ? favorites : category === "recent" ? recent : null;
  const terms = query.toLowerCase().trim().split(/\s+/);
  const matches = entries.filter((e) => {
    if (ids && !ids.includes(e.id)) return false;
    if (!ids && category !== "all" && category !== e.category && category !== "collection:" + e.collection)
      return false;
    const haystack = [
      e.name,
      e.category,
      e.collection,
      e.keywords,
      e.category === "gcp" ? "google cloud" : "",
    ]
      .join(" ")
      .toLowerCase();
    return terms.every((t) => haystack.includes(t));
  });
  return ids ? matches.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)) : matches;
}
