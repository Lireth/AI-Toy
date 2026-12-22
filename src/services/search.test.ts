import { describe, expect, it } from 'vitest';
import { createInitialData } from './seed';
import { searchWebsites } from './search';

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
});
