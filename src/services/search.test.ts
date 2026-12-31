import { describe, expect, it } from 'vitest';
import { createInitialData } from './seed';
import { searchPages, searchWebsites, websiteMatchesFilter } from './search';
import { ensurePinyin } from './pinyin';

describe('全局搜索', () => {
  const data = createInitialData(true);

  it('支持按网站名、域名、描述、二级分类与一级页面名称搜索', () => {
    expect(searchWebsites('unsplash', data.pages, data.categories, data.websites)[0].website.name).toBe('Unsplash');
    expect(searchWebsites('gutenberg.org', data.pages, data.categories, data.websites).some((r) => r.website.name.includes('Gutenberg'))).toBe(true);
    expect(searchWebsites('网络文学', data.pages, data.categories, data.websites).some((r) => r.website.name === '起点中文网')).toBe(true);
    expect(searchWebsites('音乐', data.pages, data.categories, data.websites).length).toBeGreaterThan(0);
  });

  it('无匹配关键词返回空数组', () => {
    expect(searchWebsites('zzzz-no-such-site-999', data.pages, data.categories, data.websites)).toEqual([]);
    expect(searchWebsites('   ', data.pages, data.categories, data.websites)).toEqual([]);
  });

  it('支持拼音全拼、首字母与模糊缩写搜索', async () => {
    await ensurePinyin();
    const pinyinResults = searchWebsites('qidian', data.pages, data.categories, data.websites);
    expect(pinyinResults[0]?.website.name).toBe('起点中文网');

    const initialResults = searchWebsites('xs', data.pages, data.categories, data.websites);
    expect(initialResults.some((result) => result.category?.name === '小说阅读工具' || result.website.name.includes('小说'))).toBe(true);

    const fuzzyResults = searchWebsites('unsplsh', data.pages, data.categories, data.websites);
    expect(fuzzyResults.some((result) => result.website.name === 'Unsplash')).toBe(true);
  });

  it('支持按页面名称与拼音搜索页面', async () => {
    await ensurePinyin();
    const byName = searchPages('小说', data.pages);
    expect(byName[0]?.page.id).toBe('page_001');
    const byPinyin = searchPages('xs', data.pages);
    expect(byPinyin.some((result) => result.page.id === 'page_001')).toBe(true);
    expect(searchPages('zzz-no-match', data.pages)).toEqual([]);
  });

  it('页面内筛选支持拼音、首字母、分类名与页面名', async () => {
    await ensurePinyin();
    const site = data.websites.find((website) => website.name === '起点中文网')!;
    const page = data.pages.find((item) => item.id === site.pageId);
    const category = data.categories.find((item) => item.id === site.categoryId);
    expect(websiteMatchesFilter('qidian', site, page, category)).toBe(true);
    expect(websiteMatchesFilter('qdzw', site, page, category)).toBe(true);
    expect(websiteMatchesFilter('网络文学', site, page, category)).toBe(true);
    expect(websiteMatchesFilter('小说', site, page, category)).toBe(true);
    expect(websiteMatchesFilter('zzzz-no-match', site, page, category)).toBe(false);
    expect(websiteMatchesFilter('   ', site, page, category)).toBe(true);
  });
});
