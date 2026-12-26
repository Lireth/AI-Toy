import { IS_LOCAL_DEV, SEARCH_HISTORY_KEY } from '../constants';

const MAX_SEARCH_HISTORY = 6;

export function loadSearchHistory(): string[] {
  if (!IS_LOCAL_DEV || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SEARCH_HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
      .slice(0, MAX_SEARCH_HISTORY);
  } catch {
    return [];
  }
}

export function rememberSearch(query: string): string[] {
  const value = query.trim();
  if (!value || !IS_LOCAL_DEV || typeof localStorage === 'undefined') {
    return loadSearchHistory();
  }
  const next = [
    value,
    ...loadSearchHistory().filter((item) => item.toLowerCase() !== value.toLowerCase()),
  ].slice(0, MAX_SEARCH_HISTORY);
  try {
    localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // 本地存储不可用时仅保留本次会话历史
  }
  return next;
}

export function clearSearchHistory(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(SEARCH_HISTORY_KEY);
  } catch {
    // 忽略清理异常
  }
}
