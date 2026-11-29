import { useRef } from "react";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { useT, type StringKey } from "@/features/i18n/i18n";
import { addShapeAndConnect, PICKER_KINDS } from "@/store/actions/connectors";
import { addStickyAndConnect } from "@/store/actions/sticky";
import { useUiStore } from "@/store/uiStore";

/**
 * Shown where a connector end was dropped on empty canvas: pick a shape to create there, joined to the connector's
 * start. Escape (or clicking away) cancels and leaves nothing behind, because nothing is created until a choice is made.
 */
export function ShapePicker() {
  const t = useT();
  const picker = useUiStore((s) => s.picker);
  const host = useRef<HTMLDivElement>(null);
  if (!picker) return null;

  // The popover is positioned in client coordinates against this fixed, zero-size anchor.
  const choose = (kind: (typeof PICKER_KINDS)[number]) => {
    const made = addShapeAndConnect(
      { itemId: picker.from, ...(picker.side ? { side: picker.side } : {}) },
      picker.at,
      kind,
    );
    const ui = useUiStore.getState();
    ui.setPicker(null);
    if (made) {
      ui.setSelection([made]);
      ui.setEditing(made); // straight into typing the label
    }
  };

  const chooseNote = () => {
    const made = addStickyAndConnect(
      { itemId: picker.from, ...(picker.side ? { side: picker.side } : {}) },
      picker.at,
    );
    const ui = useUiStore.getState();
    ui.setPicker(null);
    if (made) {
      ui.setSelection([made]);
      ui.setEditing(made);
    }
  };

  return (
    <Popover open onOpenChange={(open) => !open && useUiStore.getState().setPicker(null)}>
      <PopoverAnchor asChild>
        <div
          ref={host}
          style={{ position: "fixed", left: picker.screen.x, top: picker.screen.y, width: 0, height: 0 }}
        />
      </PopoverAnchor>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={8}
        className="w-48 gap-1 p-1.5"
        data-testid="shape-picker"
        aria-label={t("picker.title")}
      >
        {PICKER_KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            className="hover:bg-accent focus-visible:bg-accent rounded-md px-2 py-1 text-start text-sm outline-none"
            data-testid={`picker-${kind}`}
            onClick={() => choose(kind)}
          >
            {t(`shape.${kind}` as StringKey)}
          </button>
        ))}
        <button
          type="button"
          className="hover:bg-accent focus-visible:bg-accent rounded-md px-2 py-1 text-start text-sm outline-none"
          data-testid="picker-sticky"
          onClick={chooseNote}
        >
          {t("picker.sticky")}
        </button>
      </PopoverContent>
    </Popover>
  );
}
