import type { Api } from "@/rpc/api";
import { isRtl } from "@/features/i18n/i18n";
import { useUiStore, type Theme } from "@/store/uiStore";

export type SettingsDto = Awaited<ReturnType<Api["settings"]["getSettings"]>>["settings"];

export function resolveTheme(setting: string): Theme {
  if (setting === "light" || setting === "dark") return setting;
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

/** Applies theme and language to the page (class, lang, dir) and the UI store. */
export function applyPreferences(settings: Pick<SettingsDto, "theme" | "language">): void {
  const theme = resolveTheme(settings.theme);
  const language = settings.language === "ar" ? "ar" : "en";
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.lang = language;
  root.dir = isRtl(language) ? "rtl" : "ltr";
  useUiStore.setState({ theme, language });
}

/** Changes one or more settings: applies them now and persists them through the host. */
export async function updatePreferences(api: Api, patch: Partial<SettingsDto>): Promise<void> {
  const current = (await api.settings.getSettings({})).settings;
  const next = { ...current, ...patch };
  applyPreferences(next);
  await api.settings.setSettings({ settings: next });
}
