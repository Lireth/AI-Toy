/**
 * 工作区数据契约的单一事实源：前端（浏览器）与 MCP 服务（Node）共用同一份校验、
 * 归一化与工具函数，避免两套实现再次漂移。
 */

export const DATA_VERSION = 4;
export const MAX_VISIT_RECORDS = 5000;
export const DASHBOARD_MODULE_IDS = ['overview', 'categories', 'recent', 'added'];

const MAX_PAGES = 500;
const MAX_CATEGORIES = 5000;
const MAX_WEBSITES = 20000;
const MAX_RAW_VISIT_RECORDS = 50000;
const MAX_ID_LENGTH = 128;
const MAX_NAME_LENGTH = 200;
const MAX_DESCRIPTION_LENGTH = 1000;
const MAX_ICON_LENGTH = 4096;
const MAX_COLOR_LENGTH = 32;
const MAX_URL_LENGTH = 2048;
const MAX_TAGS = 12;
const MAX_TAG_LENGTH = 24;
const MAX_VENDOR_LENGTH = 60;
const HEX_COLOR_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

export function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function formatDateTime(timestamp = Date.now()) {
  const date = new Date(timestamp);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function isValidDateTimeString(value) {
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) return false;
  return !Number.isNaN(new Date(value.replace(' ', 'T')).getTime());
}

export function createId(prefix, existingIds = []) {
  const pattern = new RegExp(`^${prefix}_(\\d+)$`);
  let max = 0;
  for (const id of existingIds) {
    const matched = pattern.exec(id);
    if (matched) max = Math.max(max, Number(matched[1]));
  }
  return `${prefix}_${String(max + 1).padStart(3, '0')}`;
}

export function normalizeUrl(raw) {
  const value = String(raw ?? '').trim();
  if (!value || value.length > MAX_URL_LENGTH) return null;
  const withProtocol = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname;
    if (!host || (!host.includes('.') && host !== 'localhost' && !/^\d+\.\d+\.\d+\.\d+$/.test(host))) return null;
    if (/\s/.test(host)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/** 规范化去重键：忽略协议、www 前缀、默认端口、末尾斜杠与 hash */
export function getUrlKey(raw) {
  const normalized = normalizeUrl(raw);
  if (!normalized) return null;
  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname.replace(/\/+$/, '');
    return `${host}${path}${parsed.search}`;
  } catch {
    return null;
  }
}

function assertString(value, field) {
  if (typeof value !== 'string') throw new Error(`字段 ${field} 格式不正确`);
}

function assertMaxLength(value, field, maxLength) {
  if (value.length > maxLength) throw new Error(`字段 ${field} 长度超出限制（最多 ${maxLength} 字符）`);
}

function assertColor(value, field) {
  assertString(value, field);
  if (value.length > MAX_COLOR_LENGTH || !HEX_COLOR_PATTERN.test(value)) {
    throw new Error(`字段 ${field} 必须是十六进制颜色`);
  }
}

function assertNumber(value, field) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`字段 ${field} 格式不正确`);
}

function normalizeCreatedAt(value, field) {
  if (typeof value === 'number' && Number.isFinite(value)) return formatDateTime(value);
  if (typeof value === 'string' && isValidDateTimeString(value)) return value;
  throw new Error(`字段 ${field} 格式不正确`);
}

function normalizeSequentialIds(items, prefix) {
  const pattern = new RegExp(`^${prefix}_(\\d+)$`);
  let max = 0;
  for (const item of items) {
    const matched = pattern.exec(item.id);
    if (matched) max = Math.max(max, Number(matched[1]));
  }
  const idMap = new Map();
  const normalized = items.map((item) => {
    if (pattern.test(item.id)) return item;
    const nextId = `${prefix}_${String(++max).padStart(3, '0')}`;
    idMap.set(item.id, nextId);
    return { ...item, id: nextId };
  });
  return { items: normalized, idMap };
}

/** v1 -> v2：访问记录移除冗余的 pageId/categoryId，只保留 websiteId 与时间 */
function migrateV1ToV2(raw) {
  const visitRecords = Array.isArray(raw.visitRecords)
    ? raw.visitRecords.map((record) =>
        isRecord(record)
          ? { id: record.id, websiteId: record.websiteId, visitedAt: record.visitedAt }
          : record,
      )
    : raw.visitRecords;
  return { ...raw, version: 2, visitRecords };
}

