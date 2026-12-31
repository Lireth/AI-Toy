import { describe, expect, it } from 'vitest';
import { onRequest } from './[[default]].js';

function createMemoryKv() {
  const store = new Map();
  return {
    store,
    async get(key) {
      return store.has(key) ? store.get(key) : null;
    },
    async put(key, value) {
      store.set(key, String(value));
    },
  };
}

function request(method, path, body) {
  const init = { method };
  if (body !== undefined) {
    init.headers = { 'content-type': 'application/json' };
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  return new Request(`https://ai-toy.example${path}`, init);
}

describe('全局访问统计边缘函数', () => {
  it('未绑定 KV 时返回 500 KV_NOT_BOUND', async () => {
    const response = await onRequest({ request: request('GET', '/api/stats'), env: {} });
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'KV_NOT_BOUND' });
  });

  it('上报访问累计计数并按记录 id 保持幂等', async () => {
    const kv = createMemoryKv();
    const visit = { id: 'visit_001', websiteId: 'web_001', visitedAt: 1000 };
    const first = await onRequest({ request: request('POST', '/api/visit', visit), env: { STATS_KV: kv } });
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ visitCount: 1, lastVisitedAt: 1000 });

    const duplicate = await onRequest({ request: request('POST', '/api/visit', visit), env: { STATS_KV: kv } });
    expect(await duplicate.json()).toEqual({ visitCount: 1, lastVisitedAt: 1000 });

    const later = await onRequest({
      request: request('POST', '/api/visit', { id: 'visit_002', websiteId: 'web_001', visitedAt: 3000 }),
      env: { STATS_KV: kv },
    });
    expect(await later.json()).toEqual({ visitCount: 2, lastVisitedAt: 3000 });
  });

  it('缺少记录 id 时按 websiteId 与时间生成稳定 id', async () => {
    const kv = createMemoryKv();
    const payload = { websiteId: 'web_009', visitedAt: 5000 };
    const first = await onRequest({ request: request('POST', '/api/visit', payload), env: { STATS_KV: kv } });
    expect(await first.json()).toEqual({ visitCount: 1, lastVisitedAt: 5000 });

    const duplicate = await onRequest({ request: request('POST', '/api/visit', payload), env: { STATS_KV: kv } });
    expect(await duplicate.json()).toEqual({ visitCount: 1, lastVisitedAt: 5000 });
  });

  it('首次访问自动迁移旧版 stats_websites 与 stats_records 数据且不重复计数', async () => {
    const kv = createMemoryKv();
    kv.store.set(
      'stats_websites',
      JSON.stringify({ web_001: { visitCount: 3, lastVisitedAt: 2000 } }),
    );
    kv.store.set(
      'stats_records',
      JSON.stringify([
        { id: 'visit_001', websiteId: 'web_001', visitedAt: 1000 },
        { websiteId: 'web_002', visitedAt: 1500 },
      ]),
    );

    const migrated = await onRequest({ request: request('GET', '/api/stats'), env: { STATS_KV: kv } });
    expect(migrated.status).toBe(200);
    expect(await migrated.json()).toEqual({
      websites: {
        web_001: { visitCount: 3, lastVisitedAt: 2000 },
        web_002: { visitCount: 1, lastVisitedAt: 1500 },
      },
      records: [
        { id: 'visit_001', websiteId: 'web_001', visitedAt: 1000 },
        { id: 'visit_web_002_1500', websiteId: 'web_002', visitedAt: 1500 },
      ],
    });

    const duplicateLegacy = await onRequest({
      request: request('POST', '/api/visit', { id: 'visit_001', websiteId: 'web_001', visitedAt: 1000 }),
      env: { STATS_KV: kv },
    });
    expect(await duplicateLegacy.json()).toEqual({ visitCount: 3, lastVisitedAt: 2000 });

    const newVisit = await onRequest({
      request: request('POST', '/api/visit', { id: 'visit_004', websiteId: 'web_001', visitedAt: 2500 }),
      env: { STATS_KV: kv },
    });
    expect(await newVisit.json()).toEqual({ visitCount: 4, lastVisitedAt: 2500 });
  });

  it('拒绝明显晚于当前时间的访问时间，避免污染最近访问时间', async () => {
    const kv = createMemoryKv();
    const future = Date.now() + 60 * 60 * 1000;
    const response = await onRequest({
      request: request('POST', '/api/visit', { id: 'visit_future', websiteId: 'web_001', visitedAt: future }),
      env: { STATS_KV: kv },
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'INVALID_RECORD' });

    const stats = await onRequest({ request: request('GET', '/api/stats'), env: { STATS_KV: kv } });
    expect(await stats.json()).toEqual({ websites: {}, records: [] });
  });

  it('GET /api/stats 在短时缓存内不重复读取 KV，新上报会失效缓存', async () => {
    const kv = createMemoryKv();
    let reads = 0;
    const originalGet = kv.get;
    kv.get = async (key) => {
      reads += 1;
      return originalGet(key);
    };
    await onRequest({
      request: request('POST', '/api/visit', { id: 'visit_cache_1', websiteId: 'web_001', visitedAt: 1000 }),
      env: { STATS_KV: kv },
    });
    reads = 0;
    const first = await onRequest({ request: request('GET', '/api/stats'), env: { STATS_KV: kv } });
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    const readsAfterFirst = reads;
    expect(readsAfterFirst).toBeGreaterThan(0);

    const second = await onRequest({ request: request('GET', '/api/stats'), env: { STATS_KV: kv } });
    expect(await second.json()).toEqual(firstBody);
    expect(reads).toBe(readsAfterFirst);

    await onRequest({
      request: request('POST', '/api/visit', { id: 'visit_cache_2', websiteId: 'web_001', visitedAt: 2000 }),
      env: { STATS_KV: kv },
    });
    const third = await onRequest({ request: request('GET', '/api/stats'), env: { STATS_KV: kv } });
    expect((await third.json()).websites.web_001.visitCount).toBe(2);
  });

  it('不同网站并发上报互不覆盖计数', async () => {
    const kv = createMemoryKv();
    await onRequest({
      request: request('POST', '/api/visit', { id: 'visit_a1', websiteId: 'web_a', visitedAt: 1000 }),
      env: { STATS_KV: kv },
    });
    await onRequest({
      request: request('POST', '/api/visit', { id: 'visit_b1', websiteId: 'web_b', visitedAt: 1001 }),
      env: { STATS_KV: kv },
    });

    await Promise.all([
      onRequest({
        request: request('POST', '/api/visit', { id: 'visit_a2', websiteId: 'web_a', visitedAt: 2000 }),
        env: { STATS_KV: kv },
      }),
      onRequest({
        request: request('POST', '/api/visit', { id: 'visit_b2', websiteId: 'web_b', visitedAt: 2001 }),
        env: { STATS_KV: kv },
      }),
    ]);

    const stats = await onRequest({ request: request('GET', '/api/stats'), env: { STATS_KV: kv } });
    const body = await stats.json();
    expect(body.websites).toEqual({
      web_a: { visitCount: 2, lastVisitedAt: 2000 },
      web_b: { visitCount: 2, lastVisitedAt: 2001 },
    });
    expect(body.records).toHaveLength(4);
  });

  it('支持 limit 限制返回记录数并拒绝非法 limit', async () => {
    const kv = createMemoryKv();
    for (const [id, websiteId, visitedAt] of [
      ['visit_001', 'web_001', 1000],
      ['visit_002', 'web_002', 1500],
      ['visit_003', 'web_001', 2000],
    ]) {
      await onRequest({
        request: request('POST', '/api/visit', { id, websiteId, visitedAt }),
        env: { STATS_KV: kv },
      });
    }

    const limited = await onRequest({ request: request('GET', '/api/stats?limit=1'), env: { STATS_KV: kv } });
    expect(limited.status).toBe(200);
    const body = await limited.json();
    expect(body.records).toEqual([{ id: 'visit_003', websiteId: 'web_001', visitedAt: 2000 }]);

    for (const query of ['limit=0', 'limit=-1', 'limit=abc']) {
      const invalid = await onRequest({ request: request('GET', `/api/stats?${query}`), env: { STATS_KV: kv } });
      expect(invalid.status).toBe(400);
      expect(await invalid.json()).toEqual({ error: 'INVALID_LIMIT' });
    }
  });

  it('拒绝超大请求体与非法网站/记录 ID', async () => {
    const kv = createMemoryKv();
    const tooLarge = await onRequest({
      request: request('POST', '/api/visit', 'x'.repeat(5000)),
      env: { STATS_KV: kv },
    });
    expect(tooLarge.status).toBe(413);
    expect(await tooLarge.json()).toEqual({ error: 'PAYLOAD_TOO_LARGE' });

    const invalidWebsite = await onRequest({
      request: request('POST', '/api/visit', { id: 'visit_001', websiteId: 'web/../x', visitedAt: 1000 }),
      env: { STATS_KV: kv },
    });
    expect(invalidWebsite.status).toBe(400);
    expect(await invalidWebsite.json()).toEqual({ error: 'INVALID_RECORD' });

    const invalidRecord = await onRequest({
      request: request('POST', '/api/visit', { id: 'bad id', websiteId: 'web_001', visitedAt: 1000 }),
      env: { STATS_KV: kv },
    });
    expect(invalidRecord.status).toBe(400);
    expect(await invalidRecord.json()).toEqual({ error: 'INVALID_RECORD' });

    const invalidIdType = await onRequest({
      request: request('POST', '/api/visit', { id: 123, websiteId: 'web_001', visitedAt: 1000 }),
      env: { STATS_KV: kv },
    });
    expect(invalidIdType.status).toBe(400);
    expect(await invalidIdType.json()).toEqual({ error: 'INVALID_RECORD' });
  });

  it('GET /api/stats 返回汇总与记录，非法请求被拒绝', async () => {
    const kv = createMemoryKv();
    await onRequest({
      request: request('POST', '/api/visit', { id: 'visit_001', websiteId: 'web_001', visitedAt: 1000 }),
      env: { STATS_KV: kv },
    });
    const stats = await onRequest({ request: request('GET', '/api/stats'), env: { STATS_KV: kv } });
    expect(stats.status).toBe(200);
    expect(await stats.json()).toEqual({
      websites: { web_001: { visitCount: 1, lastVisitedAt: 1000 } },
      records: [{ id: 'visit_001', websiteId: 'web_001', visitedAt: 1000 }],
    });

    const invalidJson = await onRequest({ request: request('POST', '/api/visit', '{bad'), env: { STATS_KV: kv } });
    expect(invalidJson.status).toBe(400);
    expect(await invalidJson.json()).toEqual({ error: 'INVALID_BODY' });

    const invalidRecord = await onRequest({
      request: request('POST', '/api/visit', { websiteId: '', visitedAt: 'now' }),
      env: { STATS_KV: kv },
    });
    expect(invalidRecord.status).toBe(400);
    expect(await invalidRecord.json()).toEqual({ error: 'INVALID_RECORD' });

    const notFound = await onRequest({ request: request('GET', '/api/unknown'), env: { STATS_KV: kv } });
    expect(notFound.status).toBe(404);
    expect(await notFound.json()).toEqual({ error: 'NOT_FOUND' });
  });
});
