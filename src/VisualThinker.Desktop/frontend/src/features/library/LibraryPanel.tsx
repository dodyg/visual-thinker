import { memo, useEffect, useRef, useState } from "react";
import { Boxes, Check, ChevronDown, Pencil, Plus, Search, Star, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useT, type StringKey } from "@/features/i18n/i18n";
import { useApi } from "@/rpc/api";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { builtins, type Entry } from "./catalog";
import { capture, thumbnail } from "./components";
import { filterEntries, LIBRARY_DRAG, useLibrary } from "./library";
import { SymbolArt } from "./SymbolArt";

const tabs = ["all", "favorites", "recent", "custom"] as const;
const sections = ["custom", "aws", "azure", "gcp", "network", "uml", "database", "basic"] as const;

const Preview = memo(function Preview({ entry }: { entry: Entry }) {
  const theme = useUiStore((s) => s.theme);
  const symbol = entry.category !== "custom" && entry.fragment.items[0];
  if (symbol && symbol.type === "shape" && symbol.symbol)
    return (
      <svg className="size-11" viewBox="0 0 48 48" aria-hidden>
        <SymbolArt id={symbol.symbol} x={2} y={2} size={44} color="currentColor" />
      </svg>
    );
  return (
    <img className="h-12 w-full object-contain" alt="" draggable={false} src={thumbnail(entry, theme)} />
  );
});

