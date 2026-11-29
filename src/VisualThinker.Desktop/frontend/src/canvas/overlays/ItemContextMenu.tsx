import type { ReactNode } from "react";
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
import { useUiStore } from "@/store/uiStore";

/** Right-clicking an item opens its order, align, lock and group commands. Right-clicking empty canvas opens nothing. */
export function ItemContextMenu({ children }: { children: ReactNode }) {
  const t = useT();
  const selection = useUiStore((s) => s.selection);
  const items = useBoardStore((s) => s.doc.items);
  const ids = [...selection].filter((id) => items[id]);
  const head = ids[0] === undefined ? undefined : items[ids[0]];
  const locked = head !== undefined && "locked" in head && head.locked === true;

  // Runs before the menu opens: a right-click on an item outside the selection selects it first; on empty canvas
  // the event is stopped so no empty menu appears.
  const onContextMenuCapture = (e: React.MouseEvent) => {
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
