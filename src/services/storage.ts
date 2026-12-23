import type { AppData, Category, Page, Website } from '../types';
import { CORRUPT_BACKUP_KEY, DATA_VERSION, DASHBOARD_MODULE_META, IS_LOCAL_DEV, MAX_VISIT_RECORDS, STORAGE_KEY } from '../constants';
import { createInitialData, DEFAULT_DASHBOARD_LAYOUT } from './seed';
import { normalizeUrl } from '../utils';
import workspaceSnapshot from '../data/workspace.json';

const DEV_WRITEBACK_ENDPOINT = '/__dev/workspace';
const DEV_WRITEBACK_DELAY = 300;
let devWritebackTimer: ReturnType<typeof setTimeout> | null = null;
let devWritebackFailed = false;

function canWriteBackToWorkspace(): boolean {
  return IS_LOCAL_DEV && typeof window !== 'undefined' && typeof fetch === 'function';
}

function scheduleDevWorkspaceWriteback(data: AppData): void {
  if (!canWriteBackToWorkspace()) return;
  if (devWritebackTimer !== null) clearTimeout(devWritebackTimer);
  const content = serializeExport(data);
  devWritebackTimer = setTimeout(() => {
    devWritebackTimer = null;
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
  }, DEV_WRITEBACK_DELAY);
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

  const pages: Page[] = (raw.pages as unknown[]).map((item, i) => {
    if (!isRecord(item)) throw new Error(`第 ${i + 1} 个页面数据无效`);
    assertString(item.id, 'page.id');
    assertString(item.name, 'page.name');
    if (!item.id || !item.name.trim()) throw new Error('一级页面 ID 和名称不能为空');
    assertString(item.icon, 'page.icon');
    assertString(item.description, 'page.description');
    assertString(item.color, 'page.color');
    assertNumber(item.order, 'page.order');
    assertNumber(item.createdAt, 'page.createdAt');
    return item as unknown as Page;
  });

  const pageIds = new Set(pages.map((p) => p.id));
  if (pageIds.size !== pages.length) throw new Error('一级页面存在重复 ID');

  const categories: Category[] = (raw.categories as unknown[]).map((item, i) => {
    if (!isRecord(item)) throw new Error(`第 ${i + 1} 个分类数据无效`);
    assertString(item.id, 'category.id');
    assertString(item.pageId, 'category.pageId');
    assertString(item.name, 'category.name');
    assertString(item.description, 'category.description');
    assertString(item.color, 'category.color');
    assertNumber(item.order, 'category.order');
    assertNumber(item.createdAt, 'category.createdAt');
    if (!pageIds.has(item.pageId)) throw new Error(`分类「${item.name}」所属的一级页面不存在`);
    return item as unknown as Category;
  });

  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  if (categoryMap.size !== categories.length) throw new Error('二级分类存在重复 ID');

  const websites: Website[] = (raw.websites as unknown[]).map((item, i) => {
    if (!isRecord(item)) throw new Error(`第 ${i + 1} 个网站数据无效`);
    assertString(item.id, 'website.id');
    assertString(item.name, 'website.name');
    assertString(item.url, 'website.url');
    assertString(item.icon, 'website.icon');
    assertString(item.description, 'website.description');
    assertString(item.pageId, 'website.pageId');
    assertString(item.categoryId, 'website.categoryId');
    if (!item.name.trim() || !normalizeUrl(item.url)) throw new Error(`网站「${item.name}」的名称或 URL 无效`);
    const category = categoryMap.get(item.categoryId);
    if (!category || category.pageId !== item.pageId) {
      throw new Error(`网站「${item.name}」的页面与分类关联不一致`);
    }
    assertNumber(item.order, 'website.order');
    assertNumber(item.createdAt, 'website.createdAt');
    assertNumber(item.visitCount, 'website.visitCount');
    return {
      id: item.id,
      name: item.name,
      url: normalizeUrl(item.url)!,
      icon: item.icon,
      description: item.description,
      pageId: item.pageId,
      categoryId: item.categoryId,
      isPinned: Boolean(item.isPinned),
      order: item.order,
      createdAt: item.createdAt,
      lastVisitedAt: typeof item.lastVisitedAt === 'number' ? item.lastVisitedAt : null,
      visitCount: item.visitCount,
    };
  });

  const websiteIds = new Set(websites.map((w) => w.id));
  if (websiteIds.size !== websites.length) throw new Error('网站存在重复 ID');

  for (const item of raw.visitRecords as unknown[]) {
    if (!isRecord(item)) throw new Error('访问记录格式无效');
    assertString(item.id, 'record.id');
    assertString(item.websiteId, 'record.websiteId');
    assertNumber(item.visitedAt, 'record.visitedAt');
  }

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
    visitRecords: (raw.visitRecords as AppData['visitRecords']).slice(-MAX_VISIT_RECORDS),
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

export function saveAppData(data: AppData, syncDevFile = true): boolean {
  if (!IS_LOCAL_DEV) return true; // 部署版本为纯展示，运行时变更不持久化
  try {
    const toSave: AppData = { ...data, updatedAt: new Date().toISOString() };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
    if (syncDevFile) scheduleDevWorkspaceWriteback(toSave);
    return true;
  } catch (error) {
    console.error('[AI-Toy] LocalStorage 写入失败', error);
    return false;
  }
}

export function loadAppData(): { data: AppData; recoveredFromError: boolean } {
  if (!IS_LOCAL_DEV) {
    // 部署版本：数据固化在构建产物中，不读写 localStorage，确保所有访问者看到同一份完整导航
    try {
      return { data: parseExportPayload(workspaceSnapshot), recoveredFromError: false };
    } catch (error) {
      console.warn('[AI-Toy] 部署数据快照校验失败，已回退到初始演示数据', error);
      return { data: createInitialData(true), recoveredFromError: false };
    }
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = createInitialData(true);
      saveAppData(initial, false);
      return { data: initial, recoveredFromError: false };
    }
    const parsed: unknown = JSON.parse(raw);
    const validated = validateAppData(parsed);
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
