import { beforeEach, describe, expect, it } from 'vitest';
import { createInitialData } from '../services/seed';
type StoreHook = typeof import('./useAppStore').useAppStore;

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

beforeEach(async () => {
  Object.defineProperty(globalThis, 'localStorage', { value: createMemoryStorage(), configurable: true });
  const mod = await import('./useAppStore');
  useAppStore = mod.useAppStore;
  useAppStore.getState().importData(createInitialData(true));
});

describe('Zustand 业务数据管理', () => {
  it('一级页面增改删会同步清理关联分类、网站和访问记录', () => {
    const s = useAppStore.getState();
    const pageId = s.addPage({ name: '工具', icon: 'Wrench', description: '效率工具', color: '#FFE15A' });
    const catId = useAppStore.getState().addCategory({ pageId, name: '开发工具', description: '', color: '#FFE15A' });
    const webId = useAppStore.getState().addWebsite({ name: 'GitHub', url: 'https://github.com', icon: '', description: '代码托管', pageId, categoryId: catId, isPinned: false, githubUrl: 'https://github.com/github/github' });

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

  it('常用标记、外观设置与排序状态持久化且不包含个人档案字段', () => {
    const targetWeb = useAppStore.getState().data.websites[0];
    useAppStore.getState().togglePinned(targetWeb.id);
    useAppStore.getState().updateSettings({ accentColor: '#A8DDB5' });
    expect(useAppStore.getState().data.websites[0].isPinned).toBe(!targetWeb.isPinned);

    const raw = localStorage.getItem('ai-toy:workspace:v1')!;
    const parsed = JSON.parse(raw);
    expect(parsed.websites[0].isPinned).toBe(!targetWeb.isPinned);
    expect('isFavorite' in parsed.websites[0]).toBe(false);
    expect('nickname' in parsed.settings).toBe(false);
    expect('avatarEmoji' in parsed.settings).toBe(false);
  });
});
