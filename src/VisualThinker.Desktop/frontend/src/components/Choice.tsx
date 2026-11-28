import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

/** Single-value toggle group that ignores the "deselect" click, so one option is always active. */
export function Choice<T extends string>({
  value,
  options,
  onChange,
  label,
  testId,
}: {
  value: T;
  options: { value: T; content: React.ReactNode; label: string }[];
  onChange: (v: T) => void;
  label: string;
  testId: string;
}) {
  return (
    <ToggleGroup
      type="single"
      size="sm"
      value={value}
      aria-label={label}
      data-testid={testId}
      onValueChange={(v) => v && onChange(v as T)}
    >
      {options.map((o) => (
        <ToggleGroupItem key={o.value} value={o.value} aria-label={o.label} title={o.label}>
          {o.content}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
