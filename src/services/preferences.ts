import type { AppData, DensityMode, ThemeMode, UserSettings } from '../types';
import { VISITOR_PREFERENCES_KEY } from '../constants';

export interface VisitorPreferences {
  theme?: ThemeMode;
  density?: DensityMode;
  sidebarCollapsed?: boolean;
  accentColor?: string;
}

const HEX_COLOR_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

function isValidAccentColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_PATTERN.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizePreferences(value: Record<string, unknown>): VisitorPreferences {
  const preferences: VisitorPreferences = {};
  if (value.theme === 'light' || value.theme === 'dark' || value.theme === 'system') preferences.theme = value.theme;
  if (value.density === 'comfortable' || value.density === 'compact') preferences.density = value.density;
  if (typeof value.sidebarCollapsed === 'boolean') preferences.sidebarCollapsed = value.sidebarCollapsed;
  if (isValidAccentColor(value.accentColor)) preferences.accentColor = value.accentColor;
  return preferences;
}

/** 只读部署版的访客本地展示偏好，与导航快照数据完全隔离 */
export function loadVisitorPreferences(): VisitorPreferences {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(VISITOR_PREFERENCES_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? sanitizePreferences(parsed) : {};
  } catch {
    return {};
  }
}

export function saveVisitorPreferences(patch: VisitorPreferences): boolean {
  const filtered = sanitizePreferences(patch as Record<string, unknown>);
  if (!Object.keys(filtered).length) return true;
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(
      VISITOR_PREFERENCES_KEY,
      JSON.stringify({ ...loadVisitorPreferences(), ...filtered }),
    );
    return true;
  } catch {
    return false;
  }
}

export function clearVisitorPreferences(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(VISITOR_PREFERENCES_KEY);
  } catch {
    // 忽略清理异常
  }
}

export function getSystemTheme(): ThemeMode {
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
}

export function resolveTheme(theme: ThemeMode, systemTheme: ThemeMode = getSystemTheme()): 'light' | 'dark' {
  if (theme === 'system') return systemTheme === 'dark' ? 'dark' : 'light';
  return theme === 'dark' ? 'dark' : 'light';
}

export function resolveVisitorSettings(
  base: UserSettings,
  preferences: VisitorPreferences,
  systemTheme: ThemeMode,
): UserSettings {
  const themePreference = preferences.theme;
  const theme =
    !themePreference || themePreference === 'system'
      ? systemTheme === 'dark'
        ? 'dark'
        : 'light'
      : themePreference;
  return {
    ...base,
    theme,
    accentColor: preferences.accentColor ?? base.accentColor,
    density: preferences.density ?? base.density,
    sidebarCollapsed:
      typeof preferences.sidebarCollapsed === 'boolean'
        ? preferences.sidebarCollapsed
        : base.sidebarCollapsed,
  };
}

export function applyVisitorPreferences(data: AppData): AppData {
  const preferences = loadVisitorPreferences();
  return {
    ...data,
    settings: resolveVisitorSettings(data.settings, preferences, getSystemTheme()),
  };
}

export function extractVisitorPreferencePatch(patch: Partial<UserSettings>): VisitorPreferences {
  const preferences: VisitorPreferences = {};
  if (patch.theme === 'light' || patch.theme === 'dark' || patch.theme === 'system') preferences.theme = patch.theme;
  if (patch.density === 'comfortable' || patch.density === 'compact') preferences.density = patch.density;
  if (typeof patch.sidebarCollapsed === 'boolean') preferences.sidebarCollapsed = patch.sidebarCollapsed;
  if (isValidAccentColor(patch.accentColor)) preferences.accentColor = patch.accentColor;
  return preferences;
}
