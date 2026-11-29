import type { Api } from "@/rpc/api";
import { isRtl } from "@/features/i18n/i18n";
import { applyThemeColors, findTheme } from "@/features/color/themes";
import { useUiStore, type Theme } from "@/store/uiStore";

export type SettingsDto = Awaited<ReturnType<Api["settings"]["getSettings"]>>["settings"];

function systemTheme(): Theme {
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

/** The light/dark mode a setting resolves to: a named theme has a fixed mode, "system" follows the OS. */
export function resolveTheme(setting: string): Theme {
  return findTheme(setting)?.mode ?? systemTheme();
}

/** Applies theme and language to the page (class, colours, lang, dir) and the UI store. */
export function applyPreferences(settings: Pick<SettingsDto, "theme" | "language"> & Partial<Pick<SettingsDto, "agentAccess">>): void {
  const named = findTheme(settings.theme);
  const themeSetting = named ? named.id : "system";
  const def = named ?? findTheme(systemTheme())!;
  const theme = def.mode;
  const language = settings.language === "ar" ? "ar" : "en";
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.lang = language;
  root.dir = isRtl(language) ? "rtl" : "ltr";
  applyThemeColors(def);
  useUiStore.setState({ theme, themeSetting, language, ...(settings.agentAccess === undefined ? {} : { agentAccess: settings.agentAccess }) });
  useUiStore.setState((s) => ({ themeRevision: s.themeRevision + 1 }));
}

/** While the preference is "system", follows the OS light/dark switch. Returns the unsubscribe function. */
export function followSystemTheme(): () => void {
  if (typeof matchMedia !== "function") return () => undefined;
  const query = matchMedia("(prefers-color-scheme: dark)");
  const onChange = () => {
    const { themeSetting, language } = useUiStore.getState();
    if (themeSetting === "system") applyPreferences({ theme: "system", language });
  };
  query.addEventListener?.("change", onChange);
  return () => query.removeEventListener?.("change", onChange);
}

/** Changes one or more settings: applies them now and persists them through the host. */
export async function updatePreferences(api: Api, patch: Partial<SettingsDto>): Promise<void> {
  const current = (await api.settings.getSettings({})).settings;
  const next = { ...current, ...patch };
  applyPreferences(next);
  await api.settings.setSettings({ settings: next });
}
