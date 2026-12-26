import { beforeEach, describe, expect, it } from 'vitest';
import { SNAPSHOT_STORAGE_KEY } from '../constants';
import { createInitialData } from './seed';
import { addSnapshot, createSnapshotRecord, loadSnapshots, MAX_SNAPSHOTS } from './snapshots';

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

describe('历史快照存储', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', { value: createMemoryStorage(), configurable: true });
  });

  it('创建并持久化快照，且不保存访问记录明细', () => {
    const data = createInitialData(true);
    data.visitRecords.push({
      id: 'visit_001',
      websiteId: data.websites[0].id,
      pageId: data.websites[0].pageId,
      categoryId: data.websites[0].categoryId,
      visitedAt: 1700000000000,
    });

    const record = createSnapshotRecord(data, 'manual', '手动创建快照');
    expect(record.summary).toEqual({
      pages: data.pages.length,
      categories: data.categories.length,
      websites: data.websites.length,
    });
    expect(record.data.visitRecords).toEqual([]);

    const result = addSnapshot([], record);
    expect(result.ok).toBe(true);
    expect(result.duplicate).toBe(false);
    const stored = JSON.parse(localStorage.getItem(SNAPSHOT_STORAGE_KEY)!);
    expect(stored.snapshots).toHaveLength(1);

    const loaded = loadSnapshots();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].title).toBe('手动创建快照');
    expect(loaded[0].data.pages).toHaveLength(data.pages.length);
  });

  it('相同内容去重，并维持环形快照上限', () => {
    const base = createInitialData(true);
    let list = [] as ReturnType<typeof loadSnapshots>;
    for (let i = 0; i < MAX_SNAPSHOTS + 2; i += 1) {
      const data = structuredClone(base);
      data.pages[0].name = `页面${i}`;
      const result = addSnapshot(list, createSnapshotRecord(data, 'manual', `快照${i}`));
      expect(result.ok).toBe(true);
      list = result.snapshots;
    }

    const loaded = loadSnapshots();
    expect(loaded).toHaveLength(MAX_SNAPSHOTS);
    expect(loaded[0].title).toBe('快照2');
    expect(loaded[loaded.length - 1].title).toBe(`快照${MAX_SNAPSHOTS + 1}`);

    const latest = list[list.length - 1];
    const duplicateResult = addSnapshot(
      list,
      createSnapshotRecord({ ...structuredClone(latest.data), visitRecords: [] }, 'manual', '重复快照'),
    );
    expect(duplicateResult.ok).toBe(true);
    expect(duplicateResult.duplicate).toBe(true);
    expect(duplicateResult.record?.id).toBe(latest.id);
    expect(duplicateResult.snapshots).toHaveLength(MAX_SNAPSHOTS);
  });
});
