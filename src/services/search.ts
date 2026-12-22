import type { Category, Page, Website } from '../types';
import { getDomain } from '../utils';

export interface SearchResult {
  website: Website;
  page?: Page;
  category?: Category;
  score: number;
}

export function searchWebsites(
  query: string,
  pages: Page[],
  categories: Category[],
  websites: Website[],
  limit = 40,
): SearchResult[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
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

    let score = 0;
    let matched = true;
    for (const token of tokens) {
      let tokenScore = 0;
      if (name === token) tokenScore = 120;
      else if (name.startsWith(token)) tokenScore = 100;
      else if (name.includes(token)) tokenScore = 80;
      else if (domain.includes(token)) tokenScore = 60;
      else if (catName.includes(token)) tokenScore = 45;
      else if (pageName.includes(token)) tokenScore = 40;
      else if (desc.includes(token)) tokenScore = 25;
      if (!tokenScore) {
        matched = false;
        break;
      }
      score += tokenScore;
    }
    if (matched) {
      if (website.isPinned) score += 6;
      if (website.isFavorite) score += 4;
      results.push({ website, page, category, score });
    }
  }
  return results.sort((a, b) => b.score - a.score || b.website.visitCount - a.website.visitCount).slice(0, limit);
}
