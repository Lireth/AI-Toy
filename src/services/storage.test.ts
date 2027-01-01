import { beforeEach, describe, expect, it } from 'vitest';
import { CORRUPT_BACKUP_KEY, DASHBOARD_MODULE_META, DATA_VERSION, MAX_VISIT_RECORDS, MIGRATION_BACKUP_KEY, STORAGE_KEY, VISIT_RECORDS_KEY } from '../constants';
import { DASHBOARD_MODULE_IDS } from '../shared/workspaceSchema.mjs';
import { createInitialData } from './seed';
import { loadAppData, parseExportPayload, saveAppData, serializeExport, validateAppData } from './storage';
import { normalizeUrl } from '../utils';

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

describe('数据持久化与导入校验', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', { value: createMemoryStorage(), configurable: true });
  });

  it('导出后可以完整恢复且关联一致', () => {
    const data = createInitialData(true);
    data.websites[0].visitCount = 5;
    const exported = serializeExport(data);
    const parsed = parseExportPayload(JSON.parse(exported));
    expect(parsed.version).toBe(DATA_VERSION);
    expect(parsed.pages).toHaveLength(data.pages.length);
    expect(parsed.websites).toHaveLength(data.websites.length);
    expect(parsed.websites[0].visitCount).toBe(5);
  });

  it('保存与读取正常，损坏 JSON 自动备份并回退', () => {
    const data = createInitialData(true);
    expect(saveAppData(data)).toBe(true);
    const loaded = loadAppData();
    expect(loaded.recoveredFromError).toBe(false);
    expect(loaded.data.websites).toHaveLength(data.websites.length);

    localStorage.setItem(STORAGE_KEY, '{broken json');
    const recovered = loadAppData();
    expect(recovered.recoveredFromError).toBe(true);
    expect(recovered.data.pages.length).toBeGreaterThan(0);
    expect(localStorage.getItem(CORRUPT_BACKUP_KEY)).toBe('{broken json');
  });

  it('拒绝版本不符、非 AI-Toy 或关联损坏的数据', () => {
    const data = createInitialData(true);
    expect(() => parseExportPayload({ app: 'Other', version: 1, data })).toThrow(/AI-Toy/);
    expect(() => parseExportPayload({ app: 'AI-Toy', version: 99, data })).toThrow(/版本/);

    const broken = structuredClone(data);
    broken.categories[0].pageId = 'missing_page';
    expect(() => validateAppData(broken)).toThrow(/一级页面不存在/);

    const brokenSite = structuredClone(data);
    brokenSite.websites[0].categoryId = brokenSite.categories[3].id; // 跨一级页面的不一致关联
    brokenSite.websites[0].pageId = brokenSite.pages[0].id;
    expect(() => validateAppData(brokenSite)).toThrow();
  });

  it('旧版备份包含收藏、常用标记或个人资料字段时可兼容导入并剥离旧字段', () => {
    const legacy = structuredClone(createInitialData(true)) as unknown as Record<string, unknown>;
    legacy.version = 2;
    const settings = legacy.settings as Record<string, unknown>;
    settings.nickname = '旧昵称';
    settings.avatarEmoji = '🦊';
    const legacySites = legacy.websites as Array<Record<string, unknown>>;
    delete legacySites[0].favorite;
    delete legacySites[0].pinned;
    delete legacySites[0].tags;
    legacySites[0].isFavorite = true;
    legacySites[0].isPinned = true;
    (legacy.dashboardLayout as { modules: Array<{ id: string; visible: boolean }> }).modules.push({ id: 'favorites', visible: true });
    (legacy.dashboardLayout as { modules: Array<{ id: string; visible: boolean }> }).modules.push({ id: 'frequent', visible: true });

    const parsed = validateAppData(legacy);
    expect('nickname' in parsed.settings).toBe(false);
    expect('isFavorite' in parsed.websites[0]).toBe(false);
    expect('isPinned' in parsed.websites[0]).toBe(false);
    expect(parsed.websites[0]).toMatchObject({ favorite: true, pinned: true, tags: [] });
    expect(parsed.dashboardLayout.modules.map((m) => m.id as string)).not.toContain('favorites');
    expect(parsed.dashboardLayout.modules.map((m) => m.id as string)).not.toContain('frequent');
  });

  it('lastVisitedAt 为非有限值或负数时归一化为 null', () => {
    const data = structuredClone(createInitialData(true));
    data.websites[0].lastVisitedAt = Number.NaN;
    data.websites[1].lastVisitedAt = -1;
    data.websites[2].lastVisitedAt = 123;
    const validated = validateAppData(data);
    expect(validated.websites[0].lastVisitedAt).toBeNull();
    expect(validated.websites[1].lastVisitedAt).toBeNull();
    expect(validated.websites[2].lastVisitedAt).toBe(123);
  });

  it('元数据与访问记录分键存储，并兼容旧版合并存储的自动迁移', () => {
    const data = createInitialData(true);
    data.visitRecords.push({
      id: 'visit_001',
      websiteId: data.websites[0].id,
      visitedAt: 1700000000000,
    });

    expect(saveAppData(data, false)).toBe(true);
    const core = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(core.visitRecords).toEqual([]);
    expect(JSON.parse(localStorage.getItem(VISIT_RECORDS_KEY)!)).toHaveLength(1);

    const loaded = loadAppData();
    expect(loaded.data.visitRecords).toEqual(data.visitRecords);

    // 模拟旧版：记录仍内嵌在主键中，且没有独立记录键
    localStorage.removeItem(VISIT_RECORDS_KEY);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    const migrated = loadAppData();
    expect(migrated.data.visitRecords).toEqual(data.visitRecords);
    expect(JSON.parse(localStorage.getItem(VISIT_RECORDS_KEY)!)).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).visitRecords).toEqual([]);
  });

  it('v1 数据自动迁移到 v2：去除访问记录冗余字段、保留唯一 id 并备份原数据', () => {
    const base = createInitialData(true);
    const website = base.websites[0];
    const legacy = structuredClone(base) as unknown as Record<string, unknown>;
    legacy.version = 1;
    legacy.visitRecords = [
      {
        id: 'visit_001',
        websiteId: website.id,
        pageId: website.pageId,
        categoryId: website.categoryId,
        visitedAt: 1700000000000,
      },
      {
        id: 'visit_web_001_1700000000999',
        websiteId: website.id,
        pageId: website.pageId,
        categoryId: website.categoryId,
        visitedAt: 1700000000999,
      },
    ];

    localStorage.setItem(STORAGE_KEY, JSON.stringify(legacy));
    const loaded = loadAppData();
    expect(loaded.data.version).toBe(DATA_VERSION);
    expect(loaded.data.visitRecords).toEqual([
      { id: 'visit_001', websiteId: website.id, visitedAt: 1700000000000 },
      { id: 'visit_web_001_1700000000999', websiteId: website.id, visitedAt: 1700000000999 },
    ]);
    expect(loaded.data.visitRecords[0]).not.toHaveProperty('pageId');

    const backup = JSON.parse(localStorage.getItem(MIGRATION_BACKUP_KEY)!);
    expect(backup.version).toBe(1);
    expect(JSON.parse(backup.core).visitRecords[0]).toHaveProperty('pageId');

    const savedCore = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(savedCore.version).toBe(DATA_VERSION);
    expect(savedCore.visitRecords).toEqual([]);
    expect(JSON.parse(localStorage.getItem(VISIT_RECORDS_KEY)!)).toEqual(loaded.data.visitRecords);

    const parsed = parseExportPayload({
      app: 'AI-Toy',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: legacy,
    });
    expect(parsed.version).toBe(DATA_VERSION);
    expect(parsed.visitRecords).toEqual(loaded.data.visitRecords);
  });

  it('v2 数据迁移到最新版本：补齐收藏、置顶、标签与厂商并兼容旧版标记', () => {
    const base = createInitialData(true);
    const v2 = structuredClone(base) as unknown as { version: number; websites: Array<Record<string, unknown>> };
    v2.version = 2;
    for (const website of v2.websites) {
      delete website.favorite;
      delete website.pinned;
      delete website.tags;
    }
    v2.websites[0].isFavorite = true;
    v2.websites[1].isPinned = true;
    const parsed = parseExportPayload({
      app: 'AI-Toy',
      version: 2,
      exportedAt: new Date().toISOString(),
      data: v2,
    });
    expect(parsed.version).toBe(DATA_VERSION);
    expect(parsed.websites[0]).toMatchObject({ favorite: true, pinned: false, tags: [], vendor: '' });
    expect(parsed.websites[1]).toMatchObject({ favorite: false, pinned: true, tags: [], vendor: '' });
    expect(parsed.websites[0]).not.toHaveProperty('isFavorite');
    expect(parsed.websites[1]).not.toHaveProperty('isPinned');
  });

  it('v3 数据迁移到 v4：补齐厂商字段并规范化内容', () => {
    const v3 = structuredClone(createInitialData(true)) as unknown as {
      version: number;
      websites: Array<Record<string, unknown>>;
    };
    v3.version = 3;
    for (const website of v3.websites) delete website.vendor;
    v3.websites[0].vendor = '  字节跳动  ';
    v3.websites[1].vendor = 'x'.repeat(80);
    v3.websites[2].vendor = 123;

    const parsed = validateAppData(v3);
    expect(parsed.version).toBe(4);
    expect(parsed.websites[0].vendor).toBe('字节跳动');
    expect(parsed.websites[1].vendor).toHaveLength(60);
    expect(parsed.websites[2].vendor).toBe('');
  });

  it('标签会去重、裁剪长度并限制数量', () => {
    const data = structuredClone(createInitialData(true)) as unknown as {
      websites: Array<{ tags: unknown[] }>;
    };
    data.websites[0].tags = [' AI ', 'ai', '', 123, '设计', 'x'.repeat(30)];
    const validated = validateAppData({ ...data, version: DATA_VERSION });
    expect(validated.websites[0].tags).toEqual(['AI', '设计', 'x'.repeat(24)]);
  });

  it('共享校验模块与前端常量单一来源一致，并兼容缺少巡检字段的旧数据', () => {
    expect(DATA_VERSION).toBe(4);
    expect(MAX_VISIT_RECORDS).toBe(5000);
    expect(DASHBOARD_MODULE_IDS).toEqual(DASHBOARD_MODULE_META.map((module) => module.id));

    const legacy = structuredClone(createInitialData(true)) as unknown as {
      websites: Array<Record<string, unknown>>;
    };
    for (const website of legacy.websites) {
      delete website.healthStatus;
      delete website.healthStatusCode;
      delete website.healthCheckedAt;
      delete website.healthFinalUrl;
    }
    legacy.websites[0].healthStatus = 'unexpected-value';
    const validated = validateAppData({ ...legacy, version: DATA_VERSION });
    expect(validated.websites.every((website) => website.healthStatus === 'unknown')).toBe(true);
    expect(validated.websites[0]).toMatchObject({
      healthStatus: 'unknown',
      healthStatusCode: null,
      healthCheckedAt: null,
      healthFinalUrl: '',
    });
  });

  it('导入校验拒绝超限结构、超长字段与非法颜色', () => {
    const data = createInitialData(true);
    expect(() => validateAppData({ ...structuredClone(data), pages: new Array(501).fill(null) })).toThrow(/上限/);
    expect(() => validateAppData({ ...structuredClone(data), websites: new Array(20001).fill(null) })).toThrow(/上限/);
    expect(() => validateAppData({ ...structuredClone(data), visitRecords: new Array(50001).fill(null) })).toThrow(/上限/);

    const badColor = structuredClone(data);
    badColor.pages[0].color = 'red';
    expect(() => validateAppData(badColor)).toThrow(/十六进制/);

    const badAccent = structuredClone(data);
    badAccent.settings.accentColor = 'url(x)';
    expect(() => validateAppData(badAccent)).toThrow(/十六进制/);

    const longName = structuredClone(data);
    longName.websites[0].name = 'x'.repeat(201);
    expect(() => validateAppData(longName)).toThrow(/长度/);

    expect(normalizeUrl(`https://example.com/${'a'.repeat(2100)}`)).toBeNull();
  });

  it('URL 校验与协议补全符合规则', () => {
    expect(normalizeUrl('example.com')).toBe('https://example.com/');
    expect(normalizeUrl('  http://sub.example.com/a?b=1 ')).toBe('http://sub.example.com/a?b=1');
    expect(normalizeUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeUrl('not-a-domain')).toBeNull();
    expect(normalizeUrl('')).toBeNull();
  });
});
