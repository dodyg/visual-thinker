import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { useT, type StringKey } from "@/features/i18n/i18n";
import { updatePreferences } from "@/features/settings/preferences";
import { api } from "@/rpc/api";
import type { ColorRef, Hue, Id } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { setCustomColor, setHue, updateStyle } from "@/store/actions/styles";
import { useUiStore } from "@/store/uiStore";
import { generateShades, hexToHsl, hslToHex, parseHex, pushRecent } from "./customColor";
import { HUE_ORDER } from "./palette";
import { resolveColor } from "./resolve";

/**
 * Colour popover for shapes (P4-01). Row 1: the ten hues (solid fill + Strong stroke). Row 2: recent custom colours.
 * "Custom…": hex field and HSL sliders. "No fill" and "No stroke" are always visible. Hovering a swatch previews it
 * on the selection (`uiStore.colorPreview`, not an `apply`); clicking applies it as one undoable change.
 */
export function ColorPicker({ ids }: { ids: readonly Id[] }) {
  const t = useT();
  const setPreview = useUiStore((s) => s.setColorPreview);
  const theme = useUiStore((s) => s.theme);
  const first = useBoardStore((s) => {
    const item = ids[0] ? s.doc.items[ids[0]] : undefined;
    return item?.type === "shape" ? item.style : undefined;
  });
  const [hovered, setHovered] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [hsl, setHsl] = useState({ h: 210, s: 60, l: 50 });
  const [hexText, setHexText] = useState(hslToHex({ h: 210, s: 60, l: 50 }));

  useEffect(() => {
    if (!open) return;
    void api.settings.getSettings({}).then((r) => setRecent([...r.settings.recentColors]));
  }, [open]);
  // A preview never outlives the popover (or the selection it was for).
  useEffect(() => () => setPreview(null), [setPreview]);
  useEffect(() => {
    if (!open) setPreview(null);
  }, [open, setPreview]);

  const preview = (fill?: ColorRef, stroke?: ColorRef) => setPreview({ ids, fill, stroke });
  const previewHue = (hue: Hue) => preview(`${hue}.base`, `${hue}.strong`);
  const previewHex = (hex: string) => {
    const s = generateShades(hex);
    preview(s.soft as ColorRef, s.strong as ColorRef);
  };

  const remember = (hex: string) => {
    const next = pushRecent(recent, hex);
    setRecent(next);
    void updatePreferences(api, { recentColors: next });
  };
  const applyHex = (hex: string) => {
    setCustomColor(ids, hex);
    remember(hex);
    setPreview(null);
  };
  const changeHsl = (next: typeof hsl) => {
    setHsl(next);
    const hex = hslToHex(next);
    setHexText(hex);
    previewHex(hex);
  };
  const typedHex = parseHex(hexText);

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setHovered(null);
      }}
    >
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline" data-testid="color-picker" aria-label={t("fmt.color")}>
          <span
            aria-hidden
            className="size-4 rounded-sm border-2"
            style={{
              background: (first && resolveColor(first.fill, theme, "fill")) || "transparent",
              borderColor: (first && resolveColor(first.stroke, theme, "stroke")) || "var(--border)",
            }}
          />
          {t("fmt.color")}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72" data-testid="color-popover" onMouseLeave={() => setPreview(null)}>
        <p className="text-sm font-medium">{t("color.title")}</p>
        <p className="text-muted-foreground -mt-2 text-xs" aria-live="polite">
          {hovered ?? t("color.titleHint")}
        </p>
        <div className="grid grid-cols-6 gap-2" role="group" aria-label={t("color.title")}>
          {HUE_ORDER.map((hue) => {
            const selected = first?.fill === `${hue}.base` && first?.stroke === `${hue}.strong`;
            const name = t(`hue.${hue}` as StringKey);
            return (
              <button
                key={hue}
                type="button"
                className="relative flex size-8 items-center justify-center rounded-md border-2"
                style={{
                  background: resolveColor(`${hue}.base` as ColorRef, theme, "fill") ?? undefined,
                  borderColor: resolveColor(`${hue}.strong` as ColorRef, theme, "stroke") ?? undefined,
                  boxShadow: selected ? "0 0 0 2px var(--background), 0 0 0 4px var(--ring)" : undefined,
                }}
                aria-label={name}
                aria-pressed={selected}
                title={name}
                data-testid={`hue-${hue}`}
                onMouseEnter={() => {
                  setHovered(name);
                  previewHue(hue);
                }}
                onMouseLeave={() => setHovered(null)}
                onFocus={() => {
                  setHovered(name);
                  previewHue(hue);
                }}
                onBlur={() => setPreview(null)}
                onClick={() => {
                  setHue(ids, hue);
                  setPreview(null);
                }}
              >
                {selected && (
                  <Check
                    className="size-4"
                    style={{ color: resolveColor(`${hue}.strong` as ColorRef, theme, "stroke") ?? undefined }}
                  />
                )}
              </button>
            );
          })}
        </div>

        <p className="text-muted-foreground text-xs font-medium">{t("color.recent")}</p>
        <div
          className="flex min-h-7 flex-wrap items-center gap-1.5"
          role="group"
          aria-label={t("color.recent")}
        >
          {recent.length === 0 && (
            <span className="text-muted-foreground text-xs">{t("color.noRecent")}</span>
          )}
          {recent.map((hex) => (
            <button
              key={hex}
              type="button"
              className="size-6 rounded-md border"
              style={{ background: hex }}
              aria-label={hex}
              title={hex}
              data-testid={`recent-${hex.slice(1)}`}
              onMouseEnter={() => previewHex(hex)}
              onClick={() => applyHex(hex)}
            />
          ))}
        </div>

        <hr className="-mx-1" />
        <p className="text-muted-foreground text-xs font-medium">{t("color.remove")}</p>
        <div className="flex flex-wrap gap-1.5">
          <Button
            size="sm"
            variant={first?.fill === "none" ? "secondary" : "outline"}
            data-testid="no-fill"
            onClick={() => updateStyle(ids, { fill: "none" })}
            onMouseEnter={() => preview("none")}
          >
            {t("color.noFill")}
          </Button>
          <Button
            size="sm"
            variant={first?.stroke === "none" ? "secondary" : "outline"}
            data-testid="no-stroke"
            onClick={() => updateStyle(ids, { stroke: "none" })}
            onMouseEnter={() => preview(undefined, "none")}
          >
            {t("color.noStroke")}
          </Button>
        </div>
        <Button
          size="sm"
          variant={custom ? "secondary" : "outline"}
          className="justify-start"
          data-testid="custom-color"
          aria-expanded={custom}
          onClick={() => setCustom((c) => !c)}
        >
          {t("color.custom")}
        </Button>

        {custom && (
          <div className="flex flex-col gap-2" data-testid="custom-panel">
            <div className="flex items-center gap-2">
              <span
                className="size-7 shrink-0 rounded-md border"
                style={{ background: typedHex ?? "transparent" }}
                aria-hidden
              />
              <Input
                value={hexText}
                aria-label={t("color.hex")}
                aria-invalid={typedHex === null}
                data-testid="custom-hex"
                className="h-8 font-mono"
                onChange={(e) => {
                  setHexText(e.target.value);
                  const hex = parseHex(e.target.value);
                  if (hex) {
                    setHsl(hexToHsl(hex));
                    previewHex(hex);
                  }
                }}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter" && typedHex) applyHex(typedHex);
                }}
              />
              <Button
                size="sm"
                disabled={!typedHex}
                data-testid="custom-apply"
                onClick={() => typedHex && applyHex(typedHex)}
              >
                {t("color.apply")}
              </Button>
            </div>
            {(
              [
                ["h", 0, 360, t("color.hue")],
                ["s", 0, 100, t("color.saturation")],
                ["l", 0, 100, t("color.lightness")],
              ] as const
            ).map(([k, min, max, label]) => (
              <div key={k} className="flex items-center gap-2">
                <span className="w-16 text-xs">{label}</span>
                <Slider
                  min={min}
                  max={max}
                  step={1}
                  value={[Math.round(hsl[k])]}
                  aria-label={label}
                  data-testid={`custom-${k}`}
                  onValueChange={([v]) => changeHsl({ ...hsl, [k]: v ?? 0 })}
                />
              </div>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
