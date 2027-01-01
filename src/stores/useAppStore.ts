import { create } from 'zustand';
import type {
  AppData,
  Category,
  CategoryDeleteStrategy,
  CategoryInput,
  DashboardModuleKey,
  Page,
  PageInput,
  UserSettings,
  VisitRecord,
  Website,
  WebsiteInput,
} from '../types';
import { COLOR_PRESETS, DATA_VERSION, IS_LOCAL_DEV, MAX_VISIT_RECORDS } from '../constants';
import { createInitialData } from '../services/seed';
import { flushDevWorkspaceWriteback, loadAppData, saveAppData, validateAppData } from '../services/storage';
import { fetchGlobalStats, flushPendingVisits, isGlobalStatsEnabled, reportVisit, toReportVisitRecord } from '../services/statsApi';
import { addSnapshot, createSnapshotRecord, loadSnapshots, type SnapshotReason, type SnapshotRecord } from '../services/snapshots';
import { getImportUrlKey } from '../services/bookmarkImport';
import { extractVisitorPreferencePatch, saveVisitorPreferences } from '../services/preferences';
import { createId, formatDateTime, getDomain, normalizeUrl, normalizeVendor, titleFromDomain } from '../utils';

export interface BatchWebsiteInput {
  name: string;
  url: string;
  description: string;
  icon: string;
  pageId: string;
  categoryId?: string;
  categoryName?: string;
}

export interface BatchWebsiteImportResult {
  imported: number;
  skipped: number;
  createdCategories: number;
  snapshotId: string | null;
}

export type WebsiteHealthUpdate = Pick<
  Website,
  'healthStatus' | 'healthStatusCode' | 'healthCheckedAt' | 'healthFinalUrl'
>;

export interface BatchDeleteWebsitesResult {
  deleted: number;
  snapshotId: string | null;
}

export interface BatchMoveWebsitesResult {
  moved: number;
  snapshotId: string | null;
}

export interface AppStore {
  data: AppData;
  storageWarning: string | null;
  recoveredFromError: boolean;
  snapshots: SnapshotRecord[];
  lastSnapshotId: string | null;

  addPage: (input: PageInput) => string;
  updatePage: (id: string, input: Partial<PageInput>) => void;
  deletePage: (id: string) => void;
  reorderPages: (orderedIds: string[]) => void;

  addCategory: (input: CategoryInput) => string;
  updateCategory: (id: string, input: Partial<Omit<CategoryInput, 'pageId'>>) => void;
  deleteCategory: (id: string, strategy: CategoryDeleteStrategy) => boolean;
  reorderCategories: (pageId: string, orderedIds: string[]) => void;

  addWebsite: (input: WebsiteInput) => string;
  updateWebsite: (id: string, input: Partial<WebsiteInput>) => void;
  deleteWebsite: (id: string) => void;
  batchDeleteWebsites: (ids: string[]) => BatchDeleteWebsitesResult;
  updateWebsiteHealth: (id: string, health: WebsiteHealthUpdate) => void;
  batchUpdateWebsiteHealth: (updates: Record<string, WebsiteHealthUpdate>) => void;
  batchUpdateWebsiteIcons: (updates: Record<string, string>) => void;
  moveWebsiteCategory: (id: string, categoryId: string) => void;
  batchMoveWebsites: (ids: string[], categoryId: string) => BatchMoveWebsitesResult;
  reorderWebsites: (orderedIds: string[], categoryId?: string) => void;
  recordVisit: (id: string) => void;
  syncGlobalStats: () => Promise<void>;

  updateSettings: (patch: Partial<UserSettings>) => void;
  applySystemTheme: (theme: UserSettings['theme']) => void;
  setDashboardModuleVisible: (key: DashboardModuleKey, visible: boolean) => void;
  moveDashboardModule: (key: DashboardModuleKey, direction: -1 | 1) => void;

