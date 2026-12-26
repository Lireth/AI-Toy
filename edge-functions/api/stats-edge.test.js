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
