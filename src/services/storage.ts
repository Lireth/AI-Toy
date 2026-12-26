import type { AppData, Category, Page, VisitRecord, Website } from '../types';
import { CORRUPT_BACKUP_KEY, DATA_VERSION, DASHBOARD_MODULE_META, IS_LOCAL_DEV, MAX_VISIT_RECORDS, STORAGE_KEY, VISIT_RECORDS_KEY } from '../constants';
import { createInitialData, DEFAULT_DASHBOARD_LAYOUT } from './seed';
import { formatDateTime, isValidDateTimeString, normalizeUrl } from '../utils';
import workspaceSnapshot from '../data/workspace.json';

const DEV_WRITEBACK_ENDPOINT = '/__dev/workspace';
const DEV_WRITEBACK_DELAY = 300;
let devWritebackTimer: ReturnType<typeof setTimeout> | null = null;
let devWritebackPendingData: AppData | null = null;
let devWritebackFailed = false;
let lastSavedVisitsRef: VisitRecord[] | null = null;

function canWriteBackToWorkspace(): boolean {
  return IS_LOCAL_DEV && typeof window !== 'undefined' && typeof fetch === 'function';
}

function postDevWorkspaceWriteback(content: string): void {
  fetch(DEV_WRITEBACK_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: content,
    keepalive: true,
  })
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      if (devWritebackFailed) {
        devWritebackFailed = false;
        console.info('[AI-Toy] 已恢复回写 src/data/workspace.json');
      }
    })
    .catch((error: unknown) => {
      if (!devWritebackFailed) {
        devWritebackFailed = true;
        console.warn('[AI-Toy] 回写 src/data/workspace.json 失败，请确认使用 npm run dev 启动', error);
      }
    });
}

export function flushDevWorkspaceWriteback(): void {
  if (devWritebackTimer !== null) {
    clearTimeout(devWritebackTimer);
    devWritebackTimer = null;
  }
  const data = devWritebackPendingData;
  if (!data) return;
  devWritebackPendingData = null;
  postDevWorkspaceWriteback(serializeExport(data));
}

function scheduleDevWorkspaceWriteback(data: AppData): void {
  if (!canWriteBackToWorkspace()) return;
  // 只更新待写数据引用，序列化推迟到真正冲刷时执行，避免每次变更都格式化整份数据
  devWritebackPendingData = data;
  if (devWritebackTimer === null) {
    devWritebackTimer = setTimeout(flushDevWorkspaceWriteback, DEV_WRITEBACK_DELAY);
  }
}

if (typeof window !== 'undefined') {
  // 页面关闭/切走时把尚未冲刷的变更立即写出（keepalive 保证请求在卸载后仍能完成）
  window.addEventListener('pagehide', () => {
    if (devWritebackPendingData) flushDevWorkspaceWriteback();
  });
}

function loadWorkspaceSnapshot(): AppData | null {
  try {
    return parseExportPayload(workspaceSnapshot);
  } catch (error) {
    console.warn('[AI-Toy] 数据快照校验失败，已忽略 workspace.json 快照', error);
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertString(value: unknown, field: string): asserts value is string {
  if (typeof value !== 'string') throw new Error(`字段 ${field} 格式不正确`);
}

function assertNumber(value: unknown, field: string): asserts value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`字段 ${field} 格式不正确`);
}

function normalizeCreatedAt(value: unknown, field: string): string {
  if (typeof value === 'number' && Number.isFinite(value)) return formatDateTime(value);
  if (typeof value === 'string' && isValidDateTimeString(value)) return value;
  throw new Error(`字段 ${field} 格式不正确`);
}

function normalizeSequentialIds<T extends { id: string }>(
  items: T[],
  prefix: string,
): { items: T[]; idMap: Map<string, string> } {
  const pattern = new RegExp(`^${prefix}_(\\d+)$`);
  let max = 0;
  for (const item of items) {
    const matched = pattern.exec(item.id);
    if (matched) max = Math.max(max, Number(matched[1]));
  }
  const idMap = new Map<string, string>();
  const normalized = items.map((item) => {
    if (pattern.test(item.id)) return item;
    const nextId = `${prefix}_${String(++max).padStart(3, '0')}`;
    idMap.set(item.id, nextId);
    return { ...item, id: nextId };
  });
  return { items: normalized, idMap };
}