  importData: (data: AppData) => void;
  importWebsitesBatch: (items: BatchWebsiteInput[]) => BatchWebsiteImportResult;
  clearVisitHistory: () => { cleared: number; snapshotId: string | null };
  resetDemoData: () => void;
  createManualSnapshot: () => string | null;
  restoreSnapshot: (id: string) => boolean;
}

const initialLoad = loadAppData();
const GLOBAL_STATS_SYNC_INTERVAL_MS = 30_000;
let lastGlobalStatsSyncAt = 0;
let globalStatsSyncTask: Promise<void> | null = null;

function sortByOrder<T extends { order: number }>(list: T[]): T[] {
  return [...list].sort((a, b) => a.order - b.order);
}

/** 在给定集合内按 orderedIds 重排并归一化为 0..n-1，未列出的条目按原 order 追加 */
function applyOrder<T extends { id: string; order: number }>(items: T[], orderedIds: string[]): T[] {
  const itemMap = new Map(items.map((item) => [item.id, item]));
  const seen = new Set<string>();
  const sequence: T[] = [];
  for (const id of orderedIds) {
    const item = itemMap.get(id);
    if (item && !seen.has(id)) {
      seen.add(id);
      sequence.push(item);
    }
  }
  for (const item of sortByOrder(items)) {
    if (!seen.has(item.id)) sequence.push(item);
  }
  return sequence.map((item, index) => ({ ...item, order: index }));
}

