// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { applyDocumentTheme } from './theme';

afterEach(() => {
  const root = document.documentElement;
  root.className = '';
  root.removeAttribute('style');
  delete root.dataset.density;
  delete root.dataset.theme;
});

describe('applyDocumentTheme', () => {
  it('把主题、强调色与布局密度写入根元素', () => {
    const effective = applyDocumentTheme('dark', '#6577D8', 'compact');
    const root = document.documentElement;
    expect(effective).toBe('dark');
    expect(root.classList.contains('dark')).toBe(true);
    expect(root.style.getPropertyValue('--accent-color')).toBe('#6577D8');
    expect(root.style.getPropertyValue('--accent-foreground')).toBe('#000000');
    expect(root.style.getPropertyValue('--accent-text')).toBe('#8492E0');
    expect(root.style.getPropertyValue('--accent-soft')).toContain('rgba(101, 119, 216');
    expect(root.dataset.density).toBe('compact');
    expect(root.dataset.theme).toBe('dark');
  });

  it('跟随系统主题并按强调色亮度计算前景色', () => {
    const root = document.documentElement;
    expect(applyDocumentTheme('system', '#FFE15A', 'comfortable', 'dark')).toBe('dark');
    expect(root.classList.contains('dark')).toBe(true);
    expect(root.style.getPropertyValue('--accent-foreground')).toBe('#171717');

    expect(applyDocumentTheme('system', '#FFE15A', 'comfortable', 'light')).toBe('light');
    expect(root.classList.contains('dark')).toBe(false);
    expect(root.dataset.theme).toBe('light');
  });
});
