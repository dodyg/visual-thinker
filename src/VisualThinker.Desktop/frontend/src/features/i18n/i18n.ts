import { useUiStore } from "@/store/uiStore";
import ar from "./ar.json";
import en from "./en.json";

export type StringKey = keyof typeof en;

const tables: Record<string, Record<string, string>> = { en, ar };

/** Translates a key for a language, falling back to English, then to the key itself. `{name}` is replaced from vars. */
export function translate(language: string, key: string, vars?: Record<string, string | number>): string {
  const text = tables[language]?.[key] ?? en[key as StringKey] ?? key;
  return vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text;
}

/** Hook: re-renders when the language changes. */
export function useT(): (key: StringKey, vars?: Record<string, string | number>) => string {
  const language = useUiStore((s) => s.language);
  return (key, vars) => translate(language, key, vars);
}

/** The UI language for a browser/OS locale such as "ar-EG": Arabic when it starts with "ar", otherwise English. */
export function languageFromLocale(locale: string | undefined): "en" | "ar" {
  return locale?.toLowerCase().startsWith("ar") ? "ar" : "en";
}

export function isRtl(language: string): boolean {
  return language === "ar";
}
