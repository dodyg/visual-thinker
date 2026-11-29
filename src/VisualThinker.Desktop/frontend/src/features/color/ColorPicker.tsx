import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { useT, type StringKey } from "@/features/i18n/i18n";
import { updatePreferences } from "@/features/settings/preferences";
import { api } from "@/rpc/api";
import type { ColorRef, Hue, Id } from "@/model/types";
import { setCustomColor, setHue, updateStyle } from "@/store/actions/styles";
import { useUiStore } from "@/store/uiStore";
import { generateShades, hexToHsl, hslToHex, parseHex, pushRecent } from "./customColor";
import { HUE_ORDER, HUE_TABLE } from "./palette";

/**
 * Colour popover for shapes (P4-01). Row 1: the ten hues (Soft fill + Strong stroke). Row 2: recent custom colours.
 * "Custom…": hex field and HSL sliders. "No fill" and "No stroke" are always visible. Hovering a swatch previews it
 * on the selection (`uiStore.colorPreview`, not an `apply`); clicking applies it as one undoable change.
 */
export function ColorPicker({ ids }: { ids: readonly Id[] }) {
  const t = useT();
  const setPreview = useUiStore((s) => s.setColorPreview);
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
  const previewHue = (hue: Hue) => preview(`${hue}.soft`, `${hue}.strong`);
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
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline" data-testid="color-picker" aria-label={t("fmt.color")}>
          {t("fmt.color")}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64" data-testid="color-popover" onMouseLeave={() => setPreview(null)}>
        <div className="grid grid-cols-5 gap-1.5" role="group" aria-label={t("fmt.color")}>
          {HUE_ORDER.map((hue) => (
            <button
              key={hue}
              type="button"
              className="size-7 rounded-full border"
              style={{ background: HUE_TABLE[hue].base }}
              aria-label={t(`hue.${hue}` as StringKey)}
              title={t(`hue.${hue}` as StringKey)}
              data-testid={`hue-${hue}`}
              onMouseEnter={() => previewHue(hue)}
              onFocus={() => previewHue(hue)}
              onBlur={() => setPreview(null)}
              onClick={() => {
                setHue(ids, hue);
                setPreview(null);
              }}
            />
          ))}
        </div>

        <div className="flex min-h-7 flex-wrap items-center gap-1.5" role="group" aria-label={t("color.recent")}>
          {recent.length === 0 && <span className="text-muted-foreground text-xs">{t("color.noRecent")}</span>}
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

        <div className="flex gap-1.5">
          <Button
            size="sm"
            variant="outline"
            data-testid="no-fill"
            onClick={() => updateStyle(ids, { fill: "none" })}
            onMouseEnter={() => preview("none")}
          >
            {t("color.noFill")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            data-testid="no-stroke"
            onClick={() => updateStyle(ids, { stroke: "none" })}
            onMouseEnter={() => preview(undefined, "none")}
          >
            {t("color.noStroke")}
          </Button>
          <Button
            size="sm"
            variant={custom ? "secondary" : "outline"}
            data-testid="custom-color"
            onClick={() => setCustom((c) => !c)}
          >
            {t("color.custom")}
          </Button>
        </div>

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
              <Button size="sm" disabled={!typedHex} data-testid="custom-apply" onClick={() => typedHex && applyHex(typedHex)}>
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
