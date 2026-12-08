import { createElement } from "react";
import { PatternSwatch, TOPIC_PATTERNS } from "@/features/mindmap/patterns";
import { shapePath, TOPIC_SHAPES } from "@/features/mindmap/shapes";
import { NodeToolbar, Position } from "@xyflow/react";
import { useGestureSettled } from "./useGestureSettled";
import { Choice } from "@/components/Choice";
import { PanelSizeToggle, RowLabel, TOOLBAR_COMPACT, TOOLBAR_PANEL } from "@/components/ToolbarRow";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ICON_DATA, TOPIC_ICONS } from "@/features/mindmap/iconData";
import { HUE_TABLE } from "@/features/color/palette";
import { layoutMindMap, topicShape, topicText } from "@/features/mindmap/layout";
import { getMeasurer } from "../measurer";
import { BRANCH_HUES } from "@/features/mindmap/model";
import { useT, type StringKey } from "@/features/i18n/i18n";
import type { MindMapItem, TopicShape } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import {
  setAllCollapsed,
  setMapLayout,
  setTopicColor,
  setTopicIcon,
  setTopicPattern,
  setTopicShape,
  setTopicText,
} from "@/store/actions/mindmap";
import { topicKey, useUiStore } from "@/store/uiStore";

function ShapeGlyph({ kind }: { kind: TopicShape }) {
  const round = kind === "circle";
  const path = shapePath(kind, round ? 12 : 16, round ? 12 : 10);
  return (
    <svg
      width={18}
      height={14}
      viewBox="0 0 18 14"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.2}
      aria-hidden
    >
      {kind === "pill" && <rect x={1} y={3} width={16} height={8} rx={4} />}
      {kind === "box" && <rect x={1} y={3} width={16} height={8} rx={2} />}
      {kind === "underline" && <path d="M2 12h14" strokeLinecap="round" />}
      {(kind === "underline" || kind === "plain") && <path d="M5 7h8" strokeLinecap="round" opacity={0.5} />}
      {path !== "" && (
        <path
          d={path}
          strokeLinejoin="round"
          strokeLinecap="round"
          transform={`translate(${round ? 3 : 1} ${round ? 1 : 2})`}
        />
      )}
    </svg>
  );
}

function iconGlyph(name: string, size: number) {
  const shapes = ICON_DATA[name as keyof typeof ICON_DATA] ?? [];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {shapes.map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }))}
    </svg>
  );
}