function LibraryBody() {
  const t = useT();
  const api = useApi();
  const library = useLibrary();
  const lang = useUiStore((s) => s.language);
  const selection = useUiStore((s) => s.selection);
  const canSave = useBoardStore((s) =>
    [...selection].some((id) => s.doc.items[id] && s.doc.items[id]?.type !== "connector"),
  );
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [editing, setEditing] = useState<Entry | null>(null);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const panel = useRef<HTMLElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const collections = [
    ...new Set(library.custom.map((e) => e.collection).filter((s): s is string => !!s)),
  ].sort();
  const entries = filterEntries(
    [
      ...library.custom,
      ...builtins.map((e) => {
        const node = e.fragment.items[0];
        return e.category === "basic" && node?.type === "shape" && lang !== "en"
          ? { ...e, name: t(`shape.${node.kind}`), keywords: e.name }
          : e;
      }),
    ],
    category,
    query,
    library.favorites,
    library.recent,
  );
  const label = (id: string) => t(("library." + id) as StringKey);
  const switchTo = (id: string) => {
    setCategory(id);
    setQuery("");
    if (list.current) list.current.scrollTop = 0;
  };
  const cancel = () => {
    setEditing(null);
    setRemoving(false);
    useLibrary.setState({ saving: false });
  };
  const insert = (entry: Entry) => void library.insert(entry.id, api, undefined, panel.current?.offsetWidth);
  const card = (entry: Entry) => {
    const favorite = library.favorites.includes(entry.id);
    return (
      <div
        key={entry.id}
        className="group relative rounded-lg border bg-background hover:border-primary/50 hover:bg-accent"
      >
        <button
          type="button"
          draggable
          data-testid={"library-item-" + entry.id}
          className="flex h-28 w-full cursor-grab flex-col items-center justify-between gap-1 rounded-lg px-1 pt-5 pb-1.5 text-center text-xs active:cursor-grabbing"
          onDragStart={(e) => {
            e.dataTransfer.setData(LIBRARY_DRAG, entry.id);
            e.dataTransfer.effectAllowed = "copy";
          }}
          onClick={() => insert(entry)}
          title={entry.name}
        >
          <Preview entry={entry} />
          <span className="line-clamp-2 break-words leading-tight">{entry.name}</span>
        </button>
        <button
          className={`absolute top-0 end-0 rounded-md p-1.5 hover:bg-muted ${favorite ? "text-amber-500" : "text-muted-foreground opacity-50 hover:opacity-100"}`}
          aria-label={t(favorite ? "library.unstar" : "library.star", { name: entry.name })}
          aria-pressed={favorite}
          data-testid={"library-star-" + entry.id}
          onClick={() => library.favorite(entry.id)}
        >
          <Star className="size-3.5" fill={favorite ? "currentColor" : "none"} />
        </button>
        {entry.category === "custom" && (
          <button
            className="absolute top-0 start-0 rounded-md p-1.5 text-muted-foreground hover:bg-muted"
            aria-label={t("library.edit", { name: entry.name })}
            data-testid={"library-edit-" + entry.id}
            onClick={() => {
              cancel();
              setEditing(entry);
            }}
          >
            <Pencil className="size-3.5" />
          </button>
        )}
      </div>
    );
  };

  return (
    <aside
      ref={panel}
      dir={lang === "ar" ? "rtl" : "ltr"}
      aria-label={t("library.title")}
      data-testid="library-panel"
      className="absolute inset-y-0 right-0 z-20 flex w-[min(23rem,95vw)] flex-col border-s bg-background shadow-lg"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          if (editing || library.saving) cancel();
          else library.close();
        }
      }}
    >
      <header className="flex items-center gap-2 px-3 pt-3 pb-2">
        <Boxes className="size-5" />
        <h2 className="flex-1 text-sm font-semibold">{t("library.title")}</h2>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={library.close}
          aria-label={t("library.close")}
          data-testid="library-close"
        >
          <X />
        </Button>
      </header>
      <div className="space-y-2 border-b px-3 pb-3">
        <label className="flex items-center gap-2 rounded-lg border bg-muted/40 px-2.5 focus-within:ring-2 focus-within:ring-ring">
          <Search className="size-4 text-muted-foreground" />
          <input
            type="search"
            className="min-w-0 flex-1 py-2 text-sm outline-none"
            placeholder={t("library.search")}
            aria-label={t("library.search")}
            value={query}
            data-testid="library-search"
            onChange={(e) => {
              setQuery(e.target.value);
              if (list.current) list.current.scrollTop = 0;
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && entries[0]) insert(entries[0]);
            }}
          />
        </label>
        <div className="flex flex-wrap gap-1">
          {tabs.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => switchTo(id)}
              data-testid={"library-tab-" + id}
              className="rounded-full px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              aria-pressed={category === id || (id === "custom" && category.startsWith("collection:"))}
            >
              {label(id)}
            </button>
          ))}
        </div>
        <select
          className="w-full rounded-md border bg-background p-1.5 text-sm"
          value={category}
          onChange={(e) => switchTo(e.target.value)}
          aria-label={t("library.category")}
          data-testid="library-category"
        >
          {[...tabs, ...sections.slice(1)].map((id) => (
            <option key={id} value={id}>
              {label(id)}
            </option>
          ))}
          {collections.length > 0 && (
            <optgroup label={t("library.collections")}>
              {collections.map((c) => (
                <option key={c} value={"collection:" + c}>
                  {c}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3" ref={list}>
        {!entries.length && (
          <p className="p-4 text-center text-sm text-muted-foreground">
            {t(
              query
                ? "library.empty"
                : category === "custom"
                  ? "library.emptyCustom"
                  : category === "favorites"
                    ? "library.emptyStars"
                    : "library.emptyRecent",
            )}
          </p>
        )}
        {category === "all" ? (
          sections.map((id) => {
            const group = entries.filter((e) => e.category === id);
            // A search always shows its matches, whatever is collapsed.
            const open = query !== "" || !collapsed.has(id);
            return (
              group.length > 0 && (
                <section key={id} className="mb-4" data-testid={"library-section-" + id}>
                  <h3 className="mb-2 text-xs font-medium text-muted-foreground">
                    <button
                      type="button"
                      className="flex w-full items-center gap-1 rounded-md py-0.5 hover:text-foreground"
                      aria-expanded={open}
                      data-testid={"library-section-toggle-" + id}
                      onClick={() =>
                        setCollapsed((c) => {
                          const next = new Set(c);
                          if (!next.delete(id)) next.add(id);
                          return next;
                        })
                      }
                    >
                      <ChevronDown
                        className={`size-3.5 transition-transform ${open ? "" : "-rotate-90 rtl:rotate-90"}`}
                        aria-hidden
                      />
                      <span className="flex-1 text-start">{label(id)}</span>
                      <span>{group.length}</span>
                    </button>
                  </h3>
                  {open && <div className="grid grid-cols-3 gap-2">{group.map(card)}</div>}
                </section>
              )
            );
          })
        ) : (
          <div className="grid grid-cols-3 gap-2">{entries.map(card)}</div>
        )}
      </div>
      {library.saving || editing ? (
        <form
          key={editing?.id ?? "new"}
          className="max-h-[55%] space-y-2 overflow-y-auto border-t bg-muted/30 p-3 text-sm"
          onSubmit={async (e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const name = String(data.get("name")).trim(),
              collection = String(data.get("collection")).trim();
            if (!name || busy) return;
            setBusy(true);
            try {
              const ok =
                removing && editing
                  ? await library.remove(editing.id)
                  : await library.save(
                      editing ? { ...editing, name, collection } : capture(name, collection),
                    );
              if (ok) {
                cancel();
                switchTo("custom");
              }
            } catch {
              toast.error(t("library.saveError"));
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="flex items-center justify-between font-medium">
            {t(editing ? "library.manage" : "library.saveSelection")}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("library.cancel")}
              onClick={cancel}
            >
              <X />
            </Button>
          </div>
          {removing && <p>{t("library.confirm", { name: editing?.name ?? "" })}</p>}
          <div hidden={removing} className="space-y-2">
            <input
              name="name"
              data-testid="library-name"
              aria-label={t("library.name")}
              placeholder={t("library.name")}
              required
              maxLength={100}
              pattern=".*\S.*"
              defaultValue={editing?.name ?? ""}
              className="w-full rounded-md border bg-background px-2 py-1.5"
            />
            <input
              name="collection"
              data-testid="library-collection"
              list="library-collections"
              aria-label={t("library.collection")}
              placeholder={t("library.collection")}
              maxLength={80}
              defaultValue={
                editing?.collection ?? (category.startsWith("collection:") ? category.slice(11) : "")
              }
              className="w-full rounded-md border bg-background px-2 py-1.5"
            />
            <datalist id="library-collections">
              {collections.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <div className="flex gap-2">
            {editing && !removing && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="library-delete"
                onClick={() => setRemoving(true)}
              >
                <Trash2 />
                {t("library.delete")}
              </Button>
            )}
            <Button
              type="submit"
              size="sm"
              variant={removing ? "destructive" : "default"}
              className="flex-1"
              disabled={busy || (!editing && !canSave)}
              data-testid="library-submit"
            >
              <Check />
              {t(removing ? "library.delete" : "library.save")}
            </Button>
          </div>
        </form>
      ) : (
        <footer className="border-t p-3">
          <Button
            className="w-full"
            size="sm"
            variant="outline"
            disabled={!canSave}
            data-testid="library-save"
            onClick={() => useLibrary.setState({ saving: true })}
          >
            <Plus />
            {t("library.saveSelection")}
          </Button>
          <p className="mt-2 text-center text-xs text-muted-foreground">{t("library.hint")}</p>
        </footer>
      )}
    </aside>
  );
}

export function LibraryPanel() {
  const open = useLibrary((s) => s.open);
  const slides = useUiStore((s) => s.slidesPanelOpen);
  useEffect(() => {
    if (slides && open) useLibrary.getState().close();
  }, [slides, open]);
  return open && !slides ? <LibraryBody /> : null;
}
