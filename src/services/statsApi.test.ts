import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const PENDING_KEY = 'ai-toy:stats-pending:v1';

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

function okResponse(visitCount: number, lastVisitedAt: number): Response {
  return new Response(JSON.stringify({ visitCount, lastVisitedAt }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function loadStatsApi() {
  vi.stubEnv('DEV', false);
  vi.stubEnv('VITE_STATS_API_URL', 'https://stats.example.com/api');
  vi.resetModules();
  return import('./statsApi');
}

describe('全局访问统计上报与重试队列', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', { value: createMemoryStorage(), configurable: true });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('v2 访问记录上报失败后进入本地队列，网络恢复后可补发并清空队列', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(okResponse(1, 1700000000000));
    vi.stubGlobal('fetch', fetchMock);

    const statsApi = await loadStatsApi();
    expect(statsApi.isGlobalStatsEnabled).toBe(true);

    const record = { id: 'visit_001', websiteId: 'web_001', visitedAt: 1700000000000 };
    await statsApi.reportVisit(record);
    expect(JSON.parse(localStorage.getItem(PENDING_KEY) || '[]')).toEqual([record]);

    await statsApi.flushPendingVisits();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
    const requestInit = fetchMock.mock.calls[1][1] as RequestInit;
    expect(JSON.parse(String(requestInit.body))).toEqual(record);
  });

  it('补发时跳过队列中的非法记录，网络仍失败时保留剩余队列', async () => {
    const validV2 = { id: 'visit_001', websiteId: 'web_001', visitedAt: 1700000000000 };
    const legacyV1 = {
      id: 'visit_002',
      websiteId: 'web_002',
      pageId: 'page_001',
      categoryId: 'cat_001',
      visitedAt: 1700000000001,
    };
    localStorage.setItem(PENDING_KEY, JSON.stringify([validV2, { id: 'broken' }, legacyV1]));

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(okResponse(1, validV2.visitedAt))
      .mockRejectedValueOnce(new Error('still offline'));
    vi.stubGlobal('fetch', fetchMock);

    const statsApi = await loadStatsApi();
    await statsApi.flushPendingVisits();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body))).toEqual(validV2);
    expect(JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body))).toEqual(legacyV1);
    expect(JSON.parse(localStorage.getItem(PENDING_KEY) || '[]')).toEqual([legacyV1]);
  });

  it('上报记录 ID 全局唯一，不会与本地顺序 ID 相同', async () => {
    const statsApi = await loadStatsApi();
    const base = { id: 'visit_004', websiteId: 'web_001', visitedAt: 1700000000000 };
    const first = statsApi.toReportVisitRecord(base);
    const second = statsApi.toReportVisitRecord(base);
    expect(first.id).not.toBe('visit_004');
    expect(first.id).toMatch(/^visit_web_001_1700000000000_[a-z0-9]+$/);
    expect(first.id).not.toBe(second.id);
    expect(first.websiteId).toBe(base.websiteId);
    expect(first.visitedAt).toBe(base.visitedAt);
  });
});