/** Formatting bar beside the selected topic of a mind map: layout, colour of the selected topic (branch colour, or the root's fill), collapse / expand all. */
export function MapToolbar() {
  const t = useT();
  const topic = useUiStore((s) => s.topic);
  const editing = useUiStore((s) => s.editing);
  const expanded = useUiStore((s) => s.formatExpanded);
  const settled = useGestureSettled();
  const map = useBoardStore((s) => {
    const item = topic ? s.doc.items[topic.mapId] : undefined;
    return item?.type === "mindmap" ? (item as MindMapItem) : undefined;
  });
  if (!topic || !map || editing || !settled) return null;
  const current = map.topics[topic.topicId]?.color;
  const own = map.topics[topic.topicId]?.text;
  const shown = topicText(map, topic.topicId);
  const level = map.topics[topic.topicId]?.parentId === null ? "root" : "other";
  // Anchored to the selected topic, on the side that faces the root, so the panel never covers the topic itself and
  // stays beside what you are editing (a map can be far larger than the screen). Rects are relative to the root's centre.
  const rects = layoutMindMap(map, getMeasurer());
  const r = rects.get(topic.topicId);
  const cy = r ? r.y + r.h / 2 : 0;
  const cx = r ? r.x + r.w / 2 : 0;
  const towardRootBelow = Math.abs(cy) >= Math.abs(cx) && cy < 0; // the topic is above the root: open downwards
  const toggle = (
    on: boolean,
    label: string,
    testId: string,
    content: React.ReactNode,
    onClick: () => void,
  ) => (
    <Button
      size="sm"
      variant={on ? "secondary" : "outline"}
      aria-pressed={on}
      aria-label={label}
      title={label}
      data-testid={testId}
      onClick={onClick}
    >
      {content}
    </Button>
  );

  const swatches = (
    <div className="flex gap-1" role="group" aria-label={t("map.branchColor")}>
      {BRANCH_HUES.map((hue) => (
        <button
          key={hue}
          type="button"
          className="size-5 rounded-full border"
          style={{
            background: HUE_TABLE[hue].base,
            outline: current === hue ? "2px solid currentColor" : undefined,
          }}
          aria-label={hue}
          title={hue}
          data-testid={`branch-${hue}`}
          onClick={() => setTopicColor(map.id, topic.topicId, current === hue ? undefined : hue)}
        />
      ))}
    </div>
  );

  const boldItalic = (
    <div className="flex gap-1" role="group" aria-label={t("map.textStyle")}>
      {toggle(shown.options.bold, t("map.bold"), "topic-bold", <b>B</b>, () =>
        setTopicText(map.id, topic.topicId, { bold: shown.options.bold ? false : true }),
      )}
      {toggle(own?.italic === true, t("map.italic"), "topic-italic", <i>I</i>, () =>
        setTopicText(map.id, topic.topicId, { italic: own?.italic ? undefined : true }),
      )}
    </div>
  );

  const position = towardRootBelow ? Position.Bottom : Position.Top;
  if (!expanded) {
    return (
      <NodeToolbar nodeId={topicKey(map.id, topic.topicId)} isVisible position={position} offset={20}>
        <div
          className={TOOLBAR_COMPACT}
          data-testid="map-toolbar"
          role="toolbar"
          aria-label={t("map.toolbar")}
        >
          {boldItalic}
          {swatches}
          <PanelSizeToggle />
        </div>
      </NodeToolbar>
    );
  }

  return (
    <NodeToolbar nodeId={topicKey(map.id, topic.topicId)} isVisible position={position} offset={20}>
      <div
        className={`${TOOLBAR_PANEL} relative`}
        data-testid="map-toolbar"
        role="toolbar"
        aria-label={t("map.toolbar")}
      >
        <PanelSizeToggle className="absolute end-1 top-1 size-6" />
        <RowLabel>{t("map.rowLayout")}</RowLabel>
        <div>
          <Choice
            value={map.layout}
            label={t("map.layout")}
            testId="map-layout"
            onChange={(v) => setMapLayout(map.id, v)}
            options={[
              { value: "balanced", content: "↔", label: t("map.layoutBalanced") },
              { value: "balancedVertical", content: "↕", label: t("map.layoutBalancedVertical") },
              { value: "right", content: "→", label: t("map.layoutRight") },
              { value: "down", content: "↓", label: t("map.layoutDown") },
            ]}
          />
        </div>
        <RowLabel>{t("map.rowText")}</RowLabel>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1" role="group" aria-label={t("map.textStyle")}>
            {toggle(shown.options.bold, t("map.bold"), "topic-bold", <b>B</b>, () =>
              setTopicText(map.id, topic.topicId, { bold: shown.options.bold ? false : true }),
            )}
            {toggle(own?.italic === true, t("map.italic"), "topic-italic", <i>I</i>, () =>
              setTopicText(map.id, topic.topicId, { italic: own?.italic ? undefined : true }),
            )}
            {toggle(own?.strike === true, t("map.strike"), "topic-strike", <s>S</s>, () =>
              setTopicText(map.id, topic.topicId, { strike: own?.strike ? undefined : true }),
            )}
            {toggle(shown.style.font === "hand", t("map.handwriting"), "topic-hand", "Aa", () =>
              setTopicText(map.id, topic.topicId, { font: shown.style.font === "hand" ? undefined : "hand" }),
            )}
          </div>
          <Choice
            value={own?.size ?? (level === "root" ? "L" : "M")}
            label={t("map.textSize")}
            testId="topic-size"
            onChange={(v) => setTopicText(map.id, topic.topicId, { size: v })}
            options={(["S", "M", "L", "XL"] as const).map((s) => ({ value: s, content: s, label: s }))}
          />
        </div>
        <RowLabel>{t("map.rowTopic")}</RowLabel>
        <div className="flex flex-wrap items-center gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button
                size="sm"
                variant="outline"
                aria-label={t("map.shape")}
                title={t("map.shape")}
                data-testid="topic-shape"
              >
                <ShapeGlyph kind={topicShape(map, topic.topicId)} />
                {t("map.shapeShort")}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-2" data-testid="topic-shape-picker">
              <div className="grid grid-cols-6 gap-1">
                {TOPIC_SHAPES.map((s) => {
                  const label = t(`map.shape.${s}` as StringKey);
                  return (
                    <Button
                      key={s}
                      size="icon-sm"
                      variant={topicShape(map, topic.topicId) === s ? "secondary" : "ghost"}
                      aria-label={label}
                      title={label}
                      data-testid={`topic-shape-${s}`}
                      onClick={() => setTopicShape(map.id, topic.topicId, s)}
                    >
                      <ShapeGlyph kind={s} />
                    </Button>
                  );
                })}
              </div>
              <Button
                size="sm"
                variant="outline"
                className="mt-2 w-full"
                disabled={map.topics[topic.topicId]?.shape === undefined}
                data-testid="topic-shape-default"
                onClick={() => setTopicShape(map.id, topic.topicId, undefined)}
              >
                {t("map.shapeDefault")}
              </Button>
            </PopoverContent>
          </Popover>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                size="sm"
                variant="outline"
                aria-label={t("map.pattern")}
                title={t("map.pattern")}
                data-testid="topic-pattern-button"
              >
                <PatternSwatch kind={map.topics[topic.topicId]?.pattern ?? "dots"} />
                {t("map.patternShort")}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-2" data-testid="topic-pattern-picker">
              <div className="grid grid-cols-6 gap-1">
                {TOPIC_PATTERNS.map((p) => {
                  const label = t(`map.pattern.${p}` as StringKey);
                  return (
                    <Button
                      key={p}
                      size="icon-sm"
                      variant={map.topics[topic.topicId]?.pattern === p ? "secondary" : "ghost"}
                      aria-label={label}
                      title={label}
                      data-testid={`topic-pattern-${p}`}
                      onClick={() =>
                        setTopicPattern(
                          map.id,
                          topic.topicId,
                          map.topics[topic.topicId]?.pattern === p ? undefined : p,
                        )
                      }
                    >
                      <PatternSwatch kind={p} />
                    </Button>
                  );
                })}
              </div>
              <Button
                size="sm"
                variant="outline"
                className="mt-2 w-full"
                disabled={!map.topics[topic.topicId]?.pattern}
                data-testid="topic-pattern-none"
                onClick={() => setTopicPattern(map.id, topic.topicId, undefined)}
              >
                {t("map.patternNone")}
              </Button>
            </PopoverContent>
          </Popover>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                size="sm"
                variant="outline"
                aria-label={t("map.icon")}
                title={t("map.icon")}
                data-testid="topic-icon-button"
              >
                {iconGlyph(map.topics[topic.topicId]?.icon ?? "lightbulb", 16)}
                {t("map.iconShort")}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-2" data-testid="topic-icon-picker">
              <div className="grid grid-cols-6 gap-1">
                {TOPIC_ICONS.map((name) => (
                  <Button
                    key={name}
                    size="icon-sm"
                    variant={map.topics[topic.topicId]?.icon === name ? "secondary" : "ghost"}
                    aria-label={name}
                    title={name}
                    data-testid={`topic-icon-${name}`}
                    onClick={() =>
                      setTopicIcon(
                        map.id,
                        topic.topicId,
                        map.topics[topic.topicId]?.icon === name ? undefined : name,
                      )
                    }
                  >
                    {iconGlyph(name, 16)}
                  </Button>
                ))}
              </div>
              <Button
                size="sm"
                variant="outline"
                className="mt-2 w-full"
                disabled={!map.topics[topic.topicId]?.icon}
                data-testid="topic-icon-none"
                onClick={() => setTopicIcon(map.id, topic.topicId, undefined)}
              >
                {t("map.iconNone")}
              </Button>
            </PopoverContent>
          </Popover>
        </div>
        <RowLabel>{t("map.branchColor")}</RowLabel>
        {swatches}
        <RowLabel>{t("map.rowBranches")}</RowLabel>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            data-testid="collapse-all"
            onClick={() => setAllCollapsed(map.id, true)}
          >
            {t("map.collapseAll")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            data-testid="expand-all"
            onClick={() => setAllCollapsed(map.id, false)}
          >
            {t("map.expandAll")}
          </Button>
        </div>
      </div>
    </NodeToolbar>
  );
}
