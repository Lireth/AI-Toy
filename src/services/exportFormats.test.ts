import { describe, expect, it } from 'vitest';
import { createInitialData } from './seed';
import { buildBookmarksHtml, buildMarkdownExport } from './exportFormats';
import { parseBookmarkHtml } from './bookmarkImport';

describe('导出书签 HTML 与 Markdown', () => {
  it('书签 HTML 可被解析器往返还原且正确转义', () => {
    const data = createInitialData(true);
    data.websites[0].name = 'A & B <Site>';
    data.websites[0].description = '描述 "含引号"';
    const html = buildBookmarksHtml(data);
    expect(html).toContain('<!DOCTYPE NETSCAPE-Bookmark-file-1>');
    expect(html).toContain('A &amp; B &lt;Site&gt;');
    expect(html).toContain('描述 &quot;含引号&quot;');

    const parsed = parseBookmarkHtml(html);
    expect(parsed).toHaveLength(data.websites.length);
    expect(parsed.some((entry) => entry.url === data.websites[0].url)).toBe(true);
    expect(parsed.find((entry) => entry.url === data.websites[0].url)?.name).toBe('A & B <Site>');
    expect(parsed.some((entry) => entry.folder === data.categories[0].name)).toBe(true);
  });

  it('Markdown 包含页面、分类、链接、描述与标签', () => {
    const data = createInitialData(true);
    data.websites[0].tags = ['小说', '阅读'];
    const markdown = buildMarkdownExport(data);
    expect(markdown).toContain('# AI-Toy 导航清单');
    expect(markdown).toContain(`## ${data.pages[0].name}`);
    expect(markdown).toContain(`### ${data.categories[0].name}`);
    expect(markdown).toContain(`[${data.websites[0].name}](${data.websites[0].url})`);
    expect(markdown).toContain('#小说 #阅读');
  });
});
