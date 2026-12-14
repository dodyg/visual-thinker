import { useLibrary } from "@/features/library/library";
import { ShapeIcon } from "@/components/ShapeIcon";
import { REPLACEMENT_KINDS } from "@/model/defaults";
import { setShapeKind, setSymbol } from "@/store/actions/styles";
import { SymbolArt } from "@/features/library/SymbolArt";
import { symbolById, symbols } from "@/features/library/symbols";
import { useState, type ReactNode } from "react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { useT, type StringKey } from "@/features/i18n/i18n";
import { useBoardStore } from "@/store/boardStore";
import { alignItems, distributeItems, setLocked, type Align } from "@/store/actions/arrange";
import { expandSelection, groupItems, ungroupItems } from "@/store/actions/groups";
import { arrange, type Arrange } from "@/store/actions/items";
import { addTopicAndEdit, selectTopic } from "@/store/actions/mindmap";
import { parseTopicKey, useUiStore } from "@/store/uiStore";

/** Right-clicking an item opens its order, align, lock and group commands. Right-clicking empty canvas opens nothing. */
export function ItemContextMenu({ children }: { children: ReactNode }) {
  const t = useT();
  const selection = useUiStore((s) => s.selection);
  const items = useBoardStore((s) => s.doc.items);
  const ids = [...selection].filter((id) => items[id]);
  const head = ids[0] === undefined ? undefined : items[ids[0]];
  // When every selected shape is a library icon, "Replace shape" offers the other icons of the same set instead.
  const iconSet = ids.every((id) => {
    const it = items[id];
    return it?.type === "shape" && !it.locked && it.symbol !== undefined;
  })
    ? symbolById.get((head?.type === "shape" && head.symbol) || "")?.category
    : undefined;
  const locked = head !== undefined && "locked" in head && head.locked === true;

  // Runs before the menu opens: a right-click on an item outside the selection selects it first; on empty canvas
  // the event is stopped so no empty menu appears.
  const [topic, setTopicTarget] = useState<{ mapId: string; topicId: string; isRoot: boolean } | null>(null);

  const onContextMenuCapture = (e: React.MouseEvent) => {
    // A right-click on a mind map topic offers add child / add sibling for that topic.
    const topicEl = (e.target as Element).closest?.("[data-topic-key]");
    const parsed = topicEl ? parseTopicKey(topicEl.getAttribute("data-topic-key") ?? "") : null;
    const map = parsed ? useBoardStore.getState().doc.items[parsed.mapId] : undefined;
    if (parsed && map?.type === "mindmap") {
      selectTopic(parsed.mapId, parsed.topicId);
      setTopicTarget({ ...parsed, isRoot: parsed.topicId === map.rootId });
      return;
    }
    setTopicTarget(null);
    const node = (e.target as Element).closest?.(".react-flow__node");
    const id = node?.getAttribute("data-id");
    if (!id || !useBoardStore.getState().doc.items[id]) {
      e.stopPropagation();
      return;
    }
    if (!useUiStore.getState().selection.has(id)) useUiStore.getState().setSelection([id]);
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div style={{ display: "contents" }} onContextMenuCapture={onContextMenuCapture}>
          {children}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent data-testid="item-context-menu">
        {ids.some((id) => items[id]?.type !== "connector") && (
          <ContextMenuItem data-testid="save-component" onSelect={() => useLibrary.getState().show(true)}>
            {t("library.saveSelection")}
          </ContextMenuItem>
        )}
        {topic && (
          <>
            <ContextMenuItem
              onSelect={() => addTopicAndEdit(topic.mapId, topic.topicId, "child")}
              data-testid="topic-add-child"
            >
              {t("map.menuAddChild")}
            </ContextMenuItem>
            <ContextMenuItem
              disabled={topic.isRoot}
              onSelect={() => addTopicAndEdit(topic.mapId, topic.topicId, "below")}
              data-testid="topic-add-sibling"
            >
              {t("map.menuAddSibling")}
            </ContextMenuItem>
            <ContextMenuItem
              onSelect={() =>
                useUiStore.getState().setLinkFrom({ mapId: topic.mapId, topicId: topic.topicId })
              }
              data-testid="topic-link"
            >
              {t("map.link")}
            </ContextMenuItem>
            <ContextMenuSeparator />
          </>
        )}
        {ids.length > 0 &&
          ids.every((id) => {
            const item = items[id];
            return item?.type === "shape" && !item.locked;
          }) && (
            <ContextMenuSub>
              <ContextMenuSubTrigger data-testid="replace-shape">
                {t("fmt.replaceShape")}
              </ContextMenuSubTrigger>
              <ContextMenuSubContent className="max-h-[75vh] overflow-y-auto">
                {iconSet &&
                  symbols
                    .filter((sym) => sym.category === iconSet)
                    .map((sym) => (
                      <ContextMenuItem
                        key={sym.id}
                        data-testid={`replace-symbol-${sym.id}`}
                        onSelect={() => setSymbol(ids, sym.id)}
                      >
                        <svg viewBox="0 0 20 20" className="size-5 shrink-0" aria-hidden>
                          <SymbolArt id={sym.id} x={1} y={1} size={18} color="currentColor" />
                        </svg>
                        {sym.name}
                      </ContextMenuItem>
                    ))}
                {!iconSet &&
                  REPLACEMENT_KINDS.map((kind) => (
                    <ContextMenuItem
                      key={kind}
                      data-testid={`replace-${kind}`}
                      onSelect={() => setShapeKind(ids, kind)}
                    >
                      <ShapeIcon kind={kind} className="text-muted-foreground" />
                      {t(`shape.${kind}` as StringKey)}
                    </ContextMenuItem>
                  ))}
              </ContextMenuSubContent>
            </ContextMenuSub>
          )}
        <ContextMenuSub>
          <ContextMenuSubTrigger data-testid="arrange-menu">{t("fmt.arrange")}</ContextMenuSubTrigger>
          <ContextMenuSubContent>
            {(["front", "forward", "backward", "back"] as Arrange[]).map((a) => (
              <ContextMenuItem key={a} onSelect={() => arrange(ids, a)} data-testid={`arrange-${a}`}>
                {t(`arrange.${a}` as StringKey)}
              </ContextMenuItem>
            ))}
          </ContextMenuSubContent>
        </ContextMenuSub>
        <ContextMenuSub>
          <ContextMenuSubTrigger disabled={ids.length < 2}>{t("fmt.align")}</ContextMenuSubTrigger>
          <ContextMenuSubContent>
            {(["left", "center", "right", "top", "middle", "bottom"] as Align[]).map((a) => (
              <ContextMenuItem key={a} onSelect={() => alignItems(ids, a)} data-testid={`align-${a}`}>
                {t(`align.${a}` as StringKey)}
              </ContextMenuItem>
            ))}
            {(["horizontal", "vertical"] as const).map((axis) => (
              <ContextMenuItem
                key={axis}
                disabled={ids.length < 3}
                onSelect={() => distributeItems(ids, axis)}
                data-testid={`distribute-${axis}`}
              >
                {t(`distribute.${axis}` as StringKey)}
              </ContextMenuItem>
            ))}
          </ContextMenuSubContent>
        </ContextMenuSub>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={() => setLocked(ids, !locked)} data-testid="lock">
          {t(locked ? "unlock" : "lock")}
        </ContextMenuItem>
        <ContextMenuItem
          disabled={ids.length < 2}
          onSelect={() => groupItems(expandSelection(useBoardStore.getState().doc, new Set(ids)))}
          data-testid="group"
        >
          {t("group")}
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => ungroupItems(ids)} data-testid="ungroup">
          {t("ungroup")}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
