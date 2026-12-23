import { useMemo } from "react";
import { Funnel, X } from "lucide-react";
import { Choice } from "@/components/Choice";
import { TopicIconGlyph } from "@/components/TopicIconGlyph";
import { Button } from "@/components/ui/button";
import { HUE_ORDER, STICKY_TABLE } from "@/features/color/palette";
import { resolveColor } from "@/features/color/resolve";
import { useT, type StringKey } from "@/features/i18n/i18n";
import { SymbolArt } from "@/features/library/SymbolArt";
import { symbolById } from "@/features/library/symbols";
import type { ColorRef, StickyColor } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { applyFilter, filterNodes, isFiltering, NO_FILTER, type BoardFilter } from "./filter";

/** Swatches in the picker's order (theme hues), then sticky colours, then custom colours. */
function colorRank(key: string): number {
  if (key.startsWith("hue:")) return HUE_ORDER.indexOf(key.slice(4) as (typeof HUE_ORDER)[number]);
  if (key.startsWith("sticky:")) return HUE_ORDER.length;
  return HUE_ORDER.length + 1;
}

function iconSwatch(key: string): { name: string; art: React.ReactNode } {
  const id = key.slice(key.indexOf(":") + 1);
  if (key.startsWith("icon:")) return { name: id, art: <TopicIconGlyph name={id} size={16} /> };
  return {
    name: symbolById.get(id)?.name ?? id,
    art: (
      <svg width={16} height={16} viewBox="0 0 24 24" aria-hidden>
        <SymbolArt id={id} x={0} y={0} size={24} color="currentColor" />
      </svg>
    ),
  };
}

/** The filter panel; with it closed, a small reminder stays while a filter hides things. */
export function FilterPanel() {
  const presenting = useUiStore((s) => s.presentation !== null);
  const open = useUiStore((s) => s.filterOpen);
  const active = useUiStore((s) => isFiltering(s.filter));
  if (presenting) return null;
  if (open) return <Panel />;
  return active ? <Reminder /> : null;
}

function Reminder() {
  const t = useT();
  const language = useUiStore((s) => s.language);
  return (
    <div
      dir={language === "ar" ? "rtl" : "ltr"}
      className="bg-background text-foreground absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-md border p-1 shadow-md"
      data-testid="filter-reminder"
    >
      <Button variant="ghost" size="sm" onClick={() => useUiStore.setState({ filterOpen: true })}>
        <Funnel />
        {t("filter.active")}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => useUiStore.getState().setFilter(NO_FILTER)}>
        {t("filter.clear")}
      </Button>
    </div>
  );
}