export function validateAppData(raw: unknown): AppData {
  if (!isRecord(raw)) throw new Error('备份文件内容必须是 JSON 对象');
  if (raw.version !== DATA_VERSION) {
    throw new Error(`不支持的数据版本：${String(raw.version)}（当前支持版本 ${DATA_VERSION}）`);
  }
  for (const key of ['pages', 'categories', 'websites', 'visitRecords'] as const) {
    if (!Array.isArray(raw[key])) throw new Error(`备份缺少必要数组字段 ${key}`);
  }
  if (!isRecord(raw.settings) || !isRecord(raw.dashboardLayout) || !Array.isArray(raw.dashboardLayout.modules)) {
    throw new Error('备份缺少设置或首页布局信息');
  }

  const rawPages: Page[] = (raw.pages as unknown[]).map((item, i) => {
    if (!isRecord(item)) throw new Error(`第 ${i + 1} 个页面数据无效`);
    assertString(item.id, 'page.id');
    assertString(item.name, 'page.name');
    if (!item.id || !item.name.trim()) throw new Error('一级页面 ID 和名称不能为空');
    assertString(item.icon, 'page.icon');
    assertString(item.description, 'page.description');
    assertString(item.color, 'page.color');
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
  if (new Set(rawPages.map((p) => p.id)).size !== rawPages.length) throw new Error('一级页面存在重复 ID');
  const { items: pages, idMap: pageIdMap } = normalizeSequentialIds(rawPages, 'page');
  const rawPageIds = new Set(rawPages.map((p) => p.id));

  const rawCategories: Category[] = (raw.categories as unknown[]).map((item, i) => {
    if (!isRecord(item)) throw new Error(`第 ${i + 1} 个分类数据无效`);
    assertString(item.id, 'category.id');
    assertString(item.pageId, 'category.pageId');
    assertString(item.name, 'category.name');
    assertString(item.description, 'category.description');
    assertString(item.color, 'category.color');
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
  if (new Set(rawCategories.map((c) => c.id)).size !== rawCategories.length) throw new Error('二级分类存在重复 ID');
  const { items: normalizedCategories, idMap: categoryIdMap } = normalizeSequentialIds(rawCategories, 'cat');
  const categories: Category[] = normalizedCategories.map((c) => ({
    ...c,
    pageId: pageIdMap.get(c.pageId) ?? c.pageId,
  }));

  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  if (categoryMap.size !== categories.length) throw new Error('二级分类存在重复 ID');

  const rawWebsites: Website[] = (raw.websites as unknown[]).map((item, i) => {
    if (!isRecord(item)) throw new Error(`第 ${i + 1} 个网站数据无效`);
    assertString(item.id, 'website.id');
    assertString(item.name, 'website.name');
    assertString(item.url, 'website.url');
    assertString(item.icon, 'website.icon');
    assertString(item.description, 'website.description');
    assertString(item.pageId, 'website.pageId');
    assertString(item.categoryId, 'website.categoryId');
    if (!item.name.trim() || !normalizeUrl(item.url)) throw new Error(`网站「${item.name}」的名称或 URL 无效`);
    const pageId = pageIdMap.get(item.pageId) ?? item.pageId;
    const categoryId = categoryIdMap.get(item.categoryId) ?? item.categoryId;
    const category = categoryMap.get(categoryId);
    if (!category || category.pageId !== pageId) {
      throw new Error(`网站「${item.name}」的页面与分类关联不一致`);
    }
    assertNumber(item.order, 'website.order');
    assertNumber(item.visitCount, 'website.visitCount');
    const githubUrl = typeof item.githubUrl === 'string' ? normalizeUrl(item.githubUrl) : null;
    const healthStatus =
      item.healthStatus === 'ok' || item.healthStatus === 'broken' ? item.healthStatus : 'unknown';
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
      url: normalizeUrl(item.url)!,
      icon: item.icon,
      description: item.description,
      pageId,
      categoryId,
      githubUrl: githubUrl || '',
      order: item.order,
      createdAt: normalizeCreatedAt(item.createdAt, 'website.createdAt'),
      lastVisitedAt: typeof item.lastVisitedAt === 'number' ? item.lastVisitedAt : null,
      visitCount: item.visitCount,
      healthStatus,
      healthStatusCode,
      healthCheckedAt,
      healthFinalUrl,
    };
  });
  if (new Set(rawWebsites.map((w) => w.id)).size !== rawWebsites.length) throw new Error('网站存在重复 ID');
  const { items: websites, idMap: websiteIdMap } = normalizeSequentialIds(rawWebsites, 'web');

  const rawVisitRecords: VisitRecord[] = (raw.visitRecords as unknown[]).map((item) => {
    if (!isRecord(item)) throw new Error('访问记录格式无效');
    assertString(item.id, 'record.id');
    assertString(item.websiteId, 'record.websiteId');
    assertNumber(item.visitedAt, 'record.visitedAt');
    return {
      id: item.id,
      websiteId: websiteIdMap.get(item.websiteId) ?? item.websiteId,
      pageId: typeof item.pageId === 'string' ? (pageIdMap.get(item.pageId) ?? item.pageId) : '',
      categoryId: typeof item.categoryId === 'string' ? (categoryIdMap.get(item.categoryId) ?? item.categoryId) : '',
      visitedAt: item.visitedAt,
    };
  });
  const { items: visitRecords } = normalizeSequentialIds(rawVisitRecords, 'visit');

  const settingsRaw = raw.settings;
  assertString(settingsRaw.accentColor, 'settings.accentColor');

  const knownModules = new Set<string>(DASHBOARD_MODULE_META.map((m) => m.id));
  const importedModules = raw.dashboardLayout.modules
    .filter((m): m is Record<string, unknown> => isRecord(m) && typeof m.id === 'string' && knownModules.has(m.id))
    .map((m) => ({ id: m.id as AppData['dashboardLayout']['modules'][number]['id'], visible: Boolean(m.visible) }));
  const seenModuleIds = new Set(importedModules.map((m) => m.id));
  for (const item of DEFAULT_DASHBOARD_LAYOUT.modules) {
    if (!seenModuleIds.has(item.id)) importedModules.push({ ...item });
  }

  return {
    version: DATA_VERSION,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    pages: [...pages].sort((a, b) => a.order - b.order),
    categories,
    websites,
    visitRecords: visitRecords.slice(-MAX_VISIT_RECORDS),
    settings: {
      theme: settingsRaw.theme === 'dark' ? 'dark' : 'light',
      accentColor: settingsRaw.accentColor,
      sidebarCollapsed: Boolean(settingsRaw.sidebarCollapsed),
      density: settingsRaw.density === 'compact' ? 'compact' : 'comfortable',
    },
    dashboardLayout: { modules: importedModules },
  };
}

export function parseExportPayload(payload: unknown): AppData {
  if (!isRecord(payload)) throw new Error('文件内容不是有效的 JSON 对象');
  if ('app' in payload || 'data' in payload) {
    if (payload.app !== 'AI-Toy') throw new Error('这不是 AI-Toy 导出的备份文件');
    if (payload.version !== DATA_VERSION) throw new Error(`不支持的备份版本：${String(payload.version)}`);
    return validateAppData(payload.data);
  }
  return validateAppData(payload);
}

function writeLocalData(data: AppData): void {
  const toSave: AppData = { ...data, updatedAt: new Date().toISOString(), visitRecords: [] };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
  // 访问记录单独分键保存；仅当引用变化或记录键缺失时才重新序列化，避免编辑元数据时重复写大数组
  if (data.visitRecords !== lastSavedVisitsRef || localStorage.getItem(VISIT_RECORDS_KEY) === null) {
    localStorage.setItem(VISIT_RECORDS_KEY, JSON.stringify(data.visitRecords));
    lastSavedVisitsRef = data.visitRecords;
  }
}

export function saveAppData(data: AppData, syncDevFile = true): boolean {
  if (!IS_LOCAL_DEV) return true; // 部署版本为纯展示，运行时变更不持久化
  try {
    writeLocalData(data);
    if (syncDevFile) scheduleDevWorkspaceWriteback(data);
    return true;
  } catch (error) {
    console.error('[AI-Toy] LocalStorage 写入失败', error);
    return false;
  }
}

function readLocalVisitRecords(legacyRecords: unknown): unknown[] {
  const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(VISIT_RECORDS_KEY) : null;
  if (raw !== null) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      console.warn('[AI-Toy] 本地访问记录解析失败，回退到主存储中的记录');
    }
  }
  return Array.isArray(legacyRecords) ? legacyRecords : [];
}

export function loadAppData(): { data: AppData; recoveredFromError: boolean } {
  const snapshot = loadWorkspaceSnapshot();
  if (!IS_LOCAL_DEV) {
    // 部署版本：数据固化在构建产物中，不读写 localStorage，确保所有访问者看到同一份完整导航
    if (snapshot) return { data: snapshot, recoveredFromError: false };
    console.warn('[AI-Toy] 部署数据快照校验失败，已回退到初始演示数据');
    return { data: createInitialData(true), recoveredFromError: false };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = snapshot ?? createInitialData(true);
      saveAppData(initial, false);
      return { data: initial, recoveredFromError: false };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) throw new Error('本地数据格式不正确');
    const legacyRecords = parsed.visitRecords;
    const visitRecords = readLocalVisitRecords(legacyRecords);
    const validated = validateAppData({ ...parsed, visitRecords });
    // 本地开发时 workspace.json 可能被 MCP 或手动编辑更新，快照更新则以快照为准并同步回 localStorage
    if (snapshot && snapshot.updatedAt > validated.updatedAt) {
      saveAppData(snapshot, false);
      return { data: snapshot, recoveredFromError: false };
    }
    // 旧版数据把访问记录与元数据存在同一个键中，加载后顺手迁移为分键结构
    if (Array.isArray(legacyRecords) && legacyRecords.length > 0) {
      saveAppData(validated, false);
    }
    return { data: validated, recoveredFromError: false };
  } catch (error) {
    console.warn('[AI-Toy] 本地数据读取失败，已使用初始数据并备份原始内容', error);
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) localStorage.setItem(CORRUPT_BACKUP_KEY, raw);
    } catch {
      // 忽略备份写入异常
    }
    const fallback = createInitialData(true);
    saveAppData(fallback, false);
    return { data: fallback, recoveredFromError: true };
  }
}

export function serializeExport(data: AppData): string {
  return JSON.stringify(
    {
      app: 'AI-Toy',
      version: DATA_VERSION,
      exportedAt: new Date().toISOString(),
      data: { ...data, updatedAt: new Date().toISOString() },
    },
    null,
    2,
  );
}
