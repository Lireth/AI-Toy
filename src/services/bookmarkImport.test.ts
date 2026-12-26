import { describe, expect, it } from 'vitest';
import { createInitialData } from './seed';
import {
  buildImportPreview,
  getImportUrlKey,
  parseBookmarkHtml,
  parseUrlList,
} from './bookmarkImport';

describe('书签 / URL 批量导入解析', () => {
  it('解析多行 URL 列表，兼容名称与分隔符并标记无效行', () => {
    const entries = parseUrlList(
      [
        'https://example.com',
        '示例站点 | https://example.org/path?x=1',
        'Docs https://docs.example.com/',
        'shop.example.com',
        '无效行内容',
        '# 注释',
        '',
      ].join('\n'),
    );
    expect(entries).toHaveLength(5);
    expect(entries[0]).toMatchObject({ url: 'https://example.com/', name: '' });
    expect(entries[1]).toMatchObject({ url: 'https://example.org/path?x=1', name: '示例站点' });
    expect(entries[2]).toMatchObject({ url: 'https://docs.example.com/', name: 'Docs' });
    expect(entries[3]).toMatchObject({ url: 'https://shop.example.com/', name: '' });
    expect(entries[4].url).toBe('');
  });

  it('解析浏览器书签 HTML 并保留最近一级文件夹名称', () => {
    const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
      <DL><p>
        <DT><H3>Bookmarks Bar</H3>
        <DL><p>
          <DT><A HREF="https://developer.mozilla.org/" ADD_DATE="1">MDN &amp; Docs</A></DT>
          <DT><H3>设计资源</H3>
          <DL><p>
            <DT><A HREF="https://www.figma.com/">Figma</A></DT>
            <DT><A HREF="javascript:void(0)">无效脚本</A></DT>
          </DL><p>
        </DL><p>
      </DL>`;
    const entries = parseBookmarkHtml(html);
    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({ url: 'https://developer.mozilla.org/', name: 'MDN & Docs', folder: 'Bookmarks Bar' });
    expect(entries[1]).toMatchObject({ url: 'https://www.figma.com/', name: 'Figma', folder: '设计资源' });
    expect(entries[2]).toMatchObject({ url: '', name: '无效脚本', folder: '设计资源' });
  });

  it('URL 去重键忽略协议、www、末尾斜杠与 hash', () => {
    expect(getImportUrlKey('http://www.example.com/')).toBe(getImportUrlKey('https://example.com'));
    expect(getImportUrlKey('https://example.com/a/?x=1#top')).toBe('example.com/a?x=1');
    expect(getImportUrlKey('javascript:alert(1)')).toBeNull();
  });

  it('预览时同时过滤已存在站点与批次内重复 URL', () => {
    const data = createInitialData(true);
    const existing = data.websites[0];
    const entries = parseUrlList(
      [
        existing.url,
        'https://new.example.com',
        'https://www.new.example.com/',
        'https://another.example.com',
        'not a url',
      ].join('\n'),
    );
    const preview = buildImportPreview(entries, data.websites);
    expect(preview.counts).toEqual({
      total: 5,
      ready: 2,
      duplicateExisting: 1,
      duplicateBatch: 1,
      invalid: 1,
    });
    expect(preview.entries.map((entry) => entry.status)).toEqual([
      'duplicate-existing',
      'ready',
      'duplicate-batch',
      'ready',
      'invalid',
    ]);
  });
});
