import { isFiltering } from "@/features/filter/filter";
import { useLibrary } from "@/features/library/library";
import { shortcutHint } from "@/features/shortcuts/keymap";
import {
  Boxes,
  ArrowDownToLine,
  ArrowRightToLine,
  CircleHelp,
  Funnel,
  Diamond,
  Circle,
  MousePointer2,
  Network,
  Shapes,
  Spline,
  Square,
  StickyNote,
  Type,
  type LucideIcon,
} from "lucide-react";
import { useT, type StringKey } from "@/features/i18n/i18n";
import { Button } from "@/components/ui/button";
import { ShapeIcon } from "@/components/ShapeIcon";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ShapeKind } from "@/model/types";
import { tidyUp } from "@/store/actions/tidy";
import { toast } from "sonner";
import { useUiStore, type Tool } from "@/store/uiStore";

const ALL_KINDS: ShapeKind[] = [
  "rectangle",
  "roundedRectangle",
  "ellipse",
  "circle",
  "diamond",
  "triangle",
  "hexagon",
  "parallelogram",
  "cylinder",
  "pill",
  "document",
  "smallCircle",
];

interface ToolButton {
  id: string;
  label: StringKey;
  icon: LucideIcon;
  tool: Tool;
  kind?: ShapeKind;
  enabled: boolean;
}

const TOOLS: ToolButton[] = [
  { id: "select", label: "tool.select", icon: MousePointer2, tool: "select", enabled: true },
  { id: "rectangle", label: "tool.rectangle", icon: Square, tool: "shape", kind: "rectangle", enabled: true },
  { id: "ellipse", label: "tool.ellipse", icon: Circle, tool: "shape", kind: "ellipse", enabled: true },
  { id: "diamond", label: "tool.diamond", icon: Diamond, tool: "shape", kind: "diamond", enabled: true },
];

const LATER: ToolButton[] = [
  { id: "connector", label: "tool.connector", icon: Spline, tool: "connector", enabled: true },
  { id: "sticky", label: "tool.sticky", icon: StickyNote, tool: "sticky", enabled: true },
  { id: "text", label: "tool.text", icon: Type, tool: "text", kind: "text", enabled: true },
  { id: "mindmap", label: "tool.mindmap", icon: Network, tool: "mindmap", enabled: true },
];

/** A tooltip text with the tool's key: "Rectangle (R)". */
function hinted(label: string, shortcutId: string): string {
  const hint = shortcutHint(shortcutId);
  return hint ? `${label} (${hint})` : label;
}

export function Toolbar() {
  const libraryOpen = useLibrary((s) => s.open);
  const t = useT();
  const filterOpen = useUiStore((s) => s.filterOpen);
  const filtering = useUiStore((s) => isFiltering(s.filter));
  const tool = useUiStore((s) => s.tool);
  const shapeKind = useUiStore((s) => s.shapeKind);
  const setTool = useUiStore((s) => s.setTool);
  const tidyDirection = useUiStore((s) => s.tidyDirection);
  const setTidyDirection = useUiStore((s) => s.setTidyDirection);
  const down = tidyDirection === "DOWN";

  const active = (b: ToolButton) => tool === b.tool && (b.tool !== "shape" || shapeKind === b.kind);

  const renderButton = (b: ToolButton) => {
    const Icon = b.icon;
    return (
      <Tooltip key={b.id}>
        <TooltipTrigger asChild>
          <Button
            size="icon"
            variant={active(b) ? "default" : "ghost"}
            aria-label={t(b.label)}
            aria-pressed={active(b)}
            data-testid={`tool-${b.id}`}
            disabled={!b.enabled}
            onClick={() => setTool(b.tool, b.kind)}
          >
            <Icon />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="right">
          {b.enabled ? hinted(t(b.label), `tool.${b.id}`) : `${t(b.label)} - ${t("tool.comingSoon")}`}
        </TooltipContent>
      </Tooltip>
    );
  };

  return (
    <nav
      className="bg-background/95 absolute start-3 top-1/2 z-10 flex -translate-y-1/2 flex-col gap-1 rounded-md border p-1 shadow-md"
      aria-label={t("a11y.tools")}
      data-testid="tool-palette"
    >
      {TOOLS.map(renderButton)}
      <Popover>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <Button size="icon" variant="ghost" aria-label={t("tool.moreShapes")} data-testid="tool-more">
                <Shapes />
              </Button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side="right">{t("tool.moreShapes")}</TooltipContent>
        </Tooltip>
        <PopoverContent side="right" className="w-56 p-1">
          <div className="flex flex-col">
            {ALL_KINDS.map((kind) => (
              <Button
                key={kind}
                variant={tool === "shape" && shapeKind === kind ? "secondary" : "ghost"}
                className="justify-start gap-3"
                data-testid={`more-${kind}`}
                onClick={() => setTool("shape", kind)}
              >
                <ShapeIcon kind={kind} className="text-muted-foreground shrink-0" />
                {t(`shape.${kind}` as StringKey)}
              </Button>
            ))}
          </div>
        </PopoverContent>
      </Popover>
      {LATER.map(renderButton)}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            size="icon"
            variant={libraryOpen ? "secondary" : "ghost"}
            aria-label={t("library.title")}
            aria-pressed={libraryOpen}
            data-testid="tool-library"
            onClick={() => (libraryOpen ? useLibrary.getState().close() : useLibrary.getState().show())}
          >
            <Boxes />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="right">{t("library.title")}</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            size="icon"
            variant={filterOpen || filtering ? "secondary" : "ghost"}
            aria-label={t("filter.title")}
            aria-pressed={filterOpen}
            data-testid="tool-filter"
            onClick={() => useUiStore.setState({ filterOpen: !filterOpen })}
          >
            <Funnel />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="right">{t("filter.title")}</TooltipContent>
      </Tooltip>
      <Popover>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <Button size="icon" variant="ghost" aria-label={t("flow.tidy")} data-testid="tidy-direction">
                {down ? <ArrowDownToLine /> : <ArrowRightToLine />}
              </Button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side="right">{hinted(t("flow.tidy"), "flow.tidy")}</TooltipContent>
        </Tooltip>
        <PopoverContent side="right" className="w-56 p-1">
          <div className="flex flex-col">
            {(["DOWN", "RIGHT"] as const).map((dir) => (
              <Button
                key={dir}
                variant={tidyDirection === dir ? "secondary" : "ghost"}
                className="justify-start"
                data-testid={`tidy-${dir.toLowerCase()}`}
                onClick={() => {
                  setTidyDirection(dir);
                  void tidyUp().then((done) => {
                    if (!done) toast.info(t("flow.tidyNeedsSelection"));
                  });
                }}
              >
                {dir === "DOWN" ? <ArrowDownToLine /> : <ArrowRightToLine />}
                {t(dir === "DOWN" ? "flow.tidyDown" : "flow.tidyRight")}
              </Button>
            ))}
          </div>
        </PopoverContent>
      </Popover>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            size="icon"
            variant="ghost"
            aria-label={t("sc.help")}
            data-testid="tool-help"
            onClick={() => useUiStore.getState().setShortcutsOpen(true)}
          >
            <CircleHelp />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="right">{t("sc.help")}</TooltipContent>
      </Tooltip>
    </nav>
  );
}
