import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createInitialData } from '../services/seed';
type StoreHook = typeof import('./useAppStore').useAppStore;
type FlushHook = typeof import('./useAppStore').flushPendingStoreSave;

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => { map.delete(key); },
    setItem: (key: string, value: string) => { map.set(key, String(value)); },
  };
}

let useAppStore: StoreHook;
let flushPendingStoreSave: FlushHook;

beforeEach(async () => {
  Object.defineProperty(globalThis, 'localStorage', { value: createMemoryStorage(), configurable: true });
  const mod = await import('./useAppStore');
  useAppStore = mod.useAppStore;
  flushPendingStoreSave = mod.flushPendingStoreSave;
  useAppStore.getState().importData(createInitialData(true));
  flushPendingStoreSave();
});

afterEach(() => {
  flushPendingStoreSave();
});

describe('Zustand 业务数据管理', () => {
  it('一级页面增改删会同步清理关联分类、网站和访问记录', () => {
    const s = useAppStore.getState();
    const pageId = s.addPage({ name: '工具', icon: 'Wrench', description: '效率工具', color: '#FFE15A' });
    const catId = useAppStore.getState().addCategory({ pageId, name: '开发工具', description: '', color: '#FFE15A' });
    const webId = useAppStore.getState().addWebsite({ name: 'GitHub', url: 'https://github.com', icon: '', description: '代码托管', pageId, categoryId: catId, githubUrl: 'https://github.com/github/github', vendor: '' });

    useAppStore.getState().updatePage(pageId, { name: '开发者' });
    expect(useAppStore.getState().data.pages.find((p) => p.id === pageId)?.name).toBe('开发者');

    useAppStore.getState().recordVisit(webId);
    useAppStore.getState().recordVisit(webId);
    expect(useAppStore.getState().data.websites.find((w) => w.id === webId)?.visitCount).toBe(2);
    expect(useAppStore.getState().data.visitRecords).toHaveLength(2);

    useAppStore.getState().deletePage(pageId);
    const next = useAppStore.getState().data;
    expect(next.pages.some((p) => p.id === pageId)).toBe(false);
    expect(next.categories.some((c) => c.id === catId)).toBe(false);
    expect(next.websites.some((w) => w.id === webId)).toBe(false);
    expect(next.visitRecords).toHaveLength(0);
  });

  it('重复 URL 添加网站时返回已有网站而不新增', () => {
    const state = useAppStore.getState();
    const pageId = state.data.pages[0].id;
    const categoryId = state.data.categories.find((c) => c.pageId === pageId)!.id;
    const firstId = state.addWebsite({
      name: '重复测试',
      url: 'https://example.com/dup',
      icon: '',
      description: '',
      pageId,
      categoryId,
      githubUrl: '',
      vendor: '',
    });
    const countAfterFirst = useAppStore.getState().data.websites.length;
    const secondId = useAppStore.getState().addWebsite({
      name: '重复测试 2',
      url: 'http://www.example.com/dup/#section',
      icon: '',
      description: '',
      pageId,
      categoryId,
      githubUrl: '',
      vendor: '',
    });
    expect(secondId).toBe(firstId);
    expect(useAppStore.getState().data.websites).toHaveLength(countAfterFirst);
  });

  it('网站收藏、置顶与标签可更新并持久化', () => {
    const site = useAppStore.getState().data.websites[0];
    useAppStore.getState().updateWebsite(site.id, { favorite: true, pinned: true, tags: ['AI', '工具'] });
    const updated = useAppStore.getState().data.websites.find((w) => w.id === site.id);
    expect(updated).toMatchObject({ favorite: true, pinned: true, tags: ['AI', '工具'] });
    flushPendingStoreSave();
    const saved = JSON.parse(localStorage.getItem('ai-toy:workspace:v1')!);
    expect(saved.websites.find((w: { id: string }) => w.id === site.id)).toMatchObject({
      favorite: true,
      pinned: true,
      tags: ['AI', '工具'],
    });
  });

  it('批量更新网站健康状态与图标', () => {
    const state = useAppStore.getState();
    const [first, second] = state.data.websites;
    state.batchUpdateWebsiteHealth({
      [first.id]: {
        healthStatus: 'ok',
        healthStatusCode: 200,
        healthCheckedAt: 123,
        healthFinalUrl: 'https://example.com/',
      },
      [second.id]: {
        healthStatus: 'broken',
        healthStatusCode: 404,
        healthCheckedAt: 456,
        healthFinalUrl: '',
      },
      missing_id: {
        healthStatus: 'broken',
        healthStatusCode: 500,
        healthCheckedAt: 789,
        healthFinalUrl: '',
      },
    });
    state.batchUpdateWebsiteIcons({ [first.id]: 'https://example.com/icon.png', missing_id: 'x' });

    const next = useAppStore.getState().data.websites;
    expect(next.find((w) => w.id === first.id)).toMatchObject({
      healthStatus: 'ok',
      healthStatusCode: 200,
      icon: 'https://example.com/icon.png',
    });
    expect(next.find((w) => w.id === second.id)).toMatchObject({ healthStatus: 'broken', healthStatusCode: 404 });
    expect(next.some((w) => w.id === 'missing_id')).toBe(false);
  });

  it('删除非空分类时支持迁移到同页面或其他页面分类', () => {
    const initial = useAppStore.getState().data;
    const source = initial.categories[0];
    const sourceSites = initial.websites.filter((w) => w.categoryId === source.id);
    const target = initial.categories[4]; // 跨一级页面分类

    const ok = useAppStore.getState().deleteCategory(source.id, { mode: 'move', targetCategoryId: target.id });
    expect(ok).toBe(true);
    const after = useAppStore.getState().data;
    expect(after.categories.some((c) => c.id === source.id)).toBe(false);
    for (const site of sourceSites) {
      const moved = after.websites.find((w) => w.id === site.id);
      expect(moved?.categoryId).toBe(target.id);
      expect(moved?.pageId).toBe(target.pageId);
    }
  });

  it('删除非空分类选择删除网站时会清理记录', () => {
    const cat = useAppStore.getState().data.categories[0];
    const ids = useAppStore.getState().data.websites.filter((w) => w.categoryId === cat.id).map((w) => w.id);
    ids.forEach((id) => useAppStore.getState().recordVisit(id));

    useAppStore.getState().deleteCategory(cat.id, { mode: 'delete' });
    const after = useAppStore.getState().data;
    expect(after.websites.some((w) => ids.includes(w.id))).toBe(false);
    expect(after.visitRecords.some((r) => ids.includes(r.websiteId))).toBe(false);
  });

  it('删除页面会自动创建快照并可恢复到操作前状态', () => {
    const initial = useAppStore.getState().data;
    const page = initial.pages[0];
    const pageCategories = initial.categories.filter((c) => c.pageId === page.id);
    const pageWebsites = initial.websites.filter((w) => w.pageId === page.id);

    useAppStore.getState().deletePage(page.id);
    const snapshotId = useAppStore.getState().lastSnapshotId;
    expect(snapshotId).toBeTruthy();
    expect(useAppStore.getState().snapshots.length).toBeGreaterThan(0);
    expect(useAppStore.getState().data.pages.some((p) => p.id === page.id)).toBe(false);

    const restored = useAppStore.getState().restoreSnapshot(snapshotId!);
    expect(restored).toBe(true);
    const after = useAppStore.getState().data;
    expect(after.pages.some((p) => p.id === page.id)).toBe(true);
    expect(pageCategories.every((cat) => after.categories.some((c) => c.id === cat.id))).toBe(true);
    expect(pageWebsites.every((site) => after.websites.some((w) => w.id === site.id))).toBe(true);
  });

  it('跨分类移动使用 max(order)+1 避免冲突，删除网站后分类内顺序保持连续', () => {
    const data = createInitialData(true);
    const targetCatId = data.categories[0].id;
    const targetSites = data.websites.filter((w) => w.categoryId === targetCatId);
    targetSites[0].order = 0;
    targetSites[1].order = 2;
    targetSites[2].order = 5;
    const sourceSite = data.websites.find((w) => w.categoryId !== targetCatId)!;

    useAppStore.getState().importData(data);
    useAppStore.getState().moveWebsiteCategory(sourceSite.id, targetCatId);
    const moved = useAppStore.getState().data.websites.find((w) => w.id === sourceSite.id)!;
    expect(moved.categoryId).toBe(targetCatId);
    expect(moved.order).toBe(6);
    const orders = useAppStore.getState().data.websites
      .filter((w) => w.categoryId === targetCatId)
      .map((w) => w.order);
    expect(new Set(orders).size).toBe(orders.length);

    useAppStore.getState().deleteWebsite(moved.id);
    const remainingOrders = useAppStore.getState().data.websites
      .filter((w) => w.categoryId === targetCatId)
      .sort((a, b) => a.order - b.order)
      .map((w) => w.order);
    expect(remainingOrders).toEqual(remainingOrders.map((_, index) => index));
  });

  it('分类与网站重排仅在各自作用域内归一化 order，不影响其他范围', () => {
    useAppStore.getState().importData(createInitialData(true));
    const initial = useAppStore.getState().data;
    const pageCats = initial.categories.filter((c) => c.pageId === 'page_001').sort((a, b) => a.order - b.order);
    const otherCategory = initial.categories.find((c) => c.pageId !== 'page_001')!;
    const otherCategoryOrder = otherCategory.order;

    const reversedCats = [...pageCats].reverse().map((c) => c.id);
    useAppStore.getState().reorderCategories('page_001', reversedCats);
    const afterCats = useAppStore.getState().data.categories;
    expect(
      afterCats.filter((c) => c.pageId === 'page_001').sort((a, b) => a.order - b.order).map((c) => c.id),
    ).toEqual(reversedCats);
    expect(
      afterCats.filter((c) => c.pageId === 'page_001').map((c) => c.order).sort((a, b) => a - b),
    ).toEqual([0, 1, 2]);
    expect(afterCats.find((c) => c.id === otherCategory.id)!.order).toBe(otherCategoryOrder);

    const categoryId = pageCats[0].id;
    const catSites = useAppStore.getState().data.websites
      .filter((w) => w.categoryId === categoryId)
      .sort((a, b) => a.order - b.order);
    const otherSite = useAppStore.getState().data.websites.find((w) => w.categoryId !== categoryId)!;
    const otherSiteOrder = otherSite.order;
    const reversedSites = [...catSites].reverse().map((w) => w.id);
    useAppStore.getState().reorderWebsites(reversedSites, categoryId);
    const afterSites = useAppStore.getState().data.websites;
    expect(
      afterSites.filter((w) => w.categoryId === categoryId).sort((a, b) => a.order - b.order).map((w) => w.id),
    ).toEqual(reversedSites);
    expect(
      afterSites.filter((w) => w.categoryId === categoryId).map((w) => w.order).sort((a, b) => a - b),
    ).toEqual([0, 1, 2]);
    expect(afterSites.find((w) => w.id === otherSite.id)!.order).toBe(otherSiteOrder);
  });

  it('删除分类后仅对所属页面内分类归一化 order', () => {
    const data = createInitialData(true);
    useAppStore.getState().importData(data);
    const pageCats = data.categories.filter((c) => c.pageId === 'page_001').sort((a, b) => a.order - b.order);
    const otherPageCats = data.categories.filter((c) => c.pageId === 'page_002');
    const otherBefore = otherPageCats.map((c) => [c.id, c.order] as const);

    const target = pageCats[1];
    useAppStore.getState().deleteCategory(target.id, { mode: 'move', targetCategoryId: pageCats[0].id });
    const after = useAppStore.getState().data.categories;
    expect(
      after.filter((c) => c.pageId === 'page_001').sort((a, b) => a.order - b.order).map((c) => c.order),
    ).toEqual([0, 1]);
    for (const [id, order] of otherBefore) {
      expect(after.find((c) => c.id === id)!.order).toBe(order);
    }
  });

  it('批量导入支持新建/复用分类、URL 与名称去重，并可撤销恢复', () => {
    useAppStore.getState().importData(createInitialData(true));
    const before = useAppStore.getState().data;
    const existing = before.websites[0];
    const existingCategory = before.categories.find((c) => c.id === existing.categoryId)!;

    const result = useAppStore.getState().importWebsitesBatch([
      { name: '重复站点', url: existing.url, description: '', icon: '', pageId: existing.pageId, categoryId: existing.categoryId },
      { name: '新站点 A', url: 'https://batch-a.example.com', description: '', icon: '', pageId: 'page_001', categoryName: '批量新分类' },
      { name: '新站点 A', url: 'https://batch-a2.example.com', description: '', icon: '', pageId: 'page_001', categoryName: '批量新分类' },
      { name: '新站点 B', url: 'https://batch-a.example.com/', description: '描述', icon: 'https://icon.example.com/a.png', pageId: 'page_001', categoryName: '批量新分类' },
      { name: '新站点 C', url: 'https://batch-c.example.com', description: '', icon: '', pageId: 'page_001', categoryId: existingCategory.id },
    ]);
    expect(result.imported).toBe(2);
    expect(result.skipped).toBe(3);
    expect(result.createdCategories).toBe(1);
    expect(result.snapshotId).toBeTruthy();

    const after = useAppStore.getState().data;
    const newCategory = after.categories.find((c) => c.pageId === 'page_001' && c.name === '批量新分类');
    expect(newCategory).toBeDefined();
    expect(after.websites.find((w) => w.name === '新站点 A')?.categoryId).toBe(newCategory!.id);
    expect(after.websites.find((w) => w.name === '新站点 A')?.order).toBe(0);
    expect(after.websites.find((w) => w.name === '新站点 C')?.categoryId).toBe(existingCategory.id);
    expect(after.websites.filter((w) => w.name === '新站点 A')).toHaveLength(1);

    expect(useAppStore.getState().restoreSnapshot(result.snapshotId!)).toBe(true);
    expect(useAppStore.getState().data.websites.some((w) => w.name === '新站点 A')).toBe(false);
  });

  it('链接巡检结果可写入网站数据，修改 URL 后重置为未知状态', () => {
    useAppStore.getState().importData(createInitialData(true));
    const site = useAppStore.getState().data.websites[0];
    useAppStore.getState().updateWebsiteHealth(site.id, {
      healthStatus: 'broken',
      healthStatusCode: 404,
      healthCheckedAt: 123456,
      healthFinalUrl: 'https://new.example.com/',
    });
    expect(useAppStore.getState().data.websites.find((w) => w.id === site.id)).toMatchObject({
      healthStatus: 'broken',
      healthStatusCode: 404,
      healthCheckedAt: 123456,
      healthFinalUrl: 'https://new.example.com/',
    });

    useAppStore.getState().updateWebsite(site.id, { url: 'https://changed.example.com' });
    expect(useAppStore.getState().data.websites.find((w) => w.id === site.id)).toMatchObject({
      url: 'https://changed.example.com/',
      healthStatus: 'unknown',
      healthStatusCode: null,
      healthCheckedAt: null,
      healthFinalUrl: '',
    });
  });

  it('开发模式下修改外观只写入工作区，不写入部署版访客本地偏好', () => {
    useAppStore.getState().updateSettings({ theme: 'dark', density: 'compact', sidebarCollapsed: true });
    flushPendingStoreSave();
    expect(localStorage.getItem('ai-toy:visitor-preferences:v1')).toBeNull();
  });

  it('批量移动与批量删除生成单个可撤销快照并保持分类内排序连续', () => {
    useAppStore.getState().importData(createInitialData(true));
    const before = useAppStore.getState().data;
    const sourceCategory = before.categories.find((category) => category.id === 'cat_001')!;
    const targetCategory = before.categories.find((category) => category.id === 'cat_002')!;
    const sourceSites = before.websites.filter((website) => website.categoryId === sourceCategory.id);

    const moved = useAppStore.getState().batchMoveWebsites(
      [sourceSites[0].id, sourceSites[1].id],
      targetCategory.id,
    );
    expect(moved.moved).toBe(2);
    expect(moved.snapshotId).toBeTruthy();

    const afterMove = useAppStore.getState().data;
    expect(
      afterMove.websites
        .filter((website) => website.id === sourceSites[0].id || website.id === sourceSites[1].id)
        .every((website) => website.categoryId === targetCategory.id && website.pageId === targetCategory.pageId),
    ).toBe(true);
    expect(
      afterMove.websites
        .filter((website) => website.categoryId === sourceCategory.id)
        .sort((a, b) => a.order - b.order)
        .map((website) => website.order),
    ).toEqual([0]);
    const targetOrders = afterMove.websites
      .filter((website) => website.categoryId === targetCategory.id)
      .map((website) => website.order);
    expect(new Set(targetOrders).size).toBe(targetOrders.length);

    const originalTargetSite = afterMove.websites.find(
      (website) =>
        website.categoryId === targetCategory.id &&
        website.id !== sourceSites[0].id &&
        website.id !== sourceSites[1].id,
    )!;
    const deleted = useAppStore.getState().batchDeleteWebsites([sourceSites[0].id, originalTargetSite.id]);
    expect(deleted.deleted).toBe(2);
    expect(deleted.snapshotId).toBeTruthy();
    const afterDelete = useAppStore.getState().data;
    expect(afterDelete.websites.some((website) => website.id === sourceSites[0].id || website.id === originalTargetSite.id)).toBe(false);
    const normalizedTargetOrders = afterDelete.websites
      .filter((website) => website.categoryId === targetCategory.id)
      .sort((a, b) => a.order - b.order)
      .map((website) => website.order);
    expect(normalizedTargetOrders).toEqual(normalizedTargetOrders.map((_, index) => index));

    expect(useAppStore.getState().restoreSnapshot(deleted.snapshotId!)).toBe(true);
    expect(useAppStore.getState().data.websites.some((website) => website.id === sourceSites[0].id)).toBe(true);
    expect(useAppStore.getState().restoreSnapshot(moved.snapshotId!)).toBe(true);
    expect(
      useAppStore.getState().data.websites.filter((website) => website.categoryId === sourceCategory.id),
    ).toHaveLength(3);
  });

  it('清空访问记录会重置网站访问统计并可完整恢复记录明细', () => {
    useAppStore.getState().importData(createInitialData(true));
    const site = useAppStore.getState().data.websites[0];
    useAppStore.getState().recordVisit(site.id);
    useAppStore.getState().recordVisit(site.id);

    const result = useAppStore.getState().clearVisitHistory();
    expect(result.cleared).toBe(2);
    expect(result.snapshotId).toBeTruthy();
    const cleared = useAppStore.getState().data;
    expect(cleared.visitRecords).toEqual([]);
    expect(cleared.websites.find((website) => website.id === site.id)).toMatchObject({
      visitCount: 0,
      lastVisitedAt: null,
    });

    expect(useAppStore.getState().restoreSnapshot(result.snapshotId!)).toBe(true);
    const restored = useAppStore.getState().data;
    expect(restored.visitRecords).toHaveLength(2);
    expect(restored.websites.find((website) => website.id === site.id)).toMatchObject({
      visitCount: 2,
    });
  });

  it('外观设置与排序状态持久化且不包含个人档案或常用标记字段', () => {
    useAppStore.getState().updateSettings({ accentColor: '#A8DDB5' });
    flushPendingStoreSave();

    const raw = localStorage.getItem('ai-toy:workspace:v1')!;
    const parsed = JSON.parse(raw);
    expect('isPinned' in parsed.websites[0]).toBe(false);
    expect('isFavorite' in parsed.websites[0]).toBe(false);
    expect('nickname' in parsed.settings).toBe(false);
    expect('avatarEmoji' in parsed.settings).toBe(false);
  });
});
