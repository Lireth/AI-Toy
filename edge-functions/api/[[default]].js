/**
 * EdgeOne Pages Edge Functions：全局访问统计与站点元数据/图标代理。
 *
 * 路由：
 * - POST /api/visit：上报访问；GET /api/stats：拉取汇总（可用 ?limit= 限制返回记录数）
 * - GET /api/metadata?url=：服务端抓取并解析站点标题、描述、图标
 * - GET /api/favicon?url=&size=&domain=：同源图标代理与多级兜底
 * - GET /api/link-check?url=：服务端检测目标链接可用性、状态码与最终地址
 *
 * 统计数据按网站分片存储在 KV：stats_site:<websiteId>，网站索引存于 stats_sites，
 * 避免不同网站并发上报时相互覆盖；首次请求时会自动迁移旧版 stats_websites / stats_records。
 * GET /api/stats 的聚合结果会在单个边缘实例内缓存 15 秒，上报新访问时立即失效。
 * 接口约定见 src/services/statsApi.ts 与 src/services/metadata.ts。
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
const METADATA_MAX_BYTES = 256 * 1024;
const METADATA_TIMEOUT_MS = 6000;
const FAVICON_TIMEOUT_MS = 4000;
const FAVICON_MAX_BYTES = 512 * 1024;
const LINK_CHECK_TIMEOUT_MS = 8000;
const METADATA_USER_AGENT = 'Mozilla/5.0 (compatible; AI-ToyMetadata/1.0)';
const MAX_VISIT_FUTURE_SKEW_MS = 5 * 60 * 1000;
const STATS_CACHE_TTL_MS = 15 * 1000;

// 每个 KV 绑定独立的内存缓存：短时间内重复拉取统计不再逐个读取网站分片
const statsResponseCache = new WeakMap();

function getStatsCache(kv) {
  let cache = statsResponseCache.get(kv);
  if (!cache) {
    cache = new Map();
    statsResponseCache.set(kv, cache);
  }
  return cache;
}

function invalidateStatsCache(kv) {
  getStatsCache(kv).clear();
}

function json(data, status = 200, cacheControl = 'no-store') {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=UTF-8',
      'cache-control': cacheControl,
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

  const cache = getStatsCache(kv);
  const cacheKey = String(limit);
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return json(cached.body);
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

  const body = {
    websites,
    records: records.slice(-limit),
  };
  cache.set(cacheKey, { expiresAt: Date.now() + STATS_CACHE_TTL_MS, body });
  return json(body);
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
    typeof body.visitedAt === 'number' &&
    Number.isFinite(body.visitedAt) &&
    body.visitedAt >= 0 &&
    body.visitedAt <= Date.now() + MAX_VISIT_FUTURE_SKEW_MS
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
  invalidateStatsCache(kv);

  return json({ visitCount: shard.visitCount, lastVisitedAt: shard.lastVisitedAt });
}

function decodeHtmlEntities(value) {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      try {
        return String.fromCodePoint(Number.parseInt(hex, 16));
      } catch {
        return '';
      }
    })
    .replace(/&#(\d+);/g, (_, num) => {
      try {
        return String.fromCodePoint(Number.parseInt(num, 10));
      } catch {
        return '';
      }
    })
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&');
}

function parseTagAttributes(tag) {
  const attrs = {};
  const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match;
  while ((match = pattern.exec(tag))) {
    const name = match[1].toLowerCase();
    if (name in attrs) continue;
    attrs[name] = decodeHtmlEntities(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return attrs;
}

function parseHtmlMetadata(html, baseUrl) {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const fallbackTitle = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim()) : '';

  const metas = {};
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const attrs = parseTagAttributes(tag);
    const key = (attrs.property || attrs.name || '').toLowerCase();
    const content = (attrs.content || '').trim();
    if (key && content && !metas[key]) metas[key] = content;
  }

  let favicon = '';
  const iconCandidates = [];
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
    const attrs = parseTagAttributes(tag);
    const rel = (attrs.rel || '').toLowerCase();
    const href = (attrs.href || '').trim();
    if (!href) continue;
    if (rel.includes('apple-touch-icon')) iconCandidates.unshift(href);
    else if (rel.split(/\s+/).includes('icon')) iconCandidates.push(href);
  }
  for (const href of iconCandidates) {
    try {
      const resolved = new URL(href, baseUrl);
      if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
        favicon = resolved.toString();
        break;
      }
    } catch {
      // 忽略非法图标地址，继续尝试下一个候选
    }
  }

  return {
    title: fallbackTitle || metas['og:title'] || metas['twitter:title'] || '',
    description: metas['description'] || metas['og:description'] || metas['twitter:description'] || '',
    favicon,
  };
}

function parseIpv4(host) {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  const octets = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : Number.NaN));
  if (octets.some((value) => !Number.isInteger(value) || value < 0 || value > 255)) return null;
  return octets;
}

function isPrivateIpv4(octets) {
  const [a, b, c] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true;
  return false;
}

function ipv4FromMappedIpv6(rest) {
  if (rest.includes('.')) return parseIpv4(rest);
  const groups = rest.split(':');
  if (groups.length !== 2 || !/^[0-9a-f]{1,4}$/.test(groups[0]) || !/^[0-9a-f]{1,4}$/.test(groups[1])) return null;
  const hi = Number.parseInt(groups[0], 16);
  const lo = Number.parseInt(groups[1], 16);
  return [(hi >> 8) & 255, hi & 255, (lo >> 8) & 255, lo & 255];
}

function isPrivateHostname(hostname) {
  // 去掉 IPv6 方括号与 FQDN 末尾点，避免 localhost. 之类的写法绕过校验
  const host = hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase();
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  const ipv4 = parseIpv4(host);
  if (ipv4) return isPrivateIpv4(ipv4);
  if (host.includes(':')) {
    if (host === '::1' || host === '::') return true;
    if (host.startsWith('::ffff:')) {
      const mapped = ipv4FromMappedIpv6(host.slice('::ffff:'.length));
      return mapped ? isPrivateIpv4(mapped) : true;
    }
    if (host.startsWith('64:ff9b:')) return true;
    const firstGroup = host.split(':')[0];
    if (!firstGroup) return true;
    const leading = Number.parseInt(firstGroup, 16);
    if (!Number.isFinite(leading)) return true;
    if ((leading & 0xfe00) === 0xfc00) return true;
    if ((leading & 0xffc0) === 0xfe80) return true;
    if ((leading & 0xff00) === 0xff00) return true;
    return false;
  }
  return !host.includes('.');
}

function normalizeTargetUrl(raw) {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value || value.length > 2048) return null;
  const withProtocol = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || isPrivateHostname(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

async function readTextWithLimit(response, maxBytes) {
  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    return text.length > maxBytes ? text.slice(0, maxBytes) : text;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        const keep = Math.max(0, value.byteLength - (total - maxBytes));
        if (keep > 0) text += decoder.decode(value.subarray(0, keep), { stream: true });
        await reader.cancel().catch(() => {});
        break;
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // 忽略释放异常
    }
  }
  return text;
}

async function cancelResponseBody(response) {
  try {
    if (response.body && typeof response.body.cancel === 'function') await response.body.cancel();
  } catch {
    // 忽略取消响应体时的异常
  }
}

async function fetchWithSafeRedirects(target, signal, options = {}) {
  const {
    method = 'GET',
    headers = {
      accept: 'text/html,application/xhtml+xml',
      'user-agent': METADATA_USER_AGENT,
    },
    maxRedirects = 3,
  } = options;
  let current = target;
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const response = await fetch(current, {
      method,
      redirect: 'manual',
      signal,
      headers,
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) return { response, finalUrl: current };
      let next;
      try {
        next = normalizeTargetUrl(new URL(location, current).toString());
      } catch {
        next = null;
      }
      await cancelResponseBody(response);
      if (!next) throw new Error('INVALID_REDIRECT');
      current = next;
      continue;
    }
    return { response, finalUrl: current };
  }
  throw new Error('TOO_MANY_REDIRECTS');
}

async function handleLinkCheck(request) {
  const url = new URL(request.url);
  const target = normalizeTargetUrl(url.searchParams.get('url'));
  if (!target) return json({ error: 'INVALID_URL' }, 400);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LINK_CHECK_TIMEOUT_MS);
  const headers = { accept: '*/*', 'user-agent': METADATA_USER_AGENT };
  try {
    let result = await fetchWithSafeRedirects(target, controller.signal, { method: 'HEAD', headers });
    if ([403, 405, 501].includes(result.response.status)) {
      await cancelResponseBody(result.response);
      result = await fetchWithSafeRedirects(target, controller.signal, {
        method: 'GET',
        headers: { ...headers, range: 'bytes=0-0' },
      });
    }
    const statusCode = result.response.status;
    const finalUrl = result.finalUrl;
    await cancelResponseBody(result.response);
    return json({ ok: statusCode >= 200 && statusCode < 400, statusCode, finalUrl });
  } catch {
    return json({ error: 'CHECK_FAILED' }, 502);
  } finally {
    clearTimeout(timer);
  }
}

