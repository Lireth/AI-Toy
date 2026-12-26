import type { Website } from '../types';
import { normalizeUrl } from '../utils';

export interface ParsedImportEntry {
  url: string;
  name: string;
  folder: string;
  raw: string;
}

export type ImportPreviewStatus = 'ready' | 'duplicate-existing' | 'duplicate-batch' | 'invalid';

export interface ImportPreviewEntry extends ParsedImportEntry {
  status: ImportPreviewStatus;
}

export interface ImportPreviewCounts {
  total: number;
  ready: number;
  duplicateExisting: number;
  duplicateBatch: number;
  invalid: number;
}

export interface ImportPreview {
  entries: ImportPreviewEntry[];
  counts: ImportPreviewCounts;
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      try {
        return String.fromCodePoint(Number.parseInt(hex, 16));
      } catch {
        return '';
      }
    })
    .replace(/&#(\d+);/g, (_, num) => {
      try {
        return String.fromCodePoint(Number.parseInt(num, 10));
      } catch {
        return '';
      }
    })
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&');
}

function cleanText(value: string): string {
  return decodeHtmlEntities(value.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function isUrlLike(value: string): boolean {
  const text = value.trim();
  if (!text) return false;
  if (/^https?:\/\//i.test(text)) return true;
  if (/^www\./i.test(text)) return true;
  return /^[\w-]+(?:\.[\w-]+)+(?::\d+)?(?:\/\S*)?$/i.test(text);
}

function splitNameAndUrl(line: string): { url: string; name: string } {
  const trimmed = line.trim();
  if (isUrlLike(trimmed)) return { url: trimmed, name: '' };

  for (const separator of ['\t', '|', ',']) {
    const index = trimmed.indexOf(separator);
    if (index <= 0) continue;
    const left = trimmed.slice(0, index).trim();
    const right = trimmed.slice(index + separator.length).trim();
    if (!left || !right) continue;
    if (isUrlLike(left) && !isUrlLike(right)) return { url: left, name: right };
    if (!isUrlLike(left) && isUrlLike(right)) return { url: right, name: left };
  }

  const parts = trimmed.split(/\s+/);
  if (parts.length >= 2) {
    const last = parts[parts.length - 1];
    const first = parts[0];
    if (isUrlLike(last)) return { name: parts.slice(0, -1).join(' '), url: last };
    if (isUrlLike(first)) return { url: first, name: parts.slice(1).join(' ') };
  }
  return { url: trimmed, name: '' };
}

/** 解析多行文本：支持纯 URL，或“名称 URL / 名称 | URL / 名称,URL / 名称<TAB>URL” */
export function parseUrlList(text: string): ParsedImportEntry[] {
  const entries: ParsedImportEntry[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const { url, name } = splitNameAndUrl(line);
    entries.push({
      url: normalizeUrl(url) || '',
      name: name.trim(),
      folder: '',
      raw: line,
    });
  }
  return entries;
}

/** 解析 Netscape Bookmark 格式的浏览器书签 HTML，保留最近一级书签文件夹名称 */
export function parseBookmarkHtml(html: string): ParsedImportEntry[] {
  const entries: ParsedImportEntry[] = [];
  const folderStack: string[] = [];
  let pendingFolder = '';
  const tokenPattern =
    /<h3[^>]*>([\s\S]*?)<\/h3>|<dl[^>]*>|<\/dl\s*>|<a\s[^>]*?href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a\s*>/gi;

  let match: RegExpExecArray | null;
  while ((match = tokenPattern.exec(html))) {
    const token = match[0];
    if (/^<h3/i.test(token)) {
      pendingFolder = cleanText(match[1] || '');
    } else if (/^<dl/i.test(token)) {
      folderStack.push(pendingFolder);
      pendingFolder = '';
    } else if (/^<\/dl/i.test(token)) {
      folderStack.pop();
    } else {
      const rawHref = decodeHtmlEntities(match[2] ?? match[3] ?? match[4] ?? '').trim();
      const name = cleanText(match[5] || '');
      const folder = [...folderStack].reverse().find(Boolean) || '';
      entries.push({
        url: normalizeUrl(rawHref) || '',
        name,
        folder,
        raw: rawHref,
      });
    }
  }
  return entries;
}

/** 规范化去重键：忽略协议、www 前缀、默认端口、末尾斜杠与 hash */
export function getImportUrlKey(raw: string): string | null {
  const normalized = normalizeUrl(raw);
  if (!normalized) return null;
  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname.replace(/\/+$/, '');
    return `${host}${path}${parsed.search}`;
  } catch {
    return null;
  }
}

export function buildImportPreview(entries: ParsedImportEntry[], existingWebsites: Website[]): ImportPreview {
  const existingKeys = new Set<string>();
  for (const website of existingWebsites) {
    const key = getImportUrlKey(website.url);
    if (key) existingKeys.add(key);
  }

  const batchKeys = new Set<string>();
  const previewEntries: ImportPreviewEntry[] = entries.map((entry) => {
    const key = entry.url ? getImportUrlKey(entry.url) : null;
    if (!key) return { ...entry, status: 'invalid' };
    if (existingKeys.has(key)) return { ...entry, status: 'duplicate-existing' };
    if (batchKeys.has(key)) return { ...entry, status: 'duplicate-batch' };
    batchKeys.add(key);
    return { ...entry, status: 'ready' };
  });

  const counts: ImportPreviewCounts = {
    total: previewEntries.length,
    ready: previewEntries.filter((entry) => entry.status === 'ready').length,
    duplicateExisting: previewEntries.filter((entry) => entry.status === 'duplicate-existing').length,
    duplicateBatch: previewEntries.filter((entry) => entry.status === 'duplicate-batch').length,
    invalid: previewEntries.filter((entry) => entry.status === 'invalid').length,
  };

  return { entries: previewEntries, counts };
}
