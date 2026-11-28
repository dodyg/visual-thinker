// Key-spec parsing and matching for the shortcut registry. A spec looks like "Mod+Shift+E", "Delete", "?" or
// "Shift+Digit1". `Mod` is Ctrl (or Cmd on macOS). "DigitN" matches the physical key, so Shift+1 works on any layout.

export interface KeyLike {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

export interface ParsedKeys {
  mod: boolean;
  shift: boolean;
  alt: boolean;
  /** Lower-case `key` value, or a `digitN` physical code. */
  key: string;
}

const MODIFIERS = new Set(["mod", "ctrl", "shift", "alt"]);

export function parseKeys(spec: string): ParsedKeys {
  const parts = spec.split("+");
  // A literal "+" key is written "Mod++": the last part is empty and the one before it is the key.
  const key = spec.endsWith("++") ? "+" : parts.at(-1)!;
  const mods = new Set(parts.slice(0, spec.endsWith("++") ? -2 : -1).map((p) => p.toLowerCase()));
  for (const m of mods) if (!MODIFIERS.has(m)) throw new Error(`Unknown modifier "${m}" in "${spec}"`);
  if (key === "") throw new Error(`Missing key in "${spec}"`);
  return {
    mod: mods.has("mod") || mods.has("ctrl"),
    shift: mods.has("shift"),
    alt: mods.has("alt"),
    key: key.toLowerCase(),
  };
}

/** Punctuation keys are reached with Shift on some layouts, so Shift is not part of their identity. */
const isPunctuation = (key: string) => key.length === 1 && !/[\p{L}\p{N}]/u.test(key);

export function matchKeys(spec: string | ParsedKeys, e: KeyLike): boolean {
  const p = typeof spec === "string" ? parseKeys(spec) : spec;
  if ((e.ctrlKey || e.metaKey) !== p.mod) return false;
  if (e.altKey !== p.alt) return false;
  if (!isPunctuation(p.key) && !p.key.startsWith("digit") && e.shiftKey !== p.shift) return false;
  if (p.key.startsWith("digit") && e.shiftKey !== p.shift) return false;
  return p.key.startsWith("digit") ? e.code?.toLowerCase() === p.key : e.key.toLowerCase() === p.key;
}

/** Display parts for the cheat sheet: "Mod+Shift+Z" becomes ["Ctrl", "Shift", "Z"]. */
export function displayKeys(spec: string): string[] {
  const p = parseKeys(spec);
  const key = p.key.startsWith("digit")
    ? p.key.slice(5)
    : p.key.length === 1
      ? p.key.toUpperCase()
      : titleCase(p.key);
  return [...(p.mod ? ["Ctrl"] : []), ...(p.alt ? ["Alt"] : []), ...(p.shift ? ["Shift"] : []), key];
}

const KEY_NAMES: Record<string, string> = {
  arrowleft: "←",
  arrowright: "→",
  arrowup: "↑",
  arrowdown: "↓",
  escape: "Esc",
  delete: "Del",
};

function titleCase(key: string): string {
  return KEY_NAMES[key] ?? key.charAt(0).toUpperCase() + key.slice(1);
}
