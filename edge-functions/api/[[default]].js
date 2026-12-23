/**
 * EdgeOne Pages Edge Functions：全局访问统计后端。
 *
 * 路由：/api/visit（POST 上报访问）、/api/stats（GET 拉取汇总）
 * 数据存储在项目绑定的 KV 命名空间（变量名 STATS_KV）中。
 * 接口约定见 src/services/statsApi.ts。
 */

const WEBSITES_KEY = 'stats_websites';
const RECORDS_KEY = 'stats_records';
const MAX_RECORDS = 5000;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=UTF-8',
      'cache-control': 'no-store',
    },
  });
}

function getKv(env) {
  if (env && env.STATS_KV) return env.STATS_KV;
  if (typeof STATS_KV !== 'undefined') return STATS_KV;
  return null;
}

function parseJson(raw, fallback) {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function parseWebsites(raw) {
  const data = parseJson(raw, {});
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  const websites = {};
  for (const [id, value] of Object.entries(data)) {
    if (!value || typeof value !== 'object') continue;
    if (typeof value.visitCount !== 'number' || !Number.isFinite(value.visitCount)) continue;
    websites[id] = {
      visitCount: Math.max(0, Math.floor(value.visitCount)),
      lastVisitedAt:
        typeof value.lastVisitedAt === 'number' && Number.isFinite(value.lastVisitedAt)
          ? value.lastVisitedAt
          : null,
    };
  }
  return websites;
}

function parseRecords(raw) {
  const data = parseJson(raw, []);
  if (!Array.isArray(data)) return [];
  const records = [];
  for (const item of data) {
    if (!item || typeof item !== 'object') continue;
    if (typeof item.websiteId !== 'string' || typeof item.visitedAt !== 'number') continue;
    if (!Number.isFinite(item.visitedAt)) continue;
    records.push({
      id: typeof item.id === 'string' ? item.id : undefined,
      websiteId: item.websiteId,
      visitedAt: item.visitedAt,
    });
  }
  return records.slice(-MAX_RECORDS);
}

export async function onRequest({ request, env }) {
  const kv = getKv(env);
  if (!kv) return json({ error: 'KV_NOT_BOUND' }, 500);

  const { pathname } = new URL(request.url);
  const path = pathname.replace(/\/+$/, '');

  if (request.method === 'GET' && path === '/api/stats') {
    const [rawWebsites, rawRecords] = await Promise.all([
      kv.get(WEBSITES_KEY),
      kv.get(RECORDS_KEY),
    ]);
    return json({
      websites: parseWebsites(rawWebsites),
      records: parseRecords(rawRecords),
    });
  }

  if (request.method === 'POST' && path === '/api/visit') {
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'INVALID_BODY' }, 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return json({ error: 'INVALID_BODY' }, 400);
    }

    const websiteId = typeof body.websiteId === 'string' ? body.websiteId.trim() : '';
    const visitedAt =
      typeof body.visitedAt === 'number' && Number.isFinite(body.visitedAt) ? body.visitedAt : null;
    if (!websiteId || websiteId.length > 128 || visitedAt === null) {
      return json({ error: 'INVALID_RECORD' }, 400);
    }
    const id =
      typeof body.id === 'string' && body.id.trim()
        ? body.id.trim().slice(0, 128)
        : `visit_${websiteId}_${visitedAt}`;

    const [rawWebsites, rawRecords] = await Promise.all([
      kv.get(WEBSITES_KEY),
      kv.get(RECORDS_KEY),
    ]);
    const websites = parseWebsites(rawWebsites);
    const records = parseRecords(rawRecords);

    // 同一 id 重复上报时保持幂等，避免刷新/重试导致重复计数
    if (!records.some((item) => item.id === id)) {
      const previous = websites[websiteId];
      const visitCount = previous ? previous.visitCount + 1 : 1;
      const lastVisitedAt =
        previous && previous.lastVisitedAt !== null
          ? Math.max(previous.lastVisitedAt, visitedAt)
          : visitedAt;
      websites[websiteId] = { visitCount, lastVisitedAt };
      records.push({ id, websiteId, visitedAt });
      if (records.length > MAX_RECORDS) records.splice(0, records.length - MAX_RECORDS);

      await Promise.all([
        kv.put(WEBSITES_KEY, JSON.stringify(websites)),
        kv.put(RECORDS_KEY, JSON.stringify(records)),
      ]);
    }

    const stat = websites[websiteId] || { visitCount: 0, lastVisitedAt: visitedAt };
    return json({ visitCount: stat.visitCount, lastVisitedAt: stat.lastVisitedAt });
  }

  return json({ error: 'NOT_FOUND' }, 404);
}
