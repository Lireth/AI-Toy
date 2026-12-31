import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VISITOR_PREFERENCES_KEY } from '../constants';
import { createInitialData } from './seed';
import {
  applyVisitorPreferences,
  clearVisitorPreferences,
  extractVisitorPreferencePatch,
  getSystemTheme,
  loadVisitorPreferences,
  resolveVisitorSettings,
  saveVisitorPreferences,
} from './preferences';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => { map.delete(key); },
    setItem: (key: string, value: string) => { map.set(key, String(value)); },
  };
}

describe('部署版访客本地偏好', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', { value: createMemoryStorage(), configurable: true });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('保存并合并偏好，损坏或非法字段安全回退', () => {
    expect(loadVisitorPreferences()).toEqual({});
    expect(saveVisitorPreferences({ theme: 'dark' })).toBe(true);
    expect(saveVisitorPreferences({ density: 'compact', sidebarCollapsed: true })).toBe(true);
    expect(loadVisitorPreferences()).toEqual({ theme: 'dark', density: 'compact', sidebarCollapsed: true });

    localStorage.setItem(VISITOR_PREFERENCES_KEY, JSON.stringify({ theme: 'neon', density: 'compact', sidebarCollapsed: 'yes' }));
    expect(loadVisitorPreferences()).toEqual({ density: 'compact' });

    localStorage.setItem(VISITOR_PREFERENCES_KEY, '{broken');
    expect(loadVisitorPreferences()).toEqual({});

    clearVisitorPreferences();
    expect(localStorage.getItem(VISITOR_PREFERENCES_KEY)).toBeNull();
  });

  it('默认跟随系统主题，已保存偏好覆盖快照默认值', () => {
    const base = createInitialData(true).settings;
    expect(resolveVisitorSettings({ ...base, theme: 'light' }, {}, 'dark').theme).toBe('dark');
    expect(
      resolveVisitorSettings(
        { ...base, theme: 'light', density: 'comfortable', sidebarCollapsed: false },
        { theme: 'light', density: 'compact', sidebarCollapsed: true },
        'dark',
      ),
    ).toMatchObject({ theme: 'light', density: 'compact', sidebarCollapsed: true });
  });

  it('applyVisitorPreferences 仅叠加展示设置，不修改导航数据引用', () => {
    const data = createInitialData(true);
    const appliedDefault = applyVisitorPreferences(data);
    expect(appliedDefault.pages).toBe(data.pages);
    expect(appliedDefault.categories).toBe(data.categories);
    expect(appliedDefault.websites).toBe(data.websites);
    expect(appliedDefault.settings.theme).toBe('light');

    saveVisitorPreferences({ theme: 'dark', density: 'compact', sidebarCollapsed: true });
    const applied = applyVisitorPreferences(data);
    expect(applied.pages).toBe(data.pages);
    expect(applied.websites).toBe(data.websites);
    expect(applied.settings).toMatchObject({ theme: 'dark', density: 'compact', sidebarCollapsed: true });
  });

  it('提取偏好补丁时忽略非访客字段', () => {
    expect(extractVisitorPreferencePatch({ theme: 'dark', accentColor: '#000000' })).toEqual({
      theme: 'dark',
      accentColor: '#000000',
    });
    expect(extractVisitorPreferencePatch({ sidebarCollapsed: true })).toEqual({ sidebarCollapsed: true });
    expect(extractVisitorPreferencePatch({ accentColor: '#000000' })).toEqual({ accentColor: '#000000' });
    expect(extractVisitorPreferencePatch({ accentColor: 'not-a-color' })).toEqual({});
    expect(extractVisitorPreferencePatch({ theme: 'system' })).toEqual({ theme: 'system' });
  });

  it('主题 system 跟随系统，访客强调色覆盖快照默认值', () => {
    const base = createInitialData(true).settings;
    expect(resolveVisitorSettings({ ...base, accentColor: '#FFE15A' }, { theme: 'system' }, 'dark').theme).toBe('dark');
    expect(resolveVisitorSettings({ ...base, accentColor: '#FFE15A' }, { accentColor: '#5478F5' }, 'light').accentColor).toBe('#5478F5');
    expect(resolveVisitorSettings({ ...base, accentColor: '#FFE15A' }, {}, 'light').accentColor).toBe('#FFE15A');
  });

  it('getSystemTheme 读取 prefers-color-scheme', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) } as unknown as Window);
    expect(getSystemTheme()).toBe('dark');
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) } as unknown as Window);
    expect(getSystemTheme()).toBe('light');
  });
});
