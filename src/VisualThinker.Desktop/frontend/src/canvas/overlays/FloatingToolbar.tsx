import { NodeToolbar, Position } from "@xyflow/react";
import { useGestureSettled } from "./useGestureSettled";
import { AlignCenter, AlignLeft, AlignRight, Bold, Italic, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Choice } from "@/components/Choice";
import { PanelSizeToggle, RowLabel, TOOLBAR_COMPACT } from "@/components/ToolbarRow";
import { ShapeIcon } from "@/components/ShapeIcon";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PatternSwatch, TOPIC_PATTERNS } from "@/features/mindmap/patterns";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Toggle } from "@/components/ui/toggle";
import { ColorPicker } from "@/features/color/ColorPicker";
import { FEATURES } from "@/features/flags";
import { useT, type StringKey } from "@/features/i18n/i18n";
import { HUE_ORDER } from "@/features/color/palette";
import { resolveColor, resolveTextColor } from "@/features/color/resolve";
import type { ColorRef, ShapeItem, ShapeKind, ShapeStyle, TextStyle } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { setCornerRadius, setShapeKind, updateStyle, updateTextStyle } from "@/store/actions/styles";
import { useUiStore } from "@/store/uiStore";
import { REPLACEMENT_KINDS } from "@/model/defaults";

const CORNER_STEPS = ["0", "4", "8", "16", "24", "32", "999"] as const;

/** A 16 px preview of one corner: a sharp elbow at 0 up to a quarter circle for the softest steps. */
function CornerIcon({ radius }: { radius: number }) {
  const r = Math.min(radius, 12) * (radius >= 999 ? 1 : 0.75);
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
    >
      <path d={`M2 14V${2 + r}${r > 0 ? `A${r} ${r} 0 0 1 ${2 + r} 2` : ""}H14`} strokeLinecap="round" />
    </svg>
  );
}

/** A short line sample: its thickness and dash pattern are the option. */
function LineIcon({ width, dash, round }: { width: number; dash?: string; round?: boolean }) {
  return (
    <svg width="22" height="14" viewBox="0 0 22 14" aria-hidden="true">
      <line
        x1="2"
        y1="7"
        x2="20"
        y2="7"
        stroke="currentColor"
        strokeWidth={width}
        strokeDasharray={dash}
        strokeLinecap={round ? "round" : "butt"}
      />
    </svg>
  );
}