function Panel() {
  const t = useT();
  const language = useUiStore((s) => s.language);
  const theme = useUiStore((s) => s.theme);
  const filter = useUiStore((s) => s.filter);
  const known = useUiStore((s) => s.filterKnown);
  const editing = useUiStore((s) => s.editing);
  const doc = useBoardStore((s) => s.doc);
  const nodes = useMemo(() => filterNodes(doc), [doc]);
  const hidden = useMemo(
    () => applyFilter(doc, filter, known, editing).hidden.size,
    [doc, filter, known, editing],
  );
  // The colours on the board, plus any still selected that the board no longer has (so they can be unticked).
  const colors = useMemo(
    () =>
      [...new Set([...nodes.flatMap((n) => (n.color ? [n.color] : [])), ...filter.colors])].sort(
        (a, b) => colorRank(a) - colorRank(b) || a.localeCompare(b),
      ),
    [nodes, filter.colors],
  );

  const icons = useMemo(
    () => [...new Set([...nodes.flatMap((n) => (n.icon ? [n.icon] : [])), ...filter.icons])].sort(),
    [nodes, filter.icons],
  );

  const change = (patch: Partial<BoardFilter>) => useUiStore.getState().setFilter({ ...filter, ...patch });
  function toggleIcon(key: string) {
    const picked = filter.icons.includes(key)
      ? filter.icons.filter((i) => i !== key)
      : [...filter.icons, key];
    change({ icons: picked, icon: picked.length ? "with" : "any" });
  }
  const close = () => {
    useUiStore.setState({ filterOpen: false });
    document.getElementById("canvas")?.focus();
  };

  function swatch(key: string): { fill: string | undefined; name: string } {
    if (key.startsWith("hue:")) {
      const hue = key.slice(4);
      return {
        fill: resolveColor(`${hue}.base` as ColorRef, theme, "fill") ?? undefined,
        name: t(`hue.${hue}` as StringKey),
      };
    }
    if (key.startsWith("sticky:")) {
      const color = key.slice(7) as StickyColor;
      return { fill: STICKY_TABLE[color], name: `${t("picker.sticky")}: ${color}` };
    }
    return { fill: key, name: key };
  }

  return (
    <div
      role="group"
      aria-label={t("filter.title")}
      dir={language === "ar" ? "rtl" : "ltr"}
      className="bg-background text-foreground absolute top-3 left-16 z-30 flex max-h-[calc(100%-1.5rem)] w-72 flex-col gap-3 overflow-y-auto rounded-md border p-3 text-sm shadow-md"
      data-testid="filter-panel"
      onKeyDown={(e) => {
        if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
        if (e.key === "Escape") close();
      }}
    >
      <div className="flex items-center justify-between">
        <h2 className="font-medium">{t("filter.title")}</h2>
        <Button variant="ghost" size="icon-sm" aria-label={t("interchange.close")} onClick={close}>
          <X />
        </Button>
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-muted-foreground text-xs">{t("filter.text")}</span>
        <input
          type="search"
          dir="auto"
          autoFocus
          className="rounded border px-2 py-1"
          value={filter.text}
          onChange={(e) => change({ text: e.target.value })}
          data-testid="filter-text"
        />
      </label>
      <div className="flex flex-col gap-1">
        <span className="text-muted-foreground text-xs">{t("filter.icon")}</span>
        <Choice
          value={filter.icon}
          label={t("filter.icon")}
          testId="filter-icon"
          onChange={(icon) => change({ icon, icons: [] })}
          options={(
            [
              ["any", "filter.iconAny"],
              ["with", "filter.iconWith"],
              ["without", "filter.iconWithout"],
            ] as const
          ).map(([value, key]) => ({ value, content: t(key), label: t(key) }))}
        />
        {icons.length === 0 ? (
          <span className="text-muted-foreground text-xs">{t("filter.noIcons")}</span>
        ) : (
          <div className="flex flex-wrap gap-1" role="group" aria-label={t("filter.iconPick")}>
            {icons.map((key) => {
              const { name, art } = iconSwatch(key);
              const on = filter.icons.includes(key);
              return (
                <Button
                  key={key}
                  size="icon-sm"
                  variant={on ? "secondary" : "ghost"}
                  className={on ? "ring-ring ring-2" : undefined}
                  aria-label={name}
                  aria-pressed={on}
                  title={name}
                  data-testid={`filter-icon-${key}`}
                  onClick={() => toggleIcon(key)}
                >
                  {art}
                </Button>
              );
            })}
          </div>
        )}
      </div>
      {colors.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs">{t("filter.color")}</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t("filter.color")}>
            {colors.map((key) => {
              const { fill, name } = swatch(key);
              const on = filter.colors.includes(key);
              return (
                <button
                  key={key}
                  type="button"
                  className="size-6 rounded-md border"
                  style={{
                    background: fill,
                    boxShadow: on ? "0 0 0 2px var(--background), 0 0 0 4px var(--ring)" : undefined,
                  }}
                  aria-label={name}
                  aria-pressed={on}
                  title={name}
                  data-testid={`filter-color-${key}`}
                  onClick={() =>
                    change({
                      colors: on ? filter.colors.filter((c) => c !== key) : [...filter.colors, key],
                    })
                  }
                />
              );
            })}
          </div>
        </div>
      )}
      <div className="flex flex-col gap-1">
        <span className="text-muted-foreground text-xs">{t("filter.mode")}</span>
        <Choice
          value={filter.mode}
          label={t("filter.mode")}
          testId="filter-mode"
          onChange={(mode) => change({ mode })}
          options={[
            { value: "show", content: t("filter.show"), label: t("filter.show") },
            { value: "hide", content: t("filter.hide"), label: t("filter.hide") },
          ]}
        />
      </div>
      <div className="flex items-center justify-between gap-2 border-t pt-2">
        <span role="status" className="text-muted-foreground text-xs" data-testid="filter-status">
          {isFiltering(filter) ? t("filter.status", { hidden, total: nodes.length }) : ""}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={!isFiltering(filter)}
          onClick={() => useUiStore.getState().setFilter({ ...NO_FILTER, mode: filter.mode })}
        >
          {t("filter.clear")}
        </Button>
      </div>
    </div>
  );
}