async function handleMetadata(request) {
  const url = new URL(request.url);
  const target = normalizeTargetUrl(url.searchParams.get('url'));
  if (!target) return json({ error: 'INVALID_URL' }, 400);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), METADATA_TIMEOUT_MS);
  try {
    const { response } = await fetchWithSafeRedirects(target, controller.signal);
    if (!response.ok) return json({ error: 'METADATA_FETCH_FAILED' }, 502);
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (contentType && !contentType.includes('html') && !contentType.includes('xml')) {
      return json({ error: 'UNSUPPORTED_CONTENT_TYPE' }, 422);
    }
    const html = await readTextWithLimit(response, METADATA_MAX_BYTES);
    const meta = parseHtmlMetadata(html, target);
    if (!meta.title && !meta.description && !meta.favicon) {
      return json({ error: 'METADATA_NOT_FOUND' }, 404);
    }
    return json(
      { ...meta, domain: new URL(target).hostname.replace(/^www\./i, '') },
      200,
      'public, max-age=3600',
    );
  } catch {
    return json({ error: 'METADATA_FETCH_FAILED' }, 502);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFaviconBinary(source, signal) {
  const response = await fetch(source, {
    method: 'GET',
    redirect: 'follow',
    signal,
    headers: { accept: 'image/*,*/*;q=0.8' },
  });
  if (!response.ok) throw new Error(`图标源 HTTP ${response.status}`);
  const contentLength = Number(response.headers.get('content-length') || 0);
  if (contentLength > FAVICON_MAX_BYTES) throw new Error('图标体积超出限制');
  const buffer = await response.arrayBuffer();
  if (!buffer.byteLength || buffer.byteLength > FAVICON_MAX_BYTES) throw new Error('图标内容无效');
  return {
    buffer,
    contentType: response.headers.get('content-type') || 'image/x-icon',
  };
}

async function handleFavicon(request) {
  const url = new URL(request.url);
  const rawTarget = url.searchParams.get('url') || url.searchParams.get('domain') || '';
  const target = normalizeTargetUrl(rawTarget);
  if (!target) return json({ error: 'INVALID_URL' }, 400);

  const parsedSize = Number(url.searchParams.get('size') || 64);
  const size = Number.isFinite(parsedSize) && parsedSize > 0 ? Math.min(256, Math.max(16, Math.floor(parsedSize))) : 64;
  const domain = new URL(target).hostname.replace(/^www\./i, '');
  if (!domain) return json({ error: 'INVALID_URL' }, 400);

  const sources = [
    `https://icons.duckduckgo.com/ip3/${encodeURIComponent(domain)}.ico`,
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=${size}`,
  ];
  for (const source of sources) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FAVICON_TIMEOUT_MS);
    try {
      const { buffer, contentType } = await fetchFaviconBinary(source, controller.signal);
      return new Response(buffer, {
        status: 200,
        headers: {
          'content-type': contentType.startsWith('image/') ? contentType : 'image/x-icon',
          'cache-control': 'public, max-age=86400, s-maxage=604800',
          'x-content-type-options': 'nosniff',
        },
      });
    } catch {
      // 尝试下一个图标源
    } finally {
      clearTimeout(timer);
    }
  }
  return json({ error: 'ICON_NOT_FOUND' }, 404);
}

export async function onRequest({ request, env }) {
  const { pathname } = new URL(request.url);
  const path = pathname.replace(/\/+$/, '');

  if (request.method === 'GET' && path === '/api/metadata') {
    return handleMetadata(request);
  }

  if (request.method === 'GET' && path === '/api/favicon') {
    return handleFavicon(request);
  }

  if (request.method === 'GET' && path === '/api/link-check') {
    return handleLinkCheck(request);
  }

  const kv = getKv(env);
  if (!kv) return json({ error: 'KV_NOT_BOUND' }, 500);

  if (request.method === 'GET' && path === '/api/stats') {
    return handleGet(request, kv);
  }

  if (request.method === 'POST' && path === '/api/visit') {
    return handlePost(request, kv);
  }

  return json({ error: 'NOT_FOUND' }, 404);
}