export const useAppStore = create<AppStore>()((set, get) => ({
  data: initialLoad.data,
  storageWarning: null,
  recoveredFromError: initialLoad.recoveredFromError,
  snapshots: loadSnapshots(),
  lastSnapshotId: null,

  addPage: (input) => {
    const id = createId('page', get().data.pages.map((p) => p.id));
    set(({ data }) => {
      const maxOrder = data.pages.reduce((max, p) => Math.max(max, p.order), -1);
      const page: Page = { ...input, id, order: maxOrder + 1, createdAt: formatDateTime() };
      return { data: { ...data, pages: [...data.pages, page] } };
    });
    return id;
  },

  updatePage: (id, input) => {
    set(({ data }) => ({
      data: { ...data, pages: data.pages.map((p) => (p.id === id ? { ...p, ...input } : p)) },
    }));
  },

  deletePage: (id) => {
    const page = get().data.pages.find((p) => p.id === id);
    if (page) captureSnapshotFor(get().data, 'delete-page', `删除页面「${page.name}」`);
    else useAppStore.setState({ lastSnapshotId: null });
    set(({ data }) => {
      const removedCategoryIds = new Set(data.categories.filter((c) => c.pageId === id).map((c) => c.id));
      const removedWebsiteIds = new Set(data.websites.filter((w) => w.pageId === id).map((w) => w.id));
      const pages = sortByOrder(data.pages.filter((p) => p.id !== id)).map((p, i) => ({ ...p, order: i }));
      return {
        data: {
          ...data,
          pages,
          categories: data.categories.filter((c) => !removedCategoryIds.has(c.id)),
          websites: data.websites.filter((w) => !removedWebsiteIds.has(w.id)),
          visitRecords: data.visitRecords.filter((r) => !removedWebsiteIds.has(r.websiteId)),
        },
      };
    });
  },

  reorderPages: (orderedIds) => {
    set(({ data }) => ({ data: { ...data, pages: applyOrder(data.pages, orderedIds) } }));
  },

  addCategory: (input) => {
    const id = createId('cat', get().data.categories.map((c) => c.id));
    set(({ data }) => {
      const siblings = data.categories.filter((c) => c.pageId === input.pageId);
      const maxOrder = siblings.reduce((max, c) => Math.max(max, c.order), -1);
      const category: Category = { ...input, id, order: maxOrder + 1, createdAt: formatDateTime() };
      return { data: { ...data, categories: [...data.categories, category] } };
    });
    return id;
  },

  updateCategory: (id, input) => {
    set(({ data }) => ({
      data: { ...data, categories: data.categories.map((c) => (c.id === id ? { ...c, ...input } : c)) },
    }));
  },

  deleteCategory: (id, strategy) => {
    const { data } = get();
    const target = data.categories.find((c) => c.id === id);
    if (!target) return false;
    if (strategy.mode === 'move') {
      const targetCat = data.categories.find((c) => c.id === strategy.targetCategoryId && c.id !== id);
      if (!targetCat) return false;
    }

    captureSnapshotFor(data, 'delete-category', `删除分类「${target.name}」`);
    set((state) => {
      let websites = state.data.websites;
      let visitRecords = state.data.visitRecords;
      if (strategy.mode === 'move') {
        const targetCat = state.data.categories.find((c) => c.id === (strategy as { mode: 'move'; targetCategoryId: string }).targetCategoryId)!;
        const maxOrder = websites.filter((w) => w.categoryId === targetCat.id).reduce((max, w) => Math.max(max, w.order), -1);
        let nextOrder = maxOrder + 1;
        websites = websites.map((w) =>
          w.categoryId === id
            ? { ...w, categoryId: targetCat.id, pageId: targetCat.pageId, order: nextOrder++ }
            : w,
        );
      } else {
        const removedIds = new Set(websites.filter((w) => w.categoryId === id).map((w) => w.id));
        websites = websites.filter((w) => !removedIds.has(w.id));
        visitRecords = visitRecords.filter((r) => !removedIds.has(r.websiteId));
      }
      const pageId = target.pageId;
      const reorderedPageCategories = applyOrder(
        state.data.categories.filter((c) => c.id !== id && c.pageId === pageId),
        [],
      );
      const pageOrderMap = new Map(reorderedPageCategories.map((c) => [c.id, c.order]));
      const categories = state.data.categories
        .filter((c) => c.id !== id)
        .map((c) => (pageOrderMap.has(c.id) ? { ...c, order: pageOrderMap.get(c.id)! } : c));
      return { data: { ...state.data, categories, websites, visitRecords } };
    });
    return true;
  },

  reorderCategories: (pageId, orderedIds) => {
    set(({ data }) => {
      const reordered = applyOrder(
        data.categories.filter((c) => c.pageId === pageId),
        orderedIds,
      );
      const orderMap = new Map(reordered.map((c) => [c.id, c.order]));
      return {
        data: {
          ...data,
          categories: data.categories.map((c) => (orderMap.has(c.id) ? { ...c, order: orderMap.get(c.id)! } : c)),
        },
      };
    });
  },

  addWebsite: (input) => {
    const url = normalizeUrl(input.url) || input.url;
    const urlKey = getImportUrlKey(url);
    if (urlKey) {
      const duplicate = get().data.websites.find((w) => getImportUrlKey(w.url) === urlKey);
      if (duplicate) return duplicate.id;
    }
    const id = createId('web', get().data.websites.map((w) => w.id));
    set(({ data }) => {
      const category = data.categories.find((c) => c.id === input.categoryId);
      const pageId = category?.pageId || input.pageId;
      const maxOrder = data.websites
        .filter((w) => w.categoryId === input.categoryId)
        .reduce((max, w) => Math.max(max, w.order), -1);
      const website: Website = {
        ...input,
        favorite: Boolean(input.favorite),
        pinned: Boolean(input.pinned),
        tags: Array.isArray(input.tags) ? input.tags : [],
        vendor: normalizeVendor(input.vendor),
        id,
        url,
        pageId,
        order: maxOrder + 1,
        createdAt: formatDateTime(),
        lastVisitedAt: null,
        visitCount: 0,
        healthStatus: 'unknown',
        healthStatusCode: null,
        healthCheckedAt: null,
        healthFinalUrl: '',
      };
      return { data: { ...data, websites: [...data.websites, website] } };
    });
    return id;
  },

  updateWebsite: (id, input) => {
    set(({ data }) => ({
      data: {
        ...data,
        websites: data.websites.map((w) => {
          if (w.id !== id) return w;
          const nextCategoryId = input.categoryId ?? w.categoryId;
          const categoryChanged = nextCategoryId !== w.categoryId;
          const category = categoryChanged ? data.categories.find((c) => c.id === nextCategoryId) : undefined;
          const maxOrder = category
            ? data.websites.filter((site) => site.categoryId === category.id).reduce((max, site) => Math.max(max, site.order), -1) + 1
            : w.order;
          const nextUrl = input.url ? normalizeUrl(input.url) || input.url : w.url;
          const urlChanged = nextUrl !== w.url;
          return {
            ...w,
            ...input,
            url: nextUrl,
            pageId: category ? category.pageId : w.pageId,
            order: categoryChanged ? maxOrder : w.order,
            ...(urlChanged
              ? { healthStatus: 'unknown' as const, healthStatusCode: null, healthCheckedAt: null, healthFinalUrl: '' }
              : {}),
          };
        }),
      },
    }));
  },

  deleteWebsite: (id) => {
    const website = get().data.websites.find((w) => w.id === id);
    if (website) captureSnapshotFor(get().data, 'delete-website', `删除网站「${website.name}」`);
    else useAppStore.setState({ lastSnapshotId: null });
    set(({ data }) => {
      const target = data.websites.find((w) => w.id === id);
      const remaining = data.websites.filter((w) => w.id !== id);
      if (!target) {
        return { data: { ...data, websites: remaining, visitRecords: data.visitRecords.filter((r) => r.websiteId !== id) } };
      }
      const siblings = applyOrder(remaining.filter((w) => w.categoryId === target.categoryId), []);
      const siblingOrderMap = new Map(siblings.map((w) => [w.id, w.order]));
      const websites = remaining.map((w) =>
        siblingOrderMap.has(w.id) ? { ...w, order: siblingOrderMap.get(w.id)! } : w,
      );
      return {
        data: {
          ...data,
          websites,
          visitRecords: data.visitRecords.filter((r) => r.websiteId !== id),
        },
      };
    });
  },

  batchDeleteWebsites: (ids) => {
    const { data } = get();
    const idSet = new Set(ids);
    const removed = data.websites.filter((website) => idSet.has(website.id));
    if (!removed.length) return { deleted: 0, snapshotId: null };

    const snapshotId = captureSnapshotFor(data, 'delete-website', `批量删除网站（${removed.length} 个）`);
    const remaining = data.websites.filter((website) => !idSet.has(website.id));
    const affectedCategories = new Set(removed.map((website) => website.categoryId));
    const normalizedOrders = new Map<string, number>();
    for (const categoryId of affectedCategories) {
      const reordered = applyOrder(
        remaining.filter((website) => website.categoryId === categoryId),
        [],
      );
      for (const website of reordered) normalizedOrders.set(website.id, website.order);
    }
    const websites = remaining.map((website) =>
      normalizedOrders.has(website.id)
        ? { ...website, order: normalizedOrders.get(website.id)! }
        : website,
    );
    set({
      data: {
        ...data,
        websites,
        visitRecords: data.visitRecords.filter((record) => !idSet.has(record.websiteId)),
      },
    });
    return { deleted: removed.length, snapshotId };
  },

  updateWebsiteHealth: (id, health) => {
    set(({ data }) => ({
      data: {
        ...data,
        websites: data.websites.map((w) => (w.id === id ? { ...w, ...health } : w)),
      },
    }));
  },

  batchUpdateWebsiteHealth: (updates) => {
    if (!Object.keys(updates).length) return;
    set(({ data }) => ({
      data: {
        ...data,
        websites: data.websites.map((w) => (updates[w.id] ? { ...w, ...updates[w.id] } : w)),
      },
    }));
  },

  batchUpdateWebsiteIcons: (updates) => {
    if (!Object.keys(updates).length) return;
    set(({ data }) => ({
      data: {
        ...data,
        websites: data.websites.map((w) => (updates[w.id] !== undefined ? { ...w, icon: updates[w.id] } : w)),
      },
    }));
  },

  moveWebsiteCategory: (id, categoryId) => {
    set(({ data }) => {
      const target = data.categories.find((c) => c.id === categoryId);
      if (!target) return { data };
      const maxOrder = data.websites
        .filter((item) => item.categoryId === categoryId && item.id !== id)
        .reduce((max, item) => Math.max(max, item.order), -1);
      return {
        data: {
          ...data,
          websites: data.websites.map((w) =>
            w.id === id
              ? w.categoryId === categoryId
                ? w
                : {
                    ...w,
                    categoryId,
                    pageId: target.pageId,
                    order: maxOrder + 1,
                  }
              : w,
          ),
        },
      };
    });
  },

  batchMoveWebsites: (ids, categoryId) => {
    const { data } = get();
    const target = data.categories.find((category) => category.id === categoryId);
    if (!target) return { moved: 0, snapshotId: null };
    const idSet = new Set(ids);
    const candidates = data.websites.filter(
      (website) => idSet.has(website.id) && website.categoryId !== categoryId,
    );
    if (!candidates.length) return { moved: 0, snapshotId: null };

    const snapshotId = captureSnapshotFor(data, 'batch', `批量移动 ${candidates.length} 个网站到「${target.name}」`);
    const movedIds = new Set(candidates.map((website) => website.id));
    const sourceCategoryIds = new Set(candidates.map((website) => website.categoryId));
    let nextOrder =
      data.websites
        .filter((website) => website.categoryId === categoryId)
        .reduce((max, website) => Math.max(max, website.order), -1) + 1;

    let websites = data.websites.map((website) =>
      movedIds.has(website.id)
        ? {
            ...website,
            categoryId,
            pageId: target.pageId,
            order: nextOrder++,
          }
        : website,
    );

    for (const sourceCategoryId of sourceCategoryIds) {
      const reordered = applyOrder(
        websites.filter((website) => website.categoryId === sourceCategoryId),
        [],
      );
      const orderMap = new Map(reordered.map((website) => [website.id, website.order]));
      websites = websites.map((website) =>
        website.categoryId === sourceCategoryId && orderMap.has(website.id)
          ? { ...website, order: orderMap.get(website.id)! }
          : website,
      );
    }

    set({ data: { ...data, websites } });
    return { moved: movedIds.size, snapshotId };
  },

  reorderWebsites: (orderedIds, categoryId) => {
    set(({ data }) => {
      let scopeId = categoryId;
      if (!scopeId) {
        const first = data.websites.find((w) => orderedIds.includes(w.id));
        const candidate = first?.categoryId;
        if (candidate) {
          const allSameCategory = orderedIds.every((id) => {
            const item = data.websites.find((w) => w.id === id);
            return !item || item.categoryId === candidate;
          });
          if (allSameCategory) scopeId = candidate;
        }
      }
      if (!scopeId) {
        return { data: { ...data, websites: applyOrder(data.websites, orderedIds) } };
      }
      const reordered = applyOrder(
        data.websites.filter((w) => w.categoryId === scopeId),
        orderedIds,
      );
      const orderMap = new Map(reordered.map((w) => [w.id, w.order]));
      return {
        data: {
          ...data,
          websites: data.websites.map((w) => (orderMap.has(w.id) ? { ...w, order: orderMap.get(w.id)! } : w)),
        },
      };
    });
  },

  recordVisit: (id) => {
    const now = Date.now();
    const target = get().data.websites.find((w) => w.id === id);
    if (!target) return;
    const record: VisitRecord = {
      id: createId('visit', get().data.visitRecords.map((r) => r.id)),
      websiteId: id,
      visitedAt: now,
    };
    set(({ data }) => ({
      data: {
        ...data,
        websites: data.websites.map((w) =>
          w.id === id ? { ...w, visitCount: w.visitCount + 1, lastVisitedAt: now } : w,
        ),
        visitRecords: [...data.visitRecords, record].slice(-MAX_VISIT_RECORDS),
      },
    }));
    if (!isGlobalStatsEnabled) return;
    void reportVisit(toReportVisitRecord(record)).then((stat) => {
      if (!stat) return;
      set(({ data }) => ({
        data: {
          ...data,
          websites: data.websites.map((w) =>
            w.id === id
              ? {
                  ...w,
                  visitCount: Math.max(w.visitCount, stat.visitCount),
                  lastVisitedAt: Math.max(w.lastVisitedAt ?? 0, stat.lastVisitedAt ?? now),
                }
              : w,
          ),
        },
      }));
    });
  },

  syncGlobalStats: async () => {
    if (!isGlobalStatsEnabled) return;
    if (globalStatsSyncTask) return globalStatsSyncTask;
    const now = Date.now();
    if (now - lastGlobalStatsSyncAt < GLOBAL_STATS_SYNC_INTERVAL_MS) return;
    lastGlobalStatsSyncAt = now;

    const task = (async () => {
      let succeeded = false;
      try {
        await flushPendingVisits();
        const snapshot = await fetchGlobalStats();
        if (!snapshot) return;
        succeeded = true;
        set(({ data }) => {
          const websites = data.websites.map((w) => {
            const remote = snapshot.websites[w.id];
            if (!remote) return w;
            const lastVisitedAt = Math.max(w.lastVisitedAt ?? 0, remote.lastVisitedAt ?? 0);
            return {
              ...w,
              visitCount: Math.max(w.visitCount, remote.visitCount),
              lastVisitedAt: lastVisitedAt > 0 ? lastVisitedAt : null,
            };
          });
          const websiteMap = new Map(websites.map((w) => [w.id, w]));
          const seenRecordIds = new Set(data.visitRecords.map((r) => r.id));
          const seenVisitKeys = new Set(data.visitRecords.map((r) => `${r.websiteId}:${r.visitedAt}`));
          const extraRecords: VisitRecord[] = [];
          for (const item of snapshot.records) {
            const website = websiteMap.get(item.websiteId);
            if (!website) continue;
            const id = item.id || `visit_${item.websiteId}_${item.visitedAt}`;
            const visitKey = `${website.id}:${item.visitedAt}`;
            if (seenRecordIds.has(id) || seenVisitKeys.has(visitKey)) continue;
            seenRecordIds.add(id);
            seenVisitKeys.add(visitKey);
            extraRecords.push({
              id,
              websiteId: website.id,
              visitedAt: item.visitedAt,
            });
          }
          return {
            data: {
              ...data,
              websites,
              visitRecords: [...data.visitRecords, ...extraRecords].slice(-MAX_VISIT_RECORDS),
            },
          };
        });
      } catch (error) {
        console.warn('[AI-Toy] 同步全局访问统计失败，稍后重试', error);
      } finally {
        if (!succeeded) lastGlobalStatsSyncAt = 0;
        globalStatsSyncTask = null;
      }
    })();
    globalStatsSyncTask = task;
    return task;
  },

  updateSettings: (patch) => {
    set(({ data }) => ({ data: { ...data, settings: { ...data.settings, ...patch } } }));
    if (!IS_LOCAL_DEV) {
      saveVisitorPreferences(extractVisitorPreferencePatch(patch));
    }
  },

  applySystemTheme: (theme) => {
    set(({ data }) => ({ data: { ...data, settings: { ...data.settings, theme } } }));
  },

  setDashboardModuleVisible: (key, visible) => {
    set(({ data }) => ({
      data: {
        ...data,
        dashboardLayout: {
          modules: data.dashboardLayout.modules.map((m) => (m.id === key ? { ...m, visible } : m)),
        },
      },
    }));
  },

  moveDashboardModule: (key, direction) => {
    set(({ data }) => {
      const modules = [...data.dashboardLayout.modules];
      const index = modules.findIndex((m) => m.id === key);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= modules.length) return { data };
      [modules[index], modules[nextIndex]] = [modules[nextIndex], modules[index]];
      return { data: { ...data, dashboardLayout: { modules } } };
    });
  },

  importData: (input) => {
    const validated = validateAppData({ ...input, version: DATA_VERSION });
    captureSnapshotFor(get().data, 'import', '导入数据前自动快照');
    const ok = saveAppData(validated);
    if (!ok) throw new Error('浏览器本地存储写入失败，原有数据未被修改');
    set({ data: validated, storageWarning: null });
  },

  importWebsitesBatch: (items) => {
    const { data } = get();
    const pageIds = new Set(data.pages.map((page) => page.id));
    const prepared = items.filter(
      (item) => pageIds.has(item.pageId) && Boolean(normalizeUrl(item.url)),
    );
    if (!prepared.length) {
      return { imported: 0, skipped: items.length, createdCategories: 0, snapshotId: null };
    }

    const snapshotId = captureSnapshotFor(data, 'import', '批量导入网站前自动快照');
    const categories = [...data.categories];
    const websites = [...data.websites];
    const existingUrlKeys = new Set<string>();
    for (const website of websites) {
      const key = getImportUrlKey(website.url);
      if (key) existingUrlKeys.add(key);
    }
    const categoryIdByName = new Map<string, string>();
    for (const category of categories) {
      categoryIdByName.set(`${category.pageId}:${category.name.trim().toLowerCase()}`, category.id);
    }

    const createdAt = formatDateTime();
    let imported = 0;
    let skipped = items.length - prepared.length;
    let createdCategories = 0;

    for (const item of prepared) {
      const url = normalizeUrl(item.url);
      const urlKey = url ? getImportUrlKey(url) : null;
      if (!url || !urlKey || existingUrlKeys.has(urlKey)) {
        skipped += 1;
        continue;
      }

      let categoryId = item.categoryId;
      if (categoryId) {
        const existingCategory = categories.find(
          (category) => category.id === categoryId && category.pageId === item.pageId,
        );
        if (!existingCategory) {
          skipped += 1;
          continue;
        }
      } else {
        const categoryName = (item.categoryName || '默认分类').trim().slice(0, 24) || '默认分类';
        const mapKey = `${item.pageId}:${categoryName.toLowerCase()}`;
        let mappedId = categoryIdByName.get(mapKey);
        if (!mappedId) {
          mappedId = createId('cat', categories.map((category) => category.id));
          const siblings = categories.filter((category) => category.pageId === item.pageId);
          const maxOrder = siblings.reduce((max, category) => Math.max(max, category.order), -1);
          categories.push({
            id: mappedId,
            pageId: item.pageId,
            name: categoryName,
            description: '批量导入自动创建',
            color: COLOR_PRESETS[(categories.length + createdCategories) % COLOR_PRESETS.length]?.value || '#FFE15A',
            order: maxOrder + 1,
            createdAt,
          });
          categoryIdByName.set(mapKey, mappedId);
          createdCategories += 1;
        }
        categoryId = mappedId;
      }

      const targetCategory = categories.find((category) => category.id === categoryId)!;
      const siteName = item.name.trim() || titleFromDomain(url);
      const categorySites = websites.filter((website) => website.categoryId === categoryId);
      if (categorySites.some((website) => website.name.trim().toLowerCase() === siteName.toLowerCase())) {
        skipped += 1;
        continue;
      }

      const maxOrder = categorySites.reduce((max, website) => Math.max(max, website.order), -1);
      websites.push({
        id: createId('web', websites.map((website) => website.id)),
        name: siteName,
        url,
        icon: item.icon.trim(),
        description: item.description.trim() || `${getDomain(url)} 导航入口`,
        pageId: targetCategory.pageId,
        categoryId: targetCategory.id,
        githubUrl: '',
        vendor: '',
        favorite: false,
        pinned: false,
        tags: [],
        order: maxOrder + 1,
        createdAt,
        lastVisitedAt: null,
        visitCount: 0,
        healthStatus: 'unknown',
        healthStatusCode: null,
        healthCheckedAt: null,
        healthFinalUrl: '',
      });
      existingUrlKeys.add(urlKey);
      imported += 1;
    }

    if (!imported) {
      return { imported: 0, skipped: items.length, createdCategories: 0, snapshotId };
    }

    set({ data: { ...data, categories, websites } });
    return { imported, skipped, createdCategories, snapshotId };
  },

  clearVisitHistory: () => {
    const { data } = get();
    const hasVisits =
      data.visitRecords.length > 0 ||
      data.websites.some((website) => website.visitCount > 0 || website.lastVisitedAt !== null);
    if (!hasVisits) return { cleared: 0, snapshotId: null };

    const snapshotId = captureSnapshotFor(data, 'batch', '清空访问记录前自动快照', {
      includeVisitRecords: true,
    });
    set({
      data: {
        ...data,
        visitRecords: [],
        websites: data.websites.map((website) => ({
          ...website,
          visitCount: 0,
          lastVisitedAt: null,
        })),
      },
    });
    return { cleared: data.visitRecords.length, snapshotId };
  },

  resetDemoData: () => {
    captureSnapshotFor(get().data, 'reset', '重置前自动快照');
    const fresh = createInitialData(true);
    const ok = saveAppData(fresh);
    if (!ok) throw new Error('浏览器本地存储写入失败');
    set({ data: fresh, storageWarning: null });
  },

  createManualSnapshot: () => captureSnapshotFor(get().data, 'manual', '手动创建快照'),

  restoreSnapshot: (id) => {
    const snapshot = get().snapshots.find((item) => item.id === id);
    if (!snapshot) return false;
    const current = get().data;
    const websiteIds = new Set(snapshot.data.websites.map((w) => w.id));
    try {
      const snapshotRecords = snapshot.data.visitRecords ?? [];
      const sourceRecords = snapshotRecords.length ? snapshotRecords : current.visitRecords;
      const restored = validateAppData({
        ...snapshot.data,
        version: DATA_VERSION,
        visitRecords: sourceRecords.filter((record) => websiteIds.has(record.websiteId)),
      });
      const ok = saveAppData(restored);
      if (!ok) return false;
      set({ data: restored, storageWarning: null, lastSnapshotId: null });
      return true;
    } catch (error) {
      console.warn('[AI-Toy] 恢复历史快照失败', error);
      return false;
    }
  },
}));