/** v2 -> v3：网站新增收藏、置顶与标签字段，兼容旧版 isFavorite / isPinned 标记 */
function migrateV2ToV3(raw) {
  const websites = Array.isArray(raw.websites)
    ? raw.websites.map((item) => {
        if (!isRecord(item)) return item;
        return {
          ...item,
          favorite: typeof item.favorite === 'boolean' ? item.favorite : Boolean(item.isFavorite),
          pinned: typeof item.pinned === 'boolean' ? item.pinned : Boolean(item.isPinned),
          tags: Array.isArray(item.tags) ? item.tags : [],
        };
      })
    : raw.websites;
  return { ...raw, version: 3, websites };
}

/** v3 -> v4：网站新增厂商名称字段 */
function migrateV3ToV4(raw) {
  const websites = Array.isArray(raw.websites)
    ? raw.websites.map((item) =>
        isRecord(item) ? { ...item, vendor: normalizeVendor(item.vendor) } : item,
      )
    : raw.websites;
  return { ...raw, version: 4, websites };
}

const MIGRATIONS = {
  1: migrateV1ToV2,
  2: migrateV2ToV3,
  3: migrateV3ToV4,
};

export function normalizeTags(input) {
  if (!Array.isArray(input)) return [];
  const tags = [];
  const seen = new Set();
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const cleaned = item.trim().slice(0, MAX_TAG_LENGTH);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(cleaned);
    if (tags.length >= MAX_TAGS) break;
  }
  return tags;
}

export function normalizeVendor(input) {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, MAX_VENDOR_LENGTH);
}

export function migrateAppData(raw) {
  if (!isRecord(raw)) throw new Error('备份文件内容必须是 JSON 对象');
  const version = raw.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new Error(`不支持的数据版本：${String(version)}（当前支持版本 ${DATA_VERSION}）`);
  }
  if (version > DATA_VERSION) {
    throw new Error(`不支持的数据版本：${String(version)}（当前支持版本 ${DATA_VERSION}）`);
  }
  if (version === DATA_VERSION) return raw;

  let current = raw;
  let currentVersion = version;
  while (currentVersion < DATA_VERSION) {
    const migrate = MIGRATIONS[currentVersion];
    if (!migrate) throw new Error(`缺少数据版本 ${currentVersion} 的迁移脚本`);
    const migrated = migrate(current);
    if (!isRecord(migrated) || migrated.version !== currentVersion + 1) {
      throw new Error(`数据版本 ${currentVersion} 迁移失败`);
    }
    current = migrated;
    currentVersion = migrated.version;
  }
  return current;
}

function normalizeVisitRecordIds(items) {
  const pattern = /^visit_(\d+)$/;
  let max = 0;
  for (const item of items) {
    const matched = pattern.exec(item.id);
    if (matched) max = Math.max(max, Number(matched[1]));
  }
  const used = new Set();
  return items.map((item) => {
    let id = item.id;
    if (!id || used.has(id)) {
      do {
        id = `visit_${String(++max).padStart(3, '0')}`;
      } while (used.has(id));
    }
    used.add(id);
    return id === item.id ? item : { ...item, id };
  });
}

