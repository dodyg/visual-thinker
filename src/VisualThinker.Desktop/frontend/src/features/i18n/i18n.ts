import { useUiStore } from "@/store/uiStore";
import ar from "./ar.json";
import en from "./en.json";

export type StringKey = keyof typeof en;

const tables: Record<string, Record<string, string>> = { en, ar };

/** Translates a key for a language, falling back to English, then to the key itself. */
export function translate(language: string, key: string): string {
  return tables[language]?.[key] ?? en[key as StringKey] ?? key;
}

/** Hook: re-renders when the language changes. */
export function useT(): (key: StringKey) => string {
  const language = useUiStore((s) => s.language);
  return (key) => translate(language, key);
}

export function isRtl(language: string): boolean {
  return language === "ar";
}
