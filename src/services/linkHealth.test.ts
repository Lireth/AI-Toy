import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInitialData } from './seed';
import { checkWebsiteLink, checkWebsitesLinks, getStaleHealthTargets, healthFromResult, isHealthStale } from './linkHealth';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('链接健康巡检', () => {
  it('解析服务端正常与失效结果并映射为网站健康状态', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ ok: true, statusCode: 200, finalUrl: 'https://example.com/' }), { status: 200 })),
    );
    const okResult = await checkWebsiteLink('https://example.com');
    expect(okResult).toMatchObject({ ok: true, statusCode: 200, finalUrl: 'https://example.com/' });
    expect(healthFromResult(okResult)).toMatchObject({
      healthStatus: 'ok',
      healthStatusCode: 200,
      healthFinalUrl: 'https://example.com/',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ ok: false, statusCode: 404, finalUrl: 'https://example.com/missing' }), { status: 200 })),
    );
    const brokenResult = await checkWebsiteLink('https://example.com/missing');
    expect(brokenResult).toMatchObject({ ok: false, statusCode: 404 });
    expect(healthFromResult(brokenResult)).toMatchObject({
      healthStatus: 'broken',
      healthStatusCode: 404,
      healthFinalUrl: '',
    });

    expect(
      healthFromResult({ ok: false, statusCode: 403, finalUrl: '', checkedAt: 1 }),
    ).toMatchObject({ healthStatus: 'unknown', healthStatusCode: 403 });
    expect(
      healthFromResult({ ok: false, statusCode: 401, finalUrl: '', checkedAt: 1 }),
    ).toMatchObject({ healthStatus: 'unknown', healthStatusCode: 401 });
  });

  it('处理服务端错误与网络异常', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: 'CHECK_FAILED' }), { status: 502 })),
    );
    expect(await checkWebsiteLink('https://example.com')).toMatchObject({ ok: false, statusCode: null, error: '无法访问' });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network down');
      }),
    );
    expect(await checkWebsiteLink('https://example.com')).toMatchObject({ ok: false, error: '检测请求失败' });
  });

  it('识别从未检测或超过 7 天的过期链接', () => {
    const now = 1_800_000_000_000;
    const day = 86_400_000;
    const websites = [
      { id: 'a', healthCheckedAt: null },
      { id: 'b', healthCheckedAt: now - 2 * day },
      { id: 'c', healthCheckedAt: now - 8 * day },
    ] as Parameters<typeof getStaleHealthTargets>[0];
    expect(isHealthStale(websites[0], now)).toBe(true);
    expect(isHealthStale(websites[1], now)).toBe(false);
    expect(isHealthStale(websites[2], now)).toBe(true);
    expect(getStaleHealthTargets(websites, now).map((website) => website.id)).toEqual(['a', 'c']);
  });

  it('批量巡检按并发回调结果并汇总统计', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('broken')) {
          return new Response(JSON.stringify({ ok: false, statusCode: 500, finalUrl: '' }), { status: 200 });
        }
        return new Response(JSON.stringify({ ok: true, statusCode: 200, finalUrl: '' }), { status: 200 });
      }),
    );

    const data = createInitialData(true);
    const targets = data.websites.slice(0, 3);
    const updated: string[] = [];
    const progress: number[] = [];
    const summary = await checkWebsitesLinks(
      [
        ...targets,
        { ...targets[0], id: 'web_broken', url: 'https://broken.example.com' },
      ],
      {
        concurrency: 2,
        onResult: (id) => updated.push(id),
        onProgress: (done) => progress.push(done),
      },
    );

    expect(summary.total).toBe(4);
    expect(summary.ok).toBe(3);
    expect(summary.broken).toBe(1);
    expect(summary.results.web_broken.ok).toBe(false);
    expect(updated).toHaveLength(4);
    expect(progress[progress.length - 1]).toBe(4);
  });
});