function captureSnapshotFor(
  data: AppData,
  reason: SnapshotReason,
  title: string,
  options: { includeVisitRecords?: boolean } = {},
): string | null {
  if (!IS_LOCAL_DEV) {
    useAppStore.setState({ lastSnapshotId: null });
    return null;
  }
  const record = createSnapshotRecord(data, reason, title, options);
  const result = addSnapshot(useAppStore.getState().snapshots, record);
  if (!result.ok || !result.record) {
    useAppStore.setState({ lastSnapshotId: null });
    return null;
  }
  useAppStore.setState({ snapshots: result.snapshots, lastSnapshotId: result.record.id });
  return result.record.id;
}

const LOCAL_SAVE_DELAY_MS = 150;
let pendingSaveData: AppData | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function applyStorageStatus(ok: boolean): void {
  const state = useAppStore.getState();
  if (!ok && !state.storageWarning) {
    useAppStore.setState({ storageWarning: '本地存储空间不足或不可用，最新修改可能无法在刷新后保留。请及时导出 JSON 备份。' });
  } else if (ok && state.storageWarning) {
    useAppStore.setState({ storageWarning: null });
  }
}

function flushPendingSave(): boolean {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  const data = pendingSaveData;
  pendingSaveData = null;
  if (!data) return true;
  const ok = saveAppData(data);
  applyStorageStatus(ok);
  return ok;
}

/** 立即把尚未落盘的本地变更与开发回写冲刷出去（用于页面卸载与测试） */
export function flushPendingStoreSave(): void {
  flushPendingSave();
  flushDevWorkspaceWriteback();
}

useAppStore.subscribe((state, prevState) => {
  if (state.data === prevState.data) return;
  pendingSaveData = state.data;
  // 不重置定时器：后台标签页 setTimeout 会被强节流，连续变更时至少保留第一次调度
  if (saveTimer === null) {
    saveTimer = setTimeout(flushPendingSave, LOCAL_SAVE_DELAY_MS);
  }
});

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    flushPendingStoreSave();
  });
}
