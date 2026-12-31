// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ToastProvider } from '../ui/Toast';
import { GlobalSearch } from './GlobalSearch';
import { useAppStore } from '../../stores/useAppStore';
import { useUiStore } from '../../stores/useUiStore';
import { createInitialData } from '../../services/seed';

beforeEach(() => {
  const data = createInitialData(true);
  data.settings.density = 'comfortable';
  useAppStore.getState().importData(data);
  useUiStore.getState().setSearchOpen(true);
});

afterEach(() => {
  cleanup();
  useUiStore.getState().setSearchOpen(false);
});

describe('GlobalSearch 命令面板', () => {
  it('可搜索并回车执行切换布局密度操作', async () => {
    render(
      <ToastProvider>
        <GlobalSearch />
      </ToastProvider>,
    );
    const input = screen.getByPlaceholderText(/搜索网站/);
    fireEvent.change(input, { target: { value: '紧凑布局' } });
    await waitFor(() => expect(screen.getByText('切换为紧凑布局')).toBeTruthy());
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(useAppStore.getState().data.settings.density).toBe('compact'));
    expect(useUiStore.getState().searchOpen).toBe(false);
  });
});
