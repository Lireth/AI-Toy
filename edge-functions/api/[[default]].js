/**
 * EdgeOne Pages Edge Functions：全局访问统计后端。
 *
 * 路由：/api/visit（POST 上报访问）、/api/stats（GET 拉取汇总，可用 ?limit= 限制返回记录数）
 *
 * 数据按网站分片存储在 KV：stats_site:<websiteId>，网站索引存于 stats_sites，
 * 避免不同网站并发上报时相互覆盖；首次请求时会自动迁移旧版 stats_websites / stats_records。
 * 接口约定见 src/services/statsApi.ts。
 */

const LEGACY_WEBSITES_KEY = 'stats_websites';
const LEGACY_RECORDS_KEY = 'stats_records';
const SITES_INDEX_KEY = 'stats_sites';
const MIGRATED_KEY = 'stats_migrated';
const SITE_KEY_PREFIX = 'stats_site:';
const MAX_RECORDS = 5000;
const MAX_BODY_BYTES = 4096;
const MAX_ID_LENGTH = 128;
const WEBSITE_ID_PATTERN = /^[\p{L}\p{N}_.-]+$/u;
const RECORD_ID_PATTERN = /^[\p{L}\p{N}_.:-]+$/u;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=UTF-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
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

function isValidWebsiteId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_ID_LENGTH && WEBSITE_ID_PATTERN.test(value);
}

function siteKey(websiteId) {
  return `${SITE_KEY_PREFIX}${websiteId}`;
}