/** Text colour popover: the ten hues (Strong shade) or "Automatic", which follows the fill again. One undo step each. */
function TextColorPicker({
  ids,
  color,
  fill,
}: {
  ids: readonly string[];
  color: ColorRef | undefined;
  fill: ColorRef;
}) {
  const t = useT();
  const theme = useUiStore((s) => s.theme);
  const shown = resolveTextColor(fill, color, theme);
  const choose = (c: ColorRef | undefined) => updateTextStyle(ids, { color: c });
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          size="icon-sm"
          variant="outline"
          aria-label={t("fmt.textColor")}
          title={t("fmt.textColor")}
          data-testid="text-color"
        >
          <span className="flex flex-col items-center leading-none">
            <span className="text-sm font-semibold">A</span>
            <span className="mt-0.5 h-0.5 w-3.5 rounded-full" style={{ background: shown }} />
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-2" data-testid="text-color-picker">
        {/* Light (Soft), mid (Base) and dark (Strong) shade of every hue, so text can be white or any tint. */}
        <div className="grid grid-cols-10 gap-1.5" role="group" aria-label={t("fmt.textColor")}>
          {(["soft", "base", "strong"] as const)
            .flatMap((shade) => HUE_ORDER.map((hue) => `${hue}.${shade}` as ColorRef))
            .map((ref) => {
              const hue = ref;
              return (
                <button
                  key={ref}
                  type="button"
                  className="size-5 rounded-full border"
                  style={{
                    background: resolveColor(ref, theme, "text") ?? undefined,
                    boxShadow:
                      color === ref ? "0 0 0 2px var(--background), 0 0 0 4px var(--ring)" : undefined,
                  }}
                  aria-label={hue}
                  aria-pressed={color === ref}
                  title={hue}
                  data-testid={`text-hue-${hue}`}
                  onClick={() => choose(ref)}
                />
              );
            })}
        </div>
        <Button
          size="sm"
          variant="outline"
          className="mt-2 w-full"
          disabled={!color}
          data-testid="text-color-auto"
          onClick={() => choose(undefined)}
        >
          {t("fmt.textColorAuto")}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

/** Formatting panel shown above the selected shapes, one labeled row per kind of setting. Every change is undoable. */
export function FloatingToolbar() {
  const t = useT();
  const selection = useUiStore((s) => s.selection);
  const settled = useGestureSettled();
  const editing = useUiStore((s) => s.editing);
  const expanded = useUiStore((s) => s.formatExpanded);
  const connecting = useUiStore((s) => s.tool === "connector"); // picking connector ends: no format panel
  const items = useBoardStore((s) => s.doc.items);

  const shapes = useMemo(
    () => [...selection].map((id) => items[id]).filter((i): i is ShapeItem => i?.type === "shape"),
    [selection, items],
  );
  const ids = useMemo(() => shapes.map((s) => s.id), [shapes]);
  const first = shapes[0];
  // The selection the user closed the panel for; any new selection (a different Set) shows it again.
  const [closedFor, setClosedFor] = useState<unknown>(null);
  if (!first || !settled || editing || connecting || closedFor === selection) return null;

  const style: ShapeStyle = first.style;
  const text: TextStyle = style.text;
  // Corner radius only shapes rectangles; for every other kind the row would do nothing.
  // Library icons are artwork on a transparent node: their own box, border, shadow and pattern are not drawn, so
  // those controls only appear when the selection holds at least one ordinary shape.
  const hasBox = shapes.some((x) => !x.symbol);
  const hasCorners = shapes.some((x) => x.kind === "rectangle" || x.kind === "roundedRectangle");
  const opacityPct = Math.round(style.opacity * 100);

  if (!expanded) {
    return (
      <NodeToolbar nodeId={[...selection]} isVisible position={Position.Top} offset={12}>
        <div
          className={TOOLBAR_COMPACT}
          data-testid="floating-toolbar"
          role="toolbar"
          aria-label={t("a11y.format")}
        >
          {hasBox && <ColorPicker ids={ids} />}
          <Toggle
            size="sm"
            pressed={text.bold === true}
            aria-label={t("fmt.bold")}
            title={t("fmt.bold")}
            data-testid="bold"
            onPressedChange={(on) => updateTextStyle(ids, on ? { bold: true } : { bold: undefined })}
          >
            <Bold />
          </Toggle>
          <Toggle
            size="sm"
            pressed={text.italic === true}
            aria-label={t("fmt.italic")}
            title={t("fmt.italic")}
            data-testid="italic"
            onPressedChange={(on) => updateTextStyle(ids, on ? { italic: true } : { italic: undefined })}
          >
            <Italic />
          </Toggle>
          <PanelSizeToggle />
          <Button
            size="icon-sm"
            variant="ghost"
            className="size-6"
            aria-label={t("fmt.closePanel")}
            title={t("fmt.closePanel")}
            data-testid="floating-toolbar-close"
            onClick={() => setClosedFor(selection)}
          >
            <X className="size-4" />
          </Button>
        </div>
      </NodeToolbar>
    );
  }

  return (
    <NodeToolbar nodeId={[...selection]} isVisible position={Position.Top} offset={12}>
      <div
        className="bg-background relative grid w-max grid-cols-[4.5rem_auto] items-center gap-x-3 gap-y-1.5 rounded-md border p-2 shadow-md"
        data-testid="floating-toolbar"
        role="toolbar"
        aria-label={t("a11y.format")}
      >
        <PanelSizeToggle className="absolute end-8 top-1 size-6" />
        <Button
          size="icon-sm"
          variant="ghost"
          className="absolute end-1 top-1 size-6"
          aria-label={t("fmt.closePanel")}
          title={t("fmt.closePanel")}
          data-testid="floating-toolbar-close"
          onClick={() => setClosedFor(selection)}
        >
          <X className="size-4" />
        </Button>
        {hasBox && (
          <>
            <RowLabel>{t("fmt.rowStyle")}</RowLabel>
            <div className="flex items-center gap-2">
              <ColorPicker ids={ids} />
              <Select value={first.kind} onValueChange={(k) => setShapeKind(ids, k as ShapeKind)}>
                <SelectTrigger size="sm" aria-label={t("fmt.shape")} data-testid="kind-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REPLACEMENT_KINDS.map((k) => (
                    <SelectItem key={k} value={k}>
                      <ShapeIcon kind={k} className="text-muted-foreground" />
                      {t(`shape.${k}` as StringKey)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <RowLabel>{t("fmt.rowBorder")}</RowLabel>
            <div className="flex items-center gap-2">
              <Choice
                value={String(style.strokeWidth) as "1" | "2" | "3" | "4"}
                label={t("fmt.strokeWidth")}
                testId="stroke-width"
                onChange={(v) => updateStyle(ids, { strokeWidth: Number(v) as ShapeStyle["strokeWidth"] })}
                options={(["1", "2", "3", "4"] as const).map((v) => ({
                  value: v,
                  content: <LineIcon width={Number(v)} />,
                  label: `${v} px`,
                }))}
              />
              <Choice
                value={style.strokeStyle}
                label={t("fmt.strokeStyle")}
                testId="stroke-style"
                onChange={(v) => updateStyle(ids, { strokeStyle: v })}
                options={[
                  { value: "solid", content: <LineIcon width={2} />, label: t("fmt.solid") },
                  { value: "dashed", content: <LineIcon width={2} dash="5 3" />, label: t("fmt.dashed") },
                  {
                    value: "dotted",
                    content: <LineIcon width={2} dash="1 3" round />,
                    label: t("fmt.dotted"),
                  },
                ]}
              />
            </div>
          </>
        )}

        {hasBox && hasCorners && (
          <>
            <RowLabel>{t("fmt.rowCorners")}</RowLabel>
            <Choice
              value={String(style.cornerRadius) as (typeof CORNER_STEPS)[number]}
              label={t("fmt.corners")}
              testId="corner-radius"
              onChange={(v) => setCornerRadius(ids, Number(v) as ShapeStyle["cornerRadius"])}
              options={CORNER_STEPS.map((v) => ({
                value: v,
                content: <CornerIcon radius={Number(v)} />,
                label: v === "0" ? t("fmt.cornerSharp") : v === "999" ? t("fmt.cornerRound") : `${v} px`,
              }))}
            />
          </>
        )}

        <RowLabel>{t("fmt.rowEffects")}</RowLabel>
        <div className="flex items-center gap-2">
          {hasBox && (
            <Toggle
              size="sm"
              variant="outline"
              pressed={style.shadow === "soft"}
              aria-label={t("fmt.shadow")}
              data-testid="shadow"
              onPressedChange={(on) => updateStyle(ids, { shadow: on ? "soft" : "none" })}
            >
              {t("fmt.shadow")}
            </Toggle>
          )}
          {shapes.some((x) => x.kind !== "text" && !x.symbol) && (
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={t("map.pattern")}
                  title={t("map.pattern")}
                  data-testid="shape-pattern-button"
                >
                  <PatternSwatch kind={style.pattern ?? "dots"} />
                  {t("map.patternShort")}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-2" data-testid="shape-pattern-picker">
                <div className="grid grid-cols-6 gap-1">
                  {TOPIC_PATTERNS.map((p) => {
                    const label = t(`map.pattern.${p}` as StringKey);
                    return (
                      <Button
                        key={p}
                        size="icon-sm"
                        variant={style.pattern === p ? "secondary" : "ghost"}
                        aria-label={label}
                        title={label}
                        data-testid={`shape-pattern-${p}`}
                        onClick={() => updateStyle(ids, { pattern: style.pattern === p ? undefined : p })}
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
                  disabled={!style.pattern}
                  data-testid="shape-pattern-none"
                  onClick={() => updateStyle(ids, { pattern: undefined })}
                >
                  {t("map.patternNone")}
                </Button>
              </PopoverContent>
            </Popover>
          )}
          <span className="text-muted-foreground ms-1 text-xs">{t("fmt.opacity")}</span>
          <Slider
            className="w-24"
            min={10}
            max={100}
            step={5}
            value={[opacityPct]}
            aria-label={t("fmt.opacity")}
            data-testid="opacity"
            onValueChange={([v]) => updateStyle(ids, { opacity: (v ?? 100) / 100 })}
          />
          <span className="text-muted-foreground w-9 text-end text-xs tabular-nums">{opacityPct}%</span>
        </div>

        <RowLabel>{t("fmt.rowText")}</RowLabel>
        <div className="flex items-center gap-2">
          <Choice
            value={text.size}
            label={t("fmt.size")}
            testId="text-size"
            onChange={(v) => updateTextStyle(ids, { size: v })}
            options={(["S", "M", "L", "XL"] as const).map((v) => ({
              value: v,
              content: v,
              label: `${t("fmt.size")} ${v}`,
            }))}
          />
          {FEATURES.handDrawn && (
            <Choice
              value={text.font}
              label={t("fmt.font")}
              testId="text-font"
              onChange={(v) => updateTextStyle(ids, { font: v })}
              options={[
                { value: "inter", content: "Aa", label: "Inter" },
                { value: "hand", content: "✎", label: "Caveat" },
              ]}
            />
          )}
          <TextColorPicker ids={ids} color={text.color} fill={style.fill} />
          <Toggle
            size="sm"
            pressed={text.bold === true}
            aria-label={t("fmt.bold")}
            title={t("fmt.bold")}
            data-testid="bold"
            onPressedChange={(on) => updateTextStyle(ids, on ? { bold: true } : { bold: undefined })}
          >
            <Bold />
          </Toggle>
          <Toggle
            size="sm"
            pressed={text.italic === true}
            aria-label={t("fmt.italic")}
            title={t("fmt.italic")}
            data-testid="italic"
            onPressedChange={(on) => updateTextStyle(ids, on ? { italic: true } : { italic: undefined })}
          >
            <Italic />
          </Toggle>
          <Choice
            value={text.align}
            label={t("fmt.align")}
            testId="text-align"
            onChange={(v) => updateTextStyle(ids, { align: v })}
            options={[
              { value: "left", content: <AlignLeft className="size-4" />, label: t("fmt.alignLeft") },
              { value: "center", content: <AlignCenter className="size-4" />, label: t("fmt.alignCenter") },
              { value: "right", content: <AlignRight className="size-4" />, label: t("fmt.alignRight") },
            ]}
          />
        </div>
      </div>
    </NodeToolbar>
  );
}