export function validateAppData(rawInput) {
  const raw = migrateAppData(rawInput);
  if (raw.version !== DATA_VERSION) {
    throw new Error(`不支持的数据版本：${String(raw.version)}（当前支持版本 ${DATA_VERSION}）`);
  }
  for (const key of ['pages', 'categories', 'websites', 'visitRecords']) {
    if (!Array.isArray(raw[key])) throw new Error(`数据缺少必要数组字段 ${key}`);
  }
  if (raw.pages.length > MAX_PAGES) throw new Error(`一级页面数量超过上限（最多 ${MAX_PAGES} 个）`);
  if (raw.categories.length > MAX_CATEGORIES) throw new Error(`二级分类数量超过上限（最多 ${MAX_CATEGORIES} 个）`);
  if (raw.websites.length > MAX_WEBSITES) throw new Error(`网站数量超过上限（最多 ${MAX_WEBSITES} 个）`);
  if (raw.visitRecords.length > MAX_RAW_VISIT_RECORDS) {
    throw new Error(`访问记录数量超过上限（最多 ${MAX_RAW_VISIT_RECORDS} 条）`);
  }
  if (!isRecord(raw.settings) || !isRecord(raw.dashboardLayout) || !Array.isArray(raw.dashboardLayout.modules)) {
    throw new Error('数据缺少设置或首页布局信息');
  }
  if (raw.dashboardLayout.modules.length > 100) throw new Error('首页模块配置数量超出限制');

  const rawPages = raw.pages.map((item, index) => {
    if (!isRecord(item)) throw new Error(`第 ${index + 1} 个页面数据无效`);
    assertString(item.id, 'page.id');
    assertMaxLength(item.id, 'page.id', MAX_ID_LENGTH);
    assertString(item.name, 'page.name');
    assertMaxLength(item.name, 'page.name', MAX_NAME_LENGTH);
    if (!item.id || !item.name.trim()) throw new Error('一级页面 ID 和名称不能为空');
    assertString(item.icon, 'page.icon');
    assertMaxLength(item.icon, 'page.icon', MAX_ICON_LENGTH);
    assertString(item.description, 'page.description');
    assertMaxLength(item.description, 'page.description', MAX_DESCRIPTION_LENGTH);
    assertColor(item.color, 'page.color');
    assertNumber(item.order, 'page.order');
    return {
      id: item.id,
      name: item.name,
      icon: item.icon,
      description: item.description,
      color: item.color,
      order: item.order,
      createdAt: normalizeCreatedAt(item.createdAt, 'page.createdAt'),
    };
  });
  if (new Set(rawPages.map((page) => page.id)).size !== rawPages.length) throw new Error('一级页面存在重复 ID');
  const { items: pages, idMap: pageIdMap } = normalizeSequentialIds(rawPages, 'page');
  const rawPageIds = new Set(rawPages.map((page) => page.id));

  const rawCategories = raw.categories.map((item, index) => {
    if (!isRecord(item)) throw new Error(`第 ${index + 1} 个分类数据无效`);
    assertString(item.id, 'category.id');
    assertMaxLength(item.id, 'category.id', MAX_ID_LENGTH);
    assertString(item.pageId, 'category.pageId');
    assertMaxLength(item.pageId, 'category.pageId', MAX_ID_LENGTH);
    assertString(item.name, 'category.name');
    assertMaxLength(item.name, 'category.name', MAX_NAME_LENGTH);
    assertString(item.description, 'category.description');
    assertMaxLength(item.description, 'category.description', MAX_DESCRIPTION_LENGTH);
    assertColor(item.color, 'category.color');
    assertNumber(item.order, 'category.order');
    if (!rawPageIds.has(item.pageId)) throw new Error(`分类「${item.name}」所属的一级页面不存在`);
    return {
      id: item.id,
      pageId: item.pageId,
      name: item.name,
      description: item.description,
      color: item.color,
      order: item.order,
      createdAt: normalizeCreatedAt(item.createdAt, 'category.createdAt'),
    };
  });
  if (new Set(rawCategories.map((category) => category.id)).size !== rawCategories.length) throw new Error('二级分类存在重复 ID');
  const { items: normalizedCategories, idMap: categoryIdMap } = normalizeSequentialIds(rawCategories, 'cat');
  const categories = normalizedCategories.map((category) => ({
    ...category,
    pageId: pageIdMap.get(category.pageId) ?? category.pageId,
  }));

  const categoryMap = new Map(categories.map((category) => [category.id, category]));
  if (categoryMap.size !== categories.length) throw new Error('二级分类存在重复 ID');

  const rawWebsites = raw.websites.map((item, index) => {
    if (!isRecord(item)) throw new Error(`第 ${index + 1} 个网站数据无效`);
    assertString(item.id, 'website.id');
    assertMaxLength(item.id, 'website.id', MAX_ID_LENGTH);
    assertString(item.name, 'website.name');
    assertMaxLength(item.name, 'website.name', MAX_NAME_LENGTH);
    assertString(item.url, 'website.url');
    assertString(item.icon, 'website.icon');
    assertMaxLength(item.icon, 'website.icon', MAX_ICON_LENGTH);
    assertString(item.description, 'website.description');
    assertMaxLength(item.description, 'website.description', MAX_DESCRIPTION_LENGTH);
    assertString(item.pageId, 'website.pageId');
    assertMaxLength(item.pageId, 'website.pageId', MAX_ID_LENGTH);
    assertString(item.categoryId, 'website.categoryId');
    assertMaxLength(item.categoryId, 'website.categoryId', MAX_ID_LENGTH);
    const normalizedUrl = normalizeUrl(item.url);
    if (!item.name.trim() || !normalizedUrl) throw new Error(`网站「${item.name}」的名称或 URL 无效`);
    const pageId = pageIdMap.get(item.pageId) ?? item.pageId;
    const categoryId = categoryIdMap.get(item.categoryId) ?? item.categoryId;
    const category = categoryMap.get(categoryId);
    if (!category || category.pageId !== pageId) {
      throw new Error(`网站「${item.name}」的页面与分类关联不一致`);
    }
    assertNumber(item.order, 'website.order');
    assertNumber(item.visitCount, 'website.visitCount');
    const githubUrl = typeof item.githubUrl === 'string' ? normalizeUrl(item.githubUrl) : null;
    const vendor = normalizeVendor(item.vendor);
    const healthStatus = item.healthStatus === 'ok' || item.healthStatus === 'broken' ? item.healthStatus : 'unknown';
    const healthStatusCode =
      typeof item.healthStatusCode === 'number' && Number.isFinite(item.healthStatusCode)
        ? Math.floor(item.healthStatusCode)
        : null;
    const healthCheckedAt =
      typeof item.healthCheckedAt === 'number' && Number.isFinite(item.healthCheckedAt)
        ? item.healthCheckedAt
        : null;
    const healthFinalUrl = typeof item.healthFinalUrl === 'string' ? normalizeUrl(item.healthFinalUrl) || '' : '';
    return {
      id: item.id,
      name: item.name,
      url: normalizedUrl,
      icon: item.icon,
      description: item.description,
      pageId,
      categoryId,
      githubUrl: githubUrl || '',
      vendor,
      favorite: typeof item.favorite === 'boolean' ? item.favorite : Boolean(item.isFavorite),
      pinned: typeof item.pinned === 'boolean' ? item.pinned : Boolean(item.isPinned),
      tags: normalizeTags(item.tags),
      order: item.order,
      createdAt: normalizeCreatedAt(item.createdAt, 'website.createdAt'),
      lastVisitedAt:
        typeof item.lastVisitedAt === 'number' && Number.isFinite(item.lastVisitedAt) && item.lastVisitedAt >= 0
          ? item.lastVisitedAt
          : null,
      visitCount: item.visitCount,
      healthStatus,
      healthStatusCode,
      healthCheckedAt,
      healthFinalUrl,
    };
  });
  if (new Set(rawWebsites.map((website) => website.id)).size !== rawWebsites.length) throw new Error('网站存在重复 ID');
  const { items: websites, idMap: websiteIdMap } = normalizeSequentialIds(rawWebsites, 'web');

  const rawVisitRecords = raw.visitRecords.map((item) => {
    if (!isRecord(item)) throw new Error('访问记录格式无效');
    assertString(item.id, 'record.id');
    assertMaxLength(item.id, 'record.id', MAX_ID_LENGTH);
    assertString(item.websiteId, 'record.websiteId');
    assertMaxLength(item.websiteId, 'record.websiteId', MAX_ID_LENGTH);
    assertNumber(item.visitedAt, 'record.visitedAt');
    return {
      id: item.id,
      websiteId: websiteIdMap.get(item.websiteId) ?? item.websiteId,
      visitedAt: item.visitedAt,
    };
  });
  const visitRecords = normalizeVisitRecordIds(rawVisitRecords);

  const settingsRaw = raw.settings;
  assertColor(settingsRaw.accentColor, 'settings.accentColor');

  const knownModules = new Set(DASHBOARD_MODULE_IDS);
  const importedModules = raw.dashboardLayout.modules
    .filter((module) => isRecord(module) && typeof module.id === 'string' && knownModules.has(module.id))
    .map((module) => ({ id: module.id, visible: Boolean(module.visible) }));
  const seenModuleIds = new Set(importedModules.map((module) => module.id));
  for (const id of DASHBOARD_MODULE_IDS) {
    if (!seenModuleIds.has(id)) importedModules.push({ id, visible: true });
  }

  return {
    version: DATA_VERSION,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    pages: [...pages].sort((a, b) => a.order - b.order),
    categories,
    websites,
    visitRecords: visitRecords.slice(-MAX_VISIT_RECORDS),
    settings: {
      theme: settingsRaw.theme === 'dark' || settingsRaw.theme === 'system' ? settingsRaw.theme : 'light',
      accentColor: settingsRaw.accentColor,
      sidebarCollapsed: Boolean(settingsRaw.sidebarCollapsed),
      density: settingsRaw.density === 'compact' ? 'compact' : 'comfortable',
    },
    dashboardLayout: { modules: importedModules },
  };
}

export function parseExportPayload(payload) {
  if (!isRecord(payload)) throw new Error('文件内容不是有效的 JSON 对象');
  if ('app' in payload || 'data' in payload) {
    if (payload.app !== 'AI-Toy') throw new Error('这不是 AI-Toy 导出的备份文件');
    if (
      typeof payload.version !== 'number' ||
      !Number.isInteger(payload.version) ||
      payload.version < 1 ||
      payload.version > DATA_VERSION
    ) {
      throw new Error(`不支持的备份版本：${String(payload.version)}`);
    }
    return validateAppData(payload.data);
  }
  return validateAppData(payload);
}
