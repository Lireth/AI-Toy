import { beforeEach, describe, expect, it } from 'vitest';
import { SEARCH_HISTORY_KEY } from '../constants';
import { clearSearchHistory, loadSearchHistory, rememberSearch } from './searchHistory';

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

describe('搜索历史', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', { value: createMemoryStorage(), configurable: true });
  });

  it('记录最近搜索、忽略大小写重复并保持上限', () => {
    for (let i = 0; i < 8; i += 1) rememberSearch(`关键词${i}`);
    expect(loadSearchHistory()).toHaveLength(6);
    expect(loadSearchHistory()[0]).toBe('关键词7');

    rememberSearch('关键词7');
    expect(loadSearchHistory().filter((item) => item === '关键词7')).toHaveLength(1);
    expect(rememberSearch('  ')).toEqual(loadSearchHistory());
  });

  it('支持清空搜索历史与损坏数据回退', () => {
    rememberSearch('unsplash');
    clearSearchHistory();
    expect(loadSearchHistory()).toEqual([]);
    expect(localStorage.getItem(SEARCH_HISTORY_KEY)).toBeNull();

    localStorage.setItem(SEARCH_HISTORY_KEY, '{broken');
    expect(loadSearchHistory()).toEqual([]);
  });
});
