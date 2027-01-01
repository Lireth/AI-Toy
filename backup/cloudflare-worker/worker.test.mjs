import { describe, expect, it } from 'vitest';
import worker from './worker.mjs';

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

function request(method, path, body, headers = {}) {
  const init = { method, headers: { ...headers } };
  if (body !== undefined) {
    init.headers['content-type'] = 'application/json';
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  return new Request(`https://ai-toy-stats.example${path}`, init);
}

describe('Cloudflare Worker 统计备用接口', () => {
  it('处理 OPTIONS 预检并返回 CORS 头', async () => {
    const response = await worker.fetch(
      request('OPTIONS', '/visit', undefined, {
        origin: 'https://site.example',
        'access-control-request-method': 'POST',
      }),
      { STATS_KV: createMemoryKv() },
    );
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('access-control-allow-methods')).toContain('POST');
    expect(response.headers.get('access-control-allow-headers')).toContain('Content-Type');
  });

  it('兼容 /visit 与 /api/visit，上报幂等并返回 CORS 头', async () => {
    const env = { STATS_KV: createMemoryKv() };
    const visit = { id: 'visit_001', websiteId: 'web_001', visitedAt: 1000 };

    const first = await worker.fetch(request('POST', '/visit', visit), env);
    expect(first.status).toBe(200);
    expect(first.headers.get('access-control-allow-origin')).toBe('*');
    expect(await first.json()).toEqual({ visitCount: 1, lastVisitedAt: 1000 });

    const duplicate = await worker.fetch(request('POST', '/api/visit', visit), env);
    expect(await duplicate.json()).toEqual({ visitCount: 1, lastVisitedAt: 1000 });
  });

  it('GET /stats 返回与原 EdgeOne 接口一致的汇总结构', async () => {
    const env = { STATS_KV: createMemoryKv() };
    await worker.fetch(request('POST', '/visit', { id: 'visit_001', websiteId: 'web_001', visitedAt: 1000 }), env);

    const stats = await worker.fetch(request('GET', '/stats'), env);
    expect(stats.status).toBe(200);
    expect(stats.headers.get('access-control-allow-origin')).toBe('*');
    expect(await stats.json()).toEqual({
      websites: { web_001: { visitCount: 1, lastVisitedAt: 1000 } },
      records: [{ id: 'visit_001', websiteId: 'web_001', visitedAt: 1000 }],
    });

    const apiStats = await worker.fetch(request('GET', '/api/stats'), env);
    expect(apiStats.status).toBe(200);
  });

  it('未知路径返回 404，未绑定 KV 返回 500', async () => {
    const notFound = await worker.fetch(request('GET', '/unknown'), { STATS_KV: createMemoryKv() });
    expect(notFound.status).toBe(404);
    expect(await notFound.json()).toEqual({ error: 'NOT_FOUND' });

    const noKv = await worker.fetch(request('GET', '/stats'), {});
    expect(noKv.status).toBe(500);
    expect(await noKv.json()).toEqual({ error: 'KV_NOT_BOUND' });
  });

  it('配置 ALLOWED_ORIGINS 后只允许指定来源', async () => {
    const env = { STATS_KV: createMemoryKv(), ALLOWED_ORIGINS: 'https://site.example' };

    const allowed = await worker.fetch(request('GET', '/stats', undefined, { origin: 'https://site.example' }), env);
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get('access-control-allow-origin')).toBe('https://site.example');

    const blocked = await worker.fetch(request('GET', '/stats', undefined, { origin: 'https://evil.example' }), env);
    expect(blocked.status).toBe(403);
    expect(blocked.headers.get('access-control-allow-origin')).toBeNull();
  });
});
