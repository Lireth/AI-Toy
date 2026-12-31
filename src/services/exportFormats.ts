import type { AppData, Category, Website } from '../types';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeMarkdownText(value: string): string {
  return value.replace(/([\\[\]])/g, '\\$1');
}

function markdownLink(name: string, url: string): string {
  const safeUrl = /[\s()]/.test(url) ? `<${url}>` : url;
  return `[${escapeMarkdownText(name)}](${safeUrl})`;
}

function sortByOrder<T extends { order: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.order - b.order);
}

function groupWebsitesByCategory(data: AppData): Map<string, Website[]> {
  const map = new Map<string, Website[]>();
  for (const website of sortByOrder(data.websites)) {
    const list = map.get(website.categoryId);
    if (list) list.push(website);
    else map.set(website.categoryId, [website]);
  }
  return map;
}

/** 生成 Netscape Bookmark HTML，可直接被 Chrome / Edge / Firefox 导入 */
export function buildBookmarksHtml(data: AppData): string {
  const websitesByCategory = groupWebsitesByCategory(data);
  const lines: string[] = [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<!-- This is an automatically generated file. -->',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Bookmarks</TITLE>',
    '<H1>Bookmarks</H1>',
    '<DL><p>',
  ];

  for (const page of sortByOrder(data.pages)) {
    lines.push(`    <DT><H3>${escapeHtml(page.name)}</H3>`);
    lines.push('    <DL><p>');
    const pageCategories = sortByOrder(data.categories.filter((category) => category.pageId === page.id));
    for (const category of pageCategories) {
      lines.push(`        <DT><H3>${escapeHtml(category.name)}</H3>`);
      lines.push('        <DL><p>');
      for (const website of websitesByCategory.get(category.id) ?? []) {
        const description = website.description ? `<DD>${escapeHtml(website.description)}` : '';
        lines.push(`            <DT><A HREF="${escapeHtml(website.url)}">${escapeHtml(website.name)}</A>${description}`);
      }
      lines.push('        </DL><p>');
    }
    lines.push('    </DL><p>');
  }

  lines.push('</DL><p>');
  return `${lines.join('\n')}\n`;
}

/** 生成便于分享与阅读的 Markdown 导航清单 */
export function buildMarkdownExport(data: AppData): string {
  const websitesByCategory = groupWebsitesByCategory(data);
  const lines: string[] = ['# AI-Toy 导航清单', ''];

  for (const page of sortByOrder(data.pages)) {
    lines.push(`## ${page.name}`, '');
    if (page.description) lines.push(`> ${page.description}`, '');
    const pageCategories = sortByOrder(
      data.categories.filter((category): category is Category => category.pageId === page.id),
    );
    for (const category of pageCategories) {
      const websites = websitesByCategory.get(category.id) ?? [];
      if (!websites.length) continue;
      lines.push(`### ${category.name}`, '');
      for (const website of websites) {
        const suffixParts: string[] = [];
        if (website.description) suffixParts.push(website.description);
        if (website.tags.length) suffixParts.push(website.tags.map((tag) => `#${tag}`).join(' '));
        const suffix = suffixParts.length ? ` — ${suffixParts.join(' · ')}` : '';
        lines.push(`- ${markdownLink(website.name, website.url)}${suffix}`);
      }
      lines.push('');
    }
  }

  return `${lines.join('\n').trimEnd()}\n`;
}