/** 旧版聚合结构：{ [websiteId]: { visitCount, lastVisitedAt } } */
function parseLegacyWebsites(raw) {
  const data = parseJson(raw, {});
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  const websites = {};
  for (const [id, value] of Object.entries(data)) {
    if (!isValidWebsiteId(id) || !value || typeof value !== 'object') continue;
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

/** 旧版记录数组：[{ id?, websiteId, visitedAt }] */
function parseLegacyRecords(raw) {
  const data = parseJson(raw, []);
  if (!Array.isArray(data)) return [];
  const records = [];
  for (const item of data) {
    if (!item || typeof item !== 'object') continue;
    if (typeof item.websiteId !== 'string' || typeof item.visitedAt !== 'number') continue;
    if (!Number.isFinite(item.visitedAt) || !isValidWebsiteId(item.websiteId)) continue;
    records.push({
      id: typeof item.id === 'string' ? item.id : undefined,
      websiteId: item.websiteId,
      visitedAt: item.visitedAt,
    });
  }
  return records.slice(-MAX_RECORDS);
}

function parseIndex(raw) {
  const data = parseJson(raw, []);
  if (!Array.isArray(data)) return [];
  const seen = new Set();
  const ids = [];
  for (const item of data) {
    if (!isValidWebsiteId(item) || seen.has(item)) continue;
    seen.add(item);
    ids.push(item);
  }
  return ids;
}

/** 网站分片结构：{ visitCount, lastVisitedAt, records: [{ id, visitedAt }] } */
function parseSiteShard(raw) {
  const data = parseJson(raw, null);
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const visitCount =
    typeof data.visitCount === 'number' && Number.isFinite(data.visitCount)
      ? Math.max(0, Math.floor(data.visitCount))
      : 0;
  const lastVisitedAt =
    typeof data.lastVisitedAt === 'number' && Number.isFinite(data.lastVisitedAt) ? data.lastVisitedAt : null;
  const records = [];
  if (Array.isArray(data.records)) {
    for (const item of data.records) {
      if (!item || typeof item !== 'object') continue;
      if (typeof item.id !== 'string' || !item.id) continue;
      if (typeof item.visitedAt !== 'number' || !Number.isFinite(item.visitedAt)) continue;
      records.push({ id: item.id, visitedAt: item.visitedAt });
    }
  }
  return { visitCount, lastVisitedAt, records: records.slice(-MAX_RECORDS) };
}

function recordId(websiteId, id, visitedAt) {
  return typeof id === 'string' && id ? id : `visit_${websiteId}_${visitedAt}`;
}

function mergeLastVisitedAt(current, incoming) {
  if (current === null) return incoming;
  if (incoming === null) return current;
  return Math.max(current, incoming);
}

/** 首次请求时把旧版全局聚合键迁移到按网站分片结构，可重复执行（幂等合并） */
async function ensureMigrated(kv) {
  if (await kv.get(MIGRATED_KEY)) return;

  const [rawWebsites, rawRecords, rawIndex] = await Promise.all([
    kv.get(LEGACY_WEBSITES_KEY),
    kv.get(LEGACY_RECORDS_KEY),
    kv.get(SITES_INDEX_KEY),
  ]);

  const legacyWebsites = parseLegacyWebsites(rawWebsites);
  const legacyRecords = parseLegacyRecords(rawRecords);
  const existingIndex = parseIndex(rawIndex);
  const existingEntries = await Promise.all(
    existingIndex.map(async (id) => [id, parseSiteShard(await kv.get(siteKey(id)))]),
  );

  const shards = new Map();
  for (const [id, shard] of existingEntries) {
    if (shard) shards.set(id, shard);
  }

  for (const [websiteId, stat] of Object.entries(legacyWebsites)) {
    const shard = shards.get(websiteId) || { visitCount: 0, lastVisitedAt: null, records: [] };
    shard.visitCount = Math.max(shard.visitCount, stat.visitCount);
    shard.lastVisitedAt = mergeLastVisitedAt(shard.lastVisitedAt, stat.lastVisitedAt);
    shards.set(websiteId, shard);
  }

  for (const record of legacyRecords) {
    const shard = shards.get(record.websiteId) || { visitCount: 0, lastVisitedAt: null, records: [] };
    const id = recordId(record.websiteId, record.id, record.visitedAt);
    if (!shard.records.some((item) => item.id === id)) {
      shard.records.push({ id, visitedAt: record.visitedAt });
    }
    shard.lastVisitedAt = mergeLastVisitedAt(shard.lastVisitedAt, record.visitedAt);
    shards.set(record.websiteId, shard);
  }

  for (const shard of shards.values()) {
    shard.records = shard.records.slice(-MAX_RECORDS);
    shard.visitCount = Math.max(shard.visitCount, shard.records.length);
  }

  await Promise.all(
    Array.from(shards, ([websiteId, shard]) => kv.put(siteKey(websiteId), JSON.stringify(shard))),
  );
  await Promise.all([
    kv.put(SITES_INDEX_KEY, JSON.stringify(Array.from(shards.keys()))),
    kv.put(MIGRATED_KEY, '1'),
  ]);
}

async function handleGet(request, kv) {
  const url = new URL(request.url);
  const limitParam = url.searchParams.get('limit');
  let limit = MAX_RECORDS;
  if (limitParam !== null) {
    const parsed = Number(limitParam);
    if (!Number.isInteger(parsed) || parsed <= 0) return json({ error: 'INVALID_LIMIT' }, 400);
    limit = Math.min(parsed, MAX_RECORDS);
  }

  await ensureMigrated(kv);
  const index = parseIndex(await kv.get(SITES_INDEX_KEY));
  const entries = await Promise.all(
    index.map(async (websiteId) => [websiteId, parseSiteShard(await kv.get(siteKey(websiteId)))]),
  );

  const websites = {};
  const records = [];
  for (const [websiteId, shard] of entries) {
    if (!shard) continue;
    websites[websiteId] = { visitCount: shard.visitCount, lastVisitedAt: shard.lastVisitedAt };
    for (const record of shard.records) {
      records.push({ id: record.id, websiteId, visitedAt: record.visitedAt });
    }
  }
  records.sort((a, b) => a.visitedAt - b.visitedAt);

  return json({
    websites,
    records: records.slice(-limit),
  });
}

async function handlePost(request, kv) {
  let text;
  try {
    text = await request.text();
  } catch {
    return json({ error: 'INVALID_BODY' }, 400);
  }
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
    return json({ error: 'PAYLOAD_TOO_LARGE' }, 413);
  }

  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return json({ error: 'INVALID_BODY' }, 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return json({ error: 'INVALID_BODY' }, 400);
  }

  const websiteId = typeof body.websiteId === 'string' ? body.websiteId.trim() : '';
  const visitedAt =
    typeof body.visitedAt === 'number' && Number.isFinite(body.visitedAt) && body.visitedAt >= 0
      ? body.visitedAt
      : null;
  if (!isValidWebsiteId(websiteId) || visitedAt === null) {
    return json({ error: 'INVALID_RECORD' }, 400);
  }

  if (body.id !== undefined && body.id !== null && typeof body.id !== 'string') {
    return json({ error: 'INVALID_RECORD' }, 400);
  }
  const rawRecordId = typeof body.id === 'string' ? body.id.trim() : '';
  if (rawRecordId && (rawRecordId.length > MAX_ID_LENGTH || !RECORD_ID_PATTERN.test(rawRecordId))) {
    return json({ error: 'INVALID_RECORD' }, 400);
  }
  const id = rawRecordId || `visit_${websiteId}_${visitedAt}`;

  await ensureMigrated(kv);
  const index = parseIndex(await kv.get(SITES_INDEX_KEY));
  const key = siteKey(websiteId);
  const shard = parseSiteShard(await kv.get(key)) || { visitCount: 0, lastVisitedAt: null, records: [] };

  const writes = [];
  // 同一 id 重复上报时保持幂等，避免刷新/重试导致重复计数
  if (!shard.records.some((item) => item.id === id)) {
    shard.visitCount += 1;
    shard.lastVisitedAt = mergeLastVisitedAt(shard.lastVisitedAt, visitedAt);
    shard.records.push({ id, visitedAt });
    shard.records = shard.records.slice(-MAX_RECORDS);
    writes.push(kv.put(key, JSON.stringify(shard)));
  }
  if (!index.includes(websiteId)) {
    index.push(websiteId);
    writes.push(kv.put(SITES_INDEX_KEY, JSON.stringify(index)));
  }
  if (writes.length) await Promise.all(writes);

  return json({ visitCount: shard.visitCount, lastVisitedAt: shard.lastVisitedAt });
}

export async function onRequest({ request, env }) {
  const kv = getKv(env);
  if (!kv) return json({ error: 'KV_NOT_BOUND' }, 500);

  const { pathname } = new URL(request.url);
  const path = pathname.replace(/\/+$/, '');

  if (request.method === 'GET' && path === '/api/stats') {
    return handleGet(request, kv);
  }

  if (request.method === 'POST' && path === '/api/visit') {
    return handlePost(request, kv);
  }

  return json({ error: 'NOT_FOUND' }, 404);
}
