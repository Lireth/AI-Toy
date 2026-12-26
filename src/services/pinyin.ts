export interface PinyinKeys {
  full: string;
  initials: string;
}

type Converter = (text: string) => PinyinKeys;

let converter: Converter | null = null;
let loadPromise: Promise<void> | null = null;
const cache = new Map<string, PinyinKeys | null>();

export function isPinyinReady(): boolean {
  return converter !== null;
}

/** 按需加载拼音词典（拆分为独立 chunk，不增加首屏体积）；加载失败时静默降级为普通检索 */
export function ensurePinyin(): Promise<void> {
  if (converter) return Promise.resolve();
  if (!loadPromise) {
    loadPromise = import('pinyin-pro')
      .then(({ pinyin }) => {
        converter = (text) => ({
          full: pinyin(text, { toneType: 'none', type: 'string', nonZh: 'consecutive' })
            .replace(/\s+/g, '')
            .toLowerCase(),
          initials: pinyin(text, { pattern: 'first', toneType: 'none', type: 'string', nonZh: 'consecutive' })
            .replace(/\s+/g, '')
            .toLowerCase(),
        });
        cache.clear();
      })
      .catch((error: unknown) => {
        console.warn('[AI-Toy] 拼音检索模块加载失败，已降级为普通检索', error);
        loadPromise = null;
      });
  }
  return loadPromise;
}

export function getPinyinKeys(text: string): PinyinKeys | null {
  if (!converter) return null;
  const key = text.trim();
  if (!key) return null;
  if (cache.has(key)) return cache.get(key) ?? null;
  try {
    const keys = converter(key);
    cache.set(key, keys);
    return keys;
  } catch {
    cache.set(key, null);
    return null;
  }
}
