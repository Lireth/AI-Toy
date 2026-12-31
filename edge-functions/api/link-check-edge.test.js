import { afterEach, describe, expect, it, vi } from 'vitest';
import { onRequest } from './[[default]].js';

function get(path) {
  return new Request(`https://ai-toy.example${path}`);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('链接健康巡检边缘接口', () => {
  it('HEAD 返回 2xx 时判定为可用并返回状态码与最终地址', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const response = await onRequest({
      request: get(`/api/link-check?url=${encodeURIComponent('https://example.com/page')}`),
      env: {},
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      statusCode: 200,
      finalUrl: 'https://example.com/page',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'HEAD', redirect: 'manual' });
  });

  it('HEAD 被 405 拒绝时回退 GET 轻量请求继续检测', async () => {
    const calls = [];
    const fetchMock = vi.fn(async (_url, options) => {
      calls.push(options);
      if (options.method === 'HEAD') return new Response(null, { status: 405 });
      return new Response('<html>ok</html>', { status: 200, headers: { 'content-type': 'text/html' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const response = await onRequest({
      request: get(`/api/link-check?url=${encodeURIComponent('https://example.com/')}`),
      env: {},
    });
    expect(await response.json()).toEqual({
      ok: true,
      statusCode: 200,
      finalUrl: 'https://example.com/',
    });
    expect(calls.map((options) => options.method)).toEqual(['HEAD', 'GET']);
    expect(calls[1].headers.range).toBe('bytes=0-0');
  });

  it('4xx/5xx 判定为失效并返回服务端状态码', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    const response = await onRequest({
      request: get(`/api/link-check?url=${encodeURIComponent('https://example.com/missing')}`),
      env: {},
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: false,
      statusCode: 404,
      finalUrl: 'https://example.com/missing',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('跟随重定向并返回最终地址，拒绝重定向到内网地址', async () => {
    const fetchMock = vi.fn(async (url) => {
      if (url === 'https://example.com/old') {
        return new Response(null, { status: 301, headers: { location: 'https://new.example.com/path' } });
      }
      return new Response(null, { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const redirected = await onRequest({
      request: get(`/api/link-check?url=${encodeURIComponent('https://example.com/old')}`),
      env: {},
    });
    expect(await redirected.json()).toEqual({
      ok: true,
      statusCode: 200,
      finalUrl: 'https://new.example.com/path',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const privateRedirect = vi.fn(async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/admin' } }));
    vi.stubGlobal('fetch', privateRedirect);
    const blocked = await onRequest({
      request: get(`/api/link-check?url=${encodeURIComponent('https://example.com/old')}`),
      env: {},
    });
    expect(blocked.status).toBe(502);
    expect(await blocked.json()).toEqual({ error: 'CHECK_FAILED' });
    expect(privateRedirect).toHaveBeenCalledTimes(1);
  });

  it('拒绝非法/内网目标，并将上游网络异常转换为 CHECK_FAILED', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    for (const raw of [
      '',
      'localhost:3000',
      'http://127.0.0.1/',
      'https://192.168.1.2/',
      'http://localhost./',
      'http://[::ffff:127.0.0.1]/',
      'http://[::ffff:10.0.0.1]/',
      'http://[fe90::1]/',
      'http://100.64.0.1/',
    ]) {
      const response = await onRequest({
        request: get(`/api/link-check?url=${encodeURIComponent(raw)}`),
        env: {},
      });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'INVALID_URL' });
    }
    expect(fetchMock).not.toHaveBeenCalled();

    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('network down');
    }));
    const failed = await onRequest({
      request: get(`/api/link-check?url=${encodeURIComponent('https://example.com/')}`),
      env: {},
    });
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({ error: 'CHECK_FAILED' });
  });
});
