import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { useT } from "@/features/i18n/i18n";
import { useApi } from "@/rpc/api";
import { useUiStore } from "@/store/uiStore";
import { buildCommands, searchCommands, type Command } from "./commands";

/** Ctrl+K: type to find any command, see its shortcut, press Enter to run it. */
export function CommandPalette() {
  const t = useT();
  const open = useUiStore((s) => s.commandPaletteOpen);
  const setOpen = useUiStore((s) => s.setCommandPaletteOpen);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        className="top-[18%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl"
        showCloseButton={false}
        data-testid="command-palette"
      >
        <DialogTitle className="sr-only">{t("palette.title")}</DialogTitle>
        <DialogDescription className="sr-only">{t("palette.description")}</DialogDescription>
        {/* Mounted only while open, so it always starts with an empty search. */}
        <PaletteBody close={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function PaletteBody({ close }: { close(): void }) {
  const t = useT();
  const api = useApi();
  const displayName = useUiStore((s) => s.displayName);
  const language = useUiStore((s) => s.language);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  // Built when the palette opens (and on a language change), so "enabled" reflects the board as it is right now.
  const commands = useMemo(
    () => buildCommands(api, t, displayName),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [api, language, displayName],
  );
  const results = useMemo(() => searchCommands(commands, query), [commands, query]);
  const current = Math.min(active, Math.max(0, results.length - 1));

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [current, results]);

  const run = (c: Command | undefined) => {
    if (!c || (c.enabled && !c.enabled())) return;
    close();
    // After the palette has closed, so a dialog the command opens is not left without focus.
    window.setTimeout(c.run, 50);
  };

  const move = (delta: number) => {
    if (results.length === 0) return;
    setActive((current + delta + results.length) % results.length);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") move(1);
    else if (e.key === "ArrowUp") move(-1);
    else if (e.key === "Home" && e.ctrlKey) setActive(0);
    else if (e.key === "Enter") run(results[current]);
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") close();
    else return;
    e.preventDefault();
  };

  const listId = "palette-list";
  return (
    <div onKeyDown={onKeyDown}>
      <input
        autoFocus
        className="placeholder:text-muted-foreground w-full border-b bg-transparent px-4 py-3 text-sm outline-none"
        placeholder={t("palette.placeholder")}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        role="combobox"
        aria-expanded
        aria-controls={listId}
        aria-activedescendant={results[current] ? `palette-${results[current].id}` : undefined}
        aria-label={t("palette.title")}
        spellCheck={false}
        data-testid="palette-input"
      />
      <ul
        id={listId}
        ref={listRef}
        role="listbox"
        aria-label={t("palette.title")}
        className="max-h-80 overflow-y-auto p-1"
        data-testid="palette-list"
      >
        {results.length === 0 && (
          <li className="text-muted-foreground px-3 py-6 text-center text-sm" role="presentation">
            {t("palette.empty")}
          </li>
        )}
        {results.map((c, i) => {
          const disabled = c.enabled ? !c.enabled() : false;
          // Section headings only while browsing: a search result list is ranked, not grouped.
          const heading = query.trim() === "" && c.group !== results[i - 1]?.group ? c.group : null;
          return (
            <Fragment key={c.id}>
              {heading && (
                <li
                  role="presentation"
                  className="text-muted-foreground px-3 pt-2 pb-1 text-xs font-medium uppercase"
                >
                  {heading}
                </li>
              )}
              <li
                id={`palette-${c.id}`}
                role="option"
                aria-selected={i === current}
                aria-disabled={disabled || undefined}
                data-testid={`palette-item-${c.id}`}
                className={`flex cursor-pointer items-center justify-between gap-4 rounded-md px-3 py-1.5 text-sm ${
                  i === current ? "bg-accent text-accent-foreground" : ""
                } ${disabled ? "opacity-50" : ""}`}
                onMouseMove={() => i !== current && setActive(i)}
                onClick={() => run(c)}
              >
                <span className="truncate">
                  {c.title}
                  {query.trim() !== "" && <span className="text-muted-foreground ms-2 text-xs">{c.group}</span>}
                </span>
                {c.keys && (
                  <span className="flex shrink-0 items-center gap-0.5" aria-label={c.keys}>
                    {c.keys.split("+").map((part, n) => (
                      <Kbd key={n}>{part}</Kbd>
                    ))}
                  </span>
                )}
              </li>
            </Fragment>
          );
        })}
      </ul>
    </div>
  );
}
