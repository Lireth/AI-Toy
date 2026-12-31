import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

describe('部署版访问上报 ID', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', { value: createMemoryStorage(), configurable: true });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('上报全局统计时使用唯一 ID，本地记录仍保留顺序 ID', async () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_STATS_API_URL', 'https://stats.example.com/api');
    const fetchMock = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      expect(String(url)).toContain('/visit');
      expect(init?.method).toBe('POST');
      return new Response(JSON.stringify({ visitCount: 1, lastVisitedAt: Date.now() }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.resetModules();

    const { useAppStore } = await import('./useAppStore');
    const site = useAppStore.getState().data.websites[0];
    useAppStore.getState().recordVisit(site.id);

    await vi.waitFor(() => {
      expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/visit'))).toBe(true);
    });
    const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/visit'))!;
    const body = JSON.parse(String((call[1] as RequestInit).body)) as { id: string; websiteId: string };
    expect(body.websiteId).toBe(site.id);
    expect(body.id).not.toMatch(/^visit_\d+$/);
    expect(body.id).toMatch(new RegExp(`^visit_${site.id}_\\d+_[a-z0-9]+$`));

    const localRecord = useAppStore.getState().data.visitRecords.at(-1);
    expect(localRecord?.id).toMatch(/^visit_\d+$/);
  });

  it('全局统计拉取失败后重置冷却，下一次同步会立即重试', async () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_STATS_API_URL', 'https://stats.example.com/api');
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ websites: {}, records: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);
    vi.resetModules();

    const { useAppStore } = await import('./useAppStore');
    await useAppStore.getState().syncGlobalStats();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await useAppStore.getState().syncGlobalStats();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
