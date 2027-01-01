// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider } from '../ui/Toast';
import { WebsiteCard } from './WebsiteCard';
import { useAppStore } from '../../stores/useAppStore';
import { createInitialData } from '../../services/seed';

beforeEach(() => {
  useAppStore.getState().importData(createInitialData(true));
});

afterEach(cleanup);

describe('WebsiteCard 交互', () => {
  it('通过更多操作菜单收藏与置顶网站', () => {
    const website = useAppStore.getState().data.websites[0];
    render(
      <ToastProvider>
        <WebsiteCard website={website} />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: `更多操作：${website.name}` }));
    fireEvent.click(screen.getByRole('menuitem', { name: /收藏网站/ }));
    expect(useAppStore.getState().data.websites.find((w) => w.id === website.id)?.favorite).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: `更多操作：${website.name}` }));
    fireEvent.click(screen.getByRole('menuitem', { name: /置顶网站/ }));
    expect(useAppStore.getState().data.websites.find((w) => w.id === website.id)?.pinned).toBe(true);
  });

  it('卡片保持固定宽高（宽松与紧凑模式）', () => {
    const website = useAppStore.getState().data.websites[0];
    const { container, rerender } = render(
      <ToastProvider>
        <WebsiteCard website={website} />
      </ToastProvider>,
    );
    const card = container.firstElementChild as HTMLElement;
    expect(card.style.width).toBe('272px');
    expect(card.style.height).toBe('212px');

    rerender(
      <ToastProvider>
        <WebsiteCard website={website} compact />
      </ToastProvider>,
    );
    expect(card.style.width).toBe('272px');
    expect(card.style.height).toBe('180px');
  });

  it('标注厂商的网站会在卡片上显示厂商标签', () => {
    const website = { ...useAppStore.getState().data.websites[0], vendor: '字节跳动' };
    render(
      <ToastProvider>
        <WebsiteCard website={website} />
      </ToastProvider>,
    );
    expect(screen.getByLabelText('厂商：字节跳动')).toBeTruthy();
  });
});
