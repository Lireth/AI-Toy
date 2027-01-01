import { onRequest } from '../../edge-functions/api/[[default]].js';

/**
 * Cloudflare Workers 备用统计入口。
 *
 * 复用 edge-functions/api/[[default]].js 中与 EdgeOne 相同的统计处理器，
 * 仅补充跨域响应与路径兼容（/visit、/stats 与 /api/visit、/api/stats 均可）。
 * 等 EdgeOne KV 审核通过后，前端把 VITE_STATS_API_URL 改回 /api 即可，本文件无需改动。
 */

const STATS_ROUTES = {
  '/visit': '/api/visit',
  '/api/visit': '/api/visit',
  '/stats': '/api/stats',
  '/api/stats': '/api/stats',
};

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=UTF-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

function resolveAllowedOrigin(request, env) {
  const raw = env && typeof env.ALLOWED_ORIGINS === 'string' ? env.ALLOWED_ORIGINS : '';
  const allowed = raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (!allowed.length) return '*';
  const origin = request.headers.get('origin');
  if (!origin) return allowed[0];
  return allowed.includes(origin) ? origin : null;
}

function corsHeaders(corsOrigin) {
  const headers = new Headers();
  headers.set('Access-Control-Allow-Origin', corsOrigin);
  headers.set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type');
  headers.set('Access-Control-Max-Age', '86400');
  if (corsOrigin !== '*') headers.set('Vary', 'Origin');
  return headers;
}

function withCors(response, corsOrigin) {
  const headers = new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin', corsOrigin);
  if (corsOrigin !== '*') headers.set('Vary', 'Origin');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function buildApiRequest(request, targetPath) {
  const url = new URL(request.url);
  url.pathname = targetPath;
  const headers = new Headers(request.headers);
  headers.delete('content-length');
  const init = { method: request.method, headers };
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = await request.text();
  }
  return new Request(url.toString(), init);
}

export default {
  async fetch(request, env = {}) {
    const corsOrigin = resolveAllowedOrigin(request, env);
    if (!corsOrigin) return json({ error: 'CORS_FORBIDDEN' }, 403);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(corsOrigin) });
    }

    const pathname = new URL(request.url).pathname.replace(/\/+$/, '') || '/';
    const targetPath = STATS_ROUTES[pathname];
    if (!targetPath) return withCors(json({ error: 'NOT_FOUND' }, 404), corsOrigin);

    try {
      const apiRequest = await buildApiRequest(request, targetPath);
      const response = await onRequest({ request: apiRequest, env });
      return withCors(response, corsOrigin);
    } catch (error) {
      console.error('[AI-Toy] Cloudflare Worker 统计接口异常', error);
      return withCors(json({ error: 'INTERNAL_ERROR' }, 500), corsOrigin);
    }
  },
};
