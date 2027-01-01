import type { DensityMode, ThemeMode } from '../types';
import { getAccessibleAccentOnSoft, getContrastText, hexToRgba } from '../utils';
import { resolveTheme } from './preferences';

/** 把主题、强调色与密度统一写入根元素 CSS Variables / data 属性 */
export function applyDocumentTheme(
  theme: ThemeMode,
  accentColor: string,
  density: DensityMode,
  systemTheme?: ThemeMode,
): 'light' | 'dark' {
  const effective = resolveTheme(theme, systemTheme);
  if (typeof document === 'undefined') return effective;
  const root = document.documentElement;
  const dark = effective === 'dark';
  root.classList.toggle('dark', dark);
  const surface = dark ? '#171A20' : '#F4F5F7';
  root.style.setProperty('--accent-color', accentColor);
  root.style.setProperty('--accent-foreground', getContrastText(accentColor));
  root.style.setProperty('--accent-text', getAccessibleAccentOnSoft(accentColor, surface, dark ? 0.2 : 0.1));
  root.style.setProperty('--accent-soft', hexToRgba(accentColor, dark ? 0.2 : 0.1));
  root.style.setProperty('--accent-soft-strong', hexToRgba(accentColor, dark ? 0.3 : 0.18));
  root.style.setProperty('--accent-border', hexToRgba(accentColor, dark ? 0.5 : 0.35));
  root.dataset.density = density;
  root.dataset.theme = effective;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0f1115' : '#f4f5f7');
  return effective;
}
