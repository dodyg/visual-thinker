import { NodeToolbar, Position } from "@xyflow/react";
import { Bold, Italic } from "lucide-react";
import { useMemo } from "react";
import { Choice } from "@/components/Choice";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Toggle } from "@/components/ui/toggle";
import { ColorPicker } from "@/features/color/ColorPicker";
import { FEATURES } from "@/features/flags";
import { useT, type StringKey } from "@/features/i18n/i18n";
import type { ShapeItem, ShapeKind, ShapeStyle, TextStyle } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { alignItems, distributeItems, setLocked, type Align } from "@/store/actions/arrange";
import { expandSelection, groupItems, ungroupItems } from "@/store/actions/groups";
import { arrange, type Arrange } from "@/store/actions/items";
import { setCornerRadius, setShapeKind, updateStyle, updateTextStyle } from "@/store/actions/styles";
import { useUiStore } from "@/store/uiStore";

const KINDS: ShapeKind[] = [
  "rectangle",
  "roundedRectangle",
  "ellipse",
  "circle",
  "diamond",
  "triangle",
  "hexagon",
  "parallelogram",
  "cylinder",
  "text",
  "pill",
  "document",
  "smallCircle",
];

const CORNER_STEPS = ["0", "4", "8", "16", "24", "32", "999"] as const;

/** A 16 px preview of one corner: a sharp elbow at 0 up to a quarter circle for the softest steps. */
function CornerIcon({ radius }: { radius: number }) {
  const r = Math.min(radius, 12) * (radius >= 999 ? 1 : 0.75);
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
      <path d={`M2 14V${2 + r}${r > 0 ? `A${r} ${r} 0 0 1 ${2 + r} 2` : ""}H14`} strokeLinecap="round" />
    </svg>
  );
}

/** Formatting bar shown above the selected shapes. Every change goes through `apply` (undoable). */
export function FloatingToolbar() {
  const t = useT();
  const selection = useUiStore((s) => s.selection);
  const dragging = useBoardStore((s) => s.gestureBase !== null);
  const editing = useUiStore((s) => s.editing);
  const items = useBoardStore((s) => s.doc.items);

  const shapes = useMemo(
    () => [...selection].map((id) => items[id]).filter((i): i is ShapeItem => i?.type === "shape"),
    [selection, items],
  );
  const ids = useMemo(() => shapes.map((s) => s.id), [shapes]);
  const first = shapes[0];
  if (!first || dragging || editing) return null;

  const style: ShapeStyle = first.style;
  const text: TextStyle = style.text;

  return (
    <NodeToolbar nodeId={[...selection]} isVisible position={Position.Top} offset={12}>
      <div
        className="bg-background flex w-max max-w-[30rem] flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border p-1.5 shadow-md"
        data-testid="floating-toolbar"
        role="toolbar"
        aria-label={t("a11y.format")}
      >
        <ColorPicker ids={ids} />

        <Select value={first.kind} onValueChange={(k) => setShapeKind(ids, k as ShapeKind)}>
          <SelectTrigger size="sm" aria-label={t("fmt.shape")} data-testid="kind-select">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {KINDS.map((k) => (
              <SelectItem key={k} value={k}>
                {t(`shape.${k}` as StringKey)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Choice
          value={String(style.strokeWidth) as "1" | "2" | "3" | "4"}
          label={t("fmt.strokeWidth")}
          testId="stroke-width"
          onChange={(v) => updateStyle(ids, { strokeWidth: Number(v) as ShapeStyle["strokeWidth"] })}
          options={(["1", "2", "3", "4"] as const).map((v) => ({ value: v, content: v, label: `${v} px` }))}
        />
        <Choice
          value={style.strokeStyle}
          label={t("fmt.strokeStyle")}
          testId="stroke-style"
          onChange={(v) => updateStyle(ids, { strokeStyle: v })}
          options={[
            { value: "solid", content: "—", label: t("fmt.solid") },
            { value: "dashed", content: "- -", label: t("fmt.dashed") },
            { value: "dotted", content: "···", label: t("fmt.dotted") },
          ]}
        />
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
        <Toggle
          size="sm"
          pressed={style.shadow === "soft"}
          aria-label={t("fmt.shadow")}
          data-testid="shadow"
          onPressedChange={(on) => updateStyle(ids, { shadow: on ? "soft" : "none" })}
        >
          {t("fmt.shadow")}
        </Toggle>
        <Slider
          className="w-20"
          min={10}
          max={100}
          step={5}
          value={[Math.round(style.opacity * 100)]}
          aria-label={t("fmt.opacity")}
          data-testid="opacity"
          onValueChange={([v]) => updateStyle(ids, { opacity: (v ?? 100) / 100 })}
        />

        <Choice
          value={text.size}
          label={t("fmt.size")}
          testId="text-size"
          onChange={(v) => updateTextStyle(ids, { size: v })}
          options={(["S", "M", "L", "XL"] as const).map((v) => ({ value: v, content: v, label: v }))}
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
        <Toggle
          size="sm"
          pressed={text.bold === true}
          aria-label={t("fmt.bold")}
          data-testid="bold"
          onPressedChange={(on) => updateTextStyle(ids, on ? { bold: true } : { bold: undefined })}
        >
          <Bold />
        </Toggle>
        <Toggle
          size="sm"
          pressed={text.italic === true}
          aria-label={t("fmt.italic")}
          data-testid="italic"
          onPressedChange={(on) => updateTextStyle(ids, on ? { italic: true } : { italic: undefined })}
        >
          <Italic />
        </Toggle>
        <Choice
          value={text.align}
          label="Align"
          testId="text-align"
          onChange={(v) => updateTextStyle(ids, { align: v })}
          options={[
            { value: "left", content: "⇤", label: t("fmt.alignLeft") },
            { value: "center", content: "↔", label: t("fmt.alignCenter") },
            { value: "right", content: "⇥", label: t("fmt.alignRight") },
          ]}
        />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="outline" data-testid="arrange-menu">
              {t("fmt.arrange")}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {(["front", "forward", "backward", "back"] as Arrange[]).map((a) => (
              <DropdownMenuItem key={a} onSelect={() => arrange(ids, a)} data-testid={`arrange-${a}`}>
                {t(`arrange.${a}` as StringKey)}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            {(["left", "center", "right", "top", "middle", "bottom"] as Align[]).map((a) => (
              <DropdownMenuItem
                key={a}
                disabled={ids.length < 2}
                onSelect={() => alignItems(ids, a)}
                data-testid={`align-${a}`}
              >
                {t(`align.${a}` as StringKey)}
              </DropdownMenuItem>
            ))}
            {(["horizontal", "vertical"] as const).map((axis) => (
              <DropdownMenuItem
                key={axis}
                disabled={ids.length < 3}
                onSelect={() => distributeItems(ids, axis)}
                data-testid={`distribute-${axis}`}
              >
                {t(`distribute.${axis}` as StringKey)}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setLocked(ids, !first.locked)} data-testid="lock">
              {t(first.locked ? "unlock" : "lock")}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={ids.length < 2}
              onSelect={() => groupItems(expandSelection(useBoardStore.getState().doc, new Set(ids)))}
              data-testid="group"
            >
              {t("group")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => ungroupItems(ids)} data-testid="ungroup">
              {t("ungroup")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </NodeToolbar>
  );
}
