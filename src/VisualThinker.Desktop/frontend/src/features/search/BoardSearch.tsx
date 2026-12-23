import { useEffect, useMemo, useRef, useState } from "react";
import { useReactFlow, ViewportPortal } from "@xyflow/react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/features/i18n/i18n";
import type { Rect } from "@/geometry/bounds";
import { useBoardStore } from "@/store/boardStore";
import { currentFilter, topicKey, useUiStore } from "@/store/uiStore";
import { NO_FILTER } from "@/features/filter/filter";
import { findMatches, revealMatch } from "./search";

export function BoardSearch() {
  const open = useUiStore((s) => s.searchOpen && !s.presentation);
  return open ? <SearchBar /> : null;
}

function SearchBar() {
  const t = useT();
  const { getViewport, setViewport, setCenter } = useReactFlow();
  const [origin] = useState(getViewport);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(-1);
  const [highlight, setHighlight] = useState<Rect | undefined>();
  const input = useRef<HTMLInputElement>(null);
  const items = useBoardStore((s) => s.doc.items);
  const order = useBoardStore((s) => s.doc.order);
  const language = useUiStore((s) => s.language);
  const matches = useMemo(() => findMatches({ items, order }, query), [items, order, query]);
  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => {
    if (!highlight) return;
    const timer = setTimeout(() => setHighlight(undefined), 1600);
    return () => clearTimeout(timer);
  }, [highlight]);

  const results = useRef<HTMLUListElement>(null);

  function move(step: number) {
    if (!matches.length) return;
    const start = index < 0 && step < 0 ? 0 : index;
    const next = (start + step + matches.length) % matches.length;
    select(next);
  }

  function select(next: number) {
    const { itemId, topicId } = matches[next]!;
    // A match the filter is hiding cannot be shown, so finding it lifts the filter.
    if (currentFilter().hidden.has(topicId ? topicKey(itemId, topicId) : itemId))
      useUiStore.getState().setFilter(NO_FILTER);
    const rect = revealMatch(matches[next]!);
    results.current?.children[next]?.scrollIntoView({ block: "nearest" });
    setIndex(next);
    if (rect) {
      setHighlight({ ...rect });
      void setCenter(rect.x + rect.w / 2, rect.y + rect.h / 2, { zoom: getViewport().zoom });
    }
  }
  function close(restore: boolean) {
    if (restore) void setViewport(origin);
    useUiStore.setState({ searchOpen: false });
    document.getElementById("canvas")?.focus();
  }

  let status = "";
  if (query.trim()) {
    if (!matches.length) status = t("search.none");
    else if (index < 0) status = t("search.matches", { count: matches.length });
    else status = t("search.count", { index: Math.min(index + 1, matches.length), count: matches.length });
  }

  return (
    <>
      <div
        role="search"
        aria-label={t("search.title")}
        dir={language === "ar" ? "rtl" : "ltr"}
        className="bg-background text-foreground absolute top-3 end-3 z-40 w-96 max-w-[95%] rounded-md border p-1.5 shadow-md"
        onKeyDown={(e) => {
          if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
          if (matches.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            const buttons = results.current?.querySelectorAll("button");
            if (!buttons?.length) return;
            const focused = Array.from(buttons).findIndex(button => button === e.target);
            const current = focused < 0 ? index : focused;
            const next = e.key === "ArrowDown" ? current + 1 : (current < 0 ? 0 : current) - 1;
            buttons[(next + buttons.length) % buttons.length]?.focus();
          }
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            close(true);
          }
          if (e.key === "Enter" && e.target === input.current && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.stopPropagation();
            move(e.shiftKey ? -1 : 1);
          }
        }}
      >
        <div className="flex items-center gap-1">
          <input
            id="board-search"
            ref={input}
            type="search"
            dir="auto"
            className="min-w-0 flex-1 rounded border px-2 py-1 text-sm"
            aria-label={t("search.title")}
            placeholder={t("search.title")}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(-1);
              setHighlight(undefined);
            }}
          />
          <span role="status" className="text-muted-foreground whitespace-nowrap px-1 text-xs">
            {status}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={!matches.length}
            aria-label={t("search.previous")}
            onClick={() => move(-1)}
          >
            <ChevronUp />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={!matches.length}
            aria-label={t("search.next")}
            onClick={() => move(1)}
          >
            <ChevronDown />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("interchange.close")}
            onClick={() => close(false)}
          >
            <X />
          </Button>
        </div>
        {matches.length > 0 && (
          <ul ref={results} className="mt-1 max-h-[40vh] overflow-y-auto border-t">
            {matches.map((match, i) => (
              <li key={JSON.stringify([match.itemId, match.topicId])}>
                <button
                  type="button"
                  aria-current={i === index || undefined}
                  className="hover:bg-muted focus-visible:bg-muted aria-current:bg-muted flex w-full items-baseline gap-2 rounded px-2 py-1 text-start text-sm"
                  onClick={() => select(i)}
                >
                  <span className="text-muted-foreground shrink-0 text-xs">
                    {t(({ shape: "fmt.shape", sticky: "picker.sticky", connector: "search.connector", topic: "search.topic" } as const)[match.kind])}
                  </span>
                  <span dir="auto" className="break-words">{match.snippet}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {highlight && (
        <ViewportPortal>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute rounded outline-4 outline-offset-2 outline-blue-500"
            style={{ left: highlight.x, top: highlight.y, width: highlight.w, height: highlight.h }}
          />
        </ViewportPortal>
      )}
    </>
  );
}
