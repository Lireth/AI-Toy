import type { Category, Page, Website } from '../types';
import { getDomain } from '../utils';
import { getPinyinKeys, type PinyinKeys } from './pinyin';

export interface SearchResult {
  website: Website;
  page?: Page;
  category?: Category;
  score: number;
}

export interface PageSearchResult {
  page: Page;
  score: number;
}

function tokenize(query: string): string[] {
  return query.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

function pinyinScore(keys: PinyinKeys | null, token: string): number {
  if (!keys) return 0;
  const { full, initials } = keys;
  if (!initials && !full) return 0;
  if (initials === token || full === token) return 100;
  if (initials.startsWith(token) || full.startsWith(token)) return 88;
  if (initials.includes(token) || full.includes(token)) return 72;
  return 0;
}

function isSubsequence(needle: string, haystack: string): boolean {
  if (needle.length < 3 || needle.length > haystack.length) return false;
  let index = 0;
  for (let i = 0; i < haystack.length && index < needle.length; i += 1) {
    if (haystack[i] === needle[index]) index += 1;
  }
  return index === needle.length;
}

export function searchWebsites(
  query: string,
  pages: Page[],
  categories: Category[],
  websites: Website[],
  limit = 40,
): SearchResult[] {
  const tokens = tokenize(query);
  if (!tokens.length) return [];
  const pageMap = new Map(pages.map((p) => [p.id, p]));
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const results: SearchResult[] = [];

  for (const website of websites) {
    const page = pageMap.get(website.pageId);
    const category = categoryMap.get(website.categoryId);
    const name = website.name.toLowerCase();
    const domain = getDomain(website.url).toLowerCase();
    const desc = website.description.toLowerCase();
    const catName = (category?.name || '').toLowerCase();
    const pageName = (page?.name || '').toLowerCase();
    const namePinyin = getPinyinKeys(website.name);
    const catPinyin = getPinyinKeys(category?.name || '');
    const pagePinyin = getPinyinKeys(page?.name || '');
    const fuzzyFields = [name, domain, catName, pageName].filter(Boolean);

    let score = 0;
    let matched = true;
    for (const token of tokens) {
      let tokenScore = 0;
      if (name === token) tokenScore = 120;
      else if (name.startsWith(token)) tokenScore = 100;
      else if (name.includes(token)) tokenScore = 80;
      else {
        const namePinyinScore = pinyinScore(namePinyin, token);
        if (namePinyinScore) tokenScore = Math.round(namePinyinScore * 0.9);
        else if (domain.includes(token)) tokenScore = 60;
        else if (catName.includes(token)) tokenScore = 45;
        else if (pageName.includes(token)) tokenScore = 40;
        else {
          const catPinyinScore = pinyinScore(catPinyin, token);
          const pagePinyinScore = pinyinScore(pagePinyin, token);
          if (catPinyinScore) tokenScore = Math.round(catPinyinScore * 0.42);
          else if (pagePinyinScore) tokenScore = Math.round(pagePinyinScore * 0.38);
          else if (desc.includes(token)) tokenScore = 25;
          else if (fuzzyFields.some((field) => isSubsequence(token, field))) tokenScore = 20;
        }
      }
      if (!tokenScore) {
        matched = false;
        break;
      }
      score += tokenScore;
    }
    if (matched) {
      results.push({ website, page, category, score });
    }
  }
  return results.sort((a, b) => b.score - a.score || b.website.visitCount - a.website.visitCount).slice(0, limit);
}

export function searchPages(query: string, pages: Page[], limit = 6): PageSearchResult[] {
  const tokens = tokenize(query);
  if (!tokens.length) return [];
  const results: PageSearchResult[] = [];
  for (const page of pages) {
    const name = page.name.toLowerCase();
    const description = page.description.toLowerCase();
    const pinyinKeys = getPinyinKeys(page.name);
    let score = 0;
    let matched = true;
    for (const token of tokens) {
      let tokenScore = 0;
      if (name === token) tokenScore = 100;
      else if (name.startsWith(token)) tokenScore = 85;
      else if (name.includes(token)) tokenScore = 70;
      else {
        const pinyinResult = pinyinScore(pinyinKeys, token);
        if (pinyinResult) tokenScore = Math.round(pinyinResult * 0.85);
        else if (description.includes(token)) tokenScore = 25;
        else if (isSubsequence(token, name)) tokenScore = 20;
      }
      if (!tokenScore) {
        matched = false;
        break;
      }
      score += tokenScore;
    }
    if (matched) results.push({ page, score });
  }
  return results.sort((a, b) => b.score - a.score || a.page.order - b.page.order).slice(0, limit);
}
