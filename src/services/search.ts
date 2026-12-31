import type { Category, Page, Website } from '../types';
import { getDomain } from '../utils';
import { getPinyinKeys, isPinyinReady, type PinyinKeys } from './pinyin';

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

interface IndexedWebsite {
  website: Website;
  page?: Page;
  category?: Category;
  name: string;
  domain: string;
  description: string;
  catName: string;
  pageName: string;
  tags: string;
  namePinyin: PinyinKeys | null;
  catPinyin: PinyinKeys | null;
  pagePinyin: PinyinKeys | null;
  fuzzyFields: string[];
}

interface IndexedPage {
  page: Page;
  name: string;
  description: string;
  pinyinKeys: PinyinKeys | null;
}

interface WebsiteIndexCache {
  pages: Page[];
  categories: Category[];
  websites: Website[];
  pinyinReady: boolean;
  entries: IndexedWebsite[];
}

interface PageIndexCache {
  pages: Page[];
  pinyinReady: boolean;
  entries: IndexedPage[];
}

let websiteIndexCache: WebsiteIndexCache | null = null;
let pageIndexCache: PageIndexCache | null = null;

function getWebsiteIndex(
  pages: Page[],
  categories: Category[],
  websites: Website[],
): IndexedWebsite[] {
  const pinyinReady = isPinyinReady();
  if (
    websiteIndexCache &&
    websiteIndexCache.pages === pages &&
    websiteIndexCache.categories === categories &&
    websiteIndexCache.websites === websites &&
    websiteIndexCache.pinyinReady === pinyinReady
  ) {
    return websiteIndexCache.entries;
  }
  const pageMap = new Map(pages.map((page) => [page.id, page]));
  const categoryMap = new Map(categories.map((category) => [category.id, category]));
  const entries = websites.map((website) => {
    const page = pageMap.get(website.pageId);
    const category = categoryMap.get(website.categoryId);
    const name = website.name.toLowerCase();
    const domain = getDomain(website.url).toLowerCase();
    const catName = (category?.name || '').toLowerCase();
    const pageName = (page?.name || '').toLowerCase();
    return {
      website,
      page,
      category,
      name,
      domain,
      description: website.description.toLowerCase(),
      catName,
      pageName,
      tags: (website.tags || []).join(' ').toLowerCase(),
      namePinyin: pinyinReady ? getPinyinKeys(website.name) : null,
      catPinyin: pinyinReady ? getPinyinKeys(category?.name || '') : null,
      pagePinyin: pinyinReady ? getPinyinKeys(page?.name || '') : null,
      fuzzyFields: [name, domain, catName, pageName].filter(Boolean),
    };
  });
  websiteIndexCache = { pages, categories, websites, pinyinReady, entries };
  return entries;
}

function getPageIndex(pages: Page[]): IndexedPage[] {
  const pinyinReady = isPinyinReady();
  if (pageIndexCache && pageIndexCache.pages === pages && pageIndexCache.pinyinReady === pinyinReady) {
    return pageIndexCache.entries;
  }
  const entries = pages.map((page) => ({
    page,
    name: page.name.toLowerCase(),
    description: page.description.toLowerCase(),
    pinyinKeys: pinyinReady ? getPinyinKeys(page.name) : null,
  }));
  pageIndexCache = { pages, pinyinReady, entries };
  return entries;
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
  const entries = getWebsiteIndex(pages, categories, websites);
  const results: SearchResult[] = [];

  for (const entry of entries) {
    const {
      website,
      page,
      category,
      name,
      domain,
      description: desc,
      catName,
      pageName,
      tags,
      namePinyin,
      catPinyin,
      pagePinyin,
      fuzzyFields,
    } = entry;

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
          else if (tags.includes(token)) tokenScore = 35;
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

export function websiteMatchesFilter(
  query: string,
  website: Website,
  page: Page | undefined,
  category: Category | undefined,
  pinyinReady: boolean = isPinyinReady(),
): boolean {
  const tokens = tokenize(query);
  if (!tokens.length) return true;
  const name = website.name.toLowerCase();
  const description = website.description.toLowerCase();
  const url = website.url.toLowerCase();
  const categoryName = (category?.name || '').toLowerCase();
  const pageName = (page?.name || '').toLowerCase();
  const tags = (website.tags || []).join(' ').toLowerCase();
  const namePinyin = pinyinReady ? getPinyinKeys(website.name) : null;
  const categoryPinyin = pinyinReady ? getPinyinKeys(category?.name || '') : null;
  const pagePinyin = pinyinReady ? getPinyinKeys(page?.name || '') : null;
  return tokens.every((token) => {
    if (name.includes(token) || description.includes(token) || url.includes(token)) return true;
    if (categoryName.includes(token) || pageName.includes(token) || tags.includes(token)) return true;
    return Boolean(
      pinyinScore(namePinyin, token) ||
        pinyinScore(categoryPinyin, token) ||
        pinyinScore(pagePinyin, token),
    );
  });
}

export function searchPages(query: string, pages: Page[], limit = 6): PageSearchResult[] {
  const tokens = tokenize(query);
  if (!tokens.length) return [];
  const entries = getPageIndex(pages);
  const results: PageSearchResult[] = [];
  for (const entry of entries) {
    const { page, name, description, pinyinKeys } = entry;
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
