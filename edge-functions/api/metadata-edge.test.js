import { afterEach, describe, expect, it, vi } from 'vitest';
import { onRequest } from './[[default]].js';

function get(path) {
  return new Request(`https://ai-toy.example${path}`);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('站点元数据与图标代理', () => {
  it('服务端解析标题、描述与图标并返回缓存头', async () => {
    const html = `<!doctype html><html><head>
      <title>Example &amp; Test</title>
      <meta name="description" content="A &quot;demo&quot; site">
      <meta property="og:title" content="OG Title">
      <link rel="apple-touch-icon" href="/apple.png">
      <link rel="icon" href="/favicon.ico">
    </head></html>`;
    const fetchMock = vi.fn(async () => new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await onRequest({
      request: get(`/api/metadata?url=${encodeURIComponent('https://example.com/page')}`),
      env: {},
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('max-age=3600');
    expect(await response.json()).toEqual({
      title: 'Example & Test',
      description: 'A "demo" site',
      favicon: 'https://example.com/apple.png',
      domain: 'example.com',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://example.com/page');
  });

  it('拒绝非法与内网/本机目标地址且不发起请求', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    for (const raw of [
      '',
      'javascript:alert(1)',
      'http://127.0.0.1/x',
      'localhost:3000',
      'https://192.168.1.2',
      'https://10.0.0.5',
      'http://localhost./x',
      'http://foo.localhost./',
      'http://[::ffff:127.0.0.1]/',
      'http://[::ffff:192.168.1.1]/',
      'http://[fe90::1]/',
      'http://[fc00::1]/',
      'http://100.64.0.1/',
      'http://169.254.169.254/latest/meta-data/',
    ]) {
      const response = await onRequest({
        request: get(`/api/metadata?url=${encodeURIComponent(raw)}`),
        env: {},
      });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'INVALID_URL' });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('允许访问公网 IPv6 目标地址', async () => {
    const html = '<html><head><title>IPv6 Site</title></head></html>';
    const fetchMock = vi.fn(async () => new Response(html, { status: 200, headers: { 'content-type': 'text/html' } }));
    vi.stubGlobal('fetch', fetchMock);
    const response = await onRequest({
      request: get(`/api/metadata?url=${encodeURIComponent('https://[2606:4700:4700::1111]/')}`),
      env: {},
    });
    expect(response.status).toBe(200);
    expect((await response.json()).title).toBe('IPv6 Site');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('上游非 HTML、失败或网络异常时返回标准化错误', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('%PDF', { status: 200, headers: { 'content-type': 'application/pdf' } })));
    const unsupported = await onRequest({
      request: get(`/api/metadata?url=${encodeURIComponent('https://example.com/file.pdf')}`),
      env: {},
    });
    expect(unsupported.status).toBe(422);
    expect(await unsupported.json()).toEqual({ error: 'UNSUPPORTED_CONTENT_TYPE' });

    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500 })));
    const failed = await onRequest({
      request: get(`/api/metadata?url=${encodeURIComponent('https://example.com/')}`),
      env: {},
    });
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({ error: 'METADATA_FETCH_FAILED' });

    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('network down');
    }));
    const networkError = await onRequest({
      request: get(`/api/metadata?url=${encodeURIComponent('https://example.com/')}`),
      env: {},
    });
    expect(networkError.status).toBe(502);
    expect(await networkError.json()).toEqual({ error: 'METADATA_FETCH_FAILED' });
  });

  it('图标代理按兜底顺序拉取并带有缓存头', async () => {
    const png = new Uint8Array([137, 80, 78, 71]);
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('ddg down'))
      .mockResolvedValueOnce(
        new Response(png, {
          status: 200,
          headers: { 'content-type': 'image/png', 'content-length': String(png.byteLength) },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const response = await onRequest({
      request: get(`/api/favicon?url=${encodeURIComponent('https://www.example.com/page')}&size=128`),
      env: {},
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('cache-control')).toContain('max-age=86400');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(png);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe('https://icons.duckduckgo.com/ip3/example.com.ico');
    expect(fetchMock.mock.calls[1][0]).toBe('https://www.google.com/s2/favicons?domain=example.com&sz=128');
  });

  it('图标代理拒绝非法地址并在所有来源失败后返回 404', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const invalid = await onRequest({ request: get('/api/favicon?url=localhost%3A3000'), env: {} });
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({ error: 'INVALID_URL' });
    const invalidMapped = await onRequest({
      request: get(`/api/favicon?url=${encodeURIComponent('http://[::ffff:127.0.0.1]/')}`),
      env: {},
    });
    expect(invalidMapped.status).toBe(400);
    expect(await invalidMapped.json()).toEqual({ error: 'INVALID_URL' });
    expect(fetchMock).not.toHaveBeenCalled();

    const failingFetch = vi.fn(async () => new Response('missing', { status: 404 }));
    vi.stubGlobal('fetch', failingFetch);
    const missing = await onRequest({
      request: get(`/api/favicon?url=${encodeURIComponent('https://example.com/')}`),
      env: {},
    });
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: 'ICON_NOT_FOUND' });
    expect(failingFetch).toHaveBeenCalledTimes(2);
  });
});
