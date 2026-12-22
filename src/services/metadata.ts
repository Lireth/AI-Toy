import type { SiteMetadata } from '../types';
import { getDomain, getFaviconUrl, titleFromDomain } from '../utils';

function timeoutSignal(parent: AbortSignal | undefined, ms: number): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), ms);
  const onAbort = () => controller.abort();
  parent?.addEventListener('abort', onAbort, { once: true });
  return {
    signal: controller.signal,
    cleanup: () => {
      window.clearTimeout(timer);
      parent?.removeEventListener('abort', onAbort);
    },
  };
}

function resolveAsset(baseUrl: string, href: string): string {
  try {
    return new URL(href, baseUrl).toString();
  } catch {
    return href;
  }
}

function pickMeta(doc: Document, selectors: string[]): string {
  for (const selector of selectors) {
    const el = doc.querySelector(selector);
    const value = el?.getAttribute('content')?.trim();
    if (value) return value;
  }
  return '';
}

async function fetchDirectHtml(url: string, signal: AbortSignal): Promise<Partial<SiteMetadata>> {
  const response = await fetch(url, { signal, mode: 'cors', credentials: 'omit' });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const text = await response.text();
  const doc = new DOMParser().parseFromString(text, 'text/html');
  const title = pickMeta(doc, ['meta[property="og:title"]', 'meta[name="twitter:title"]']) || doc.title.trim();
  const description = pickMeta(doc, ['meta[name="description"]', 'meta[property="og:description"]']);
  const iconEl = doc.querySelector('link[rel~="icon"][href]') || doc.querySelector('link[rel="shortcut icon"][href]');
  const iconHref = iconEl?.getAttribute('href');
  return {
    title: title || undefined,
    description: description || undefined,
    favicon: iconHref ? resolveAsset(url, iconHref) : undefined,
  };
}

async function fetchMicrolink(url: string, signal: AbortSignal): Promise<Partial<SiteMetadata>> {
  const endpoint = `https://api.microlink.io/?url=${encodeURIComponent(url)}`;
  const response = await fetch(endpoint, { signal, mode: 'cors', credentials: 'omit' });
  if (!response.ok) throw new Error('Microlink HTTP ' + response.status);
  const json = (await response.json()) as {
    status?: string;
    data?: {
      title?: string;
      description?: string;
      logo?: { url?: string };
      image?: { url?: string };
    };
  };
  if (json.status !== 'success' || !json.data) throw new Error('元数据服务未返回结果');
  return {
    title: json.data.title?.trim(),
    description: json.data.description?.trim(),
    favicon: json.data.logo?.url || undefined,
  };
}

export async function fetchSiteMetadata(url: string, signal?: AbortSignal): Promise<SiteMetadata> {
  const domain = getDomain(url);
  const fallback: SiteMetadata = {
    title: titleFromDomain(url),
    description: `${domain} 的个人收藏入口`,
    favicon: getFaviconUrl(url),
    domain,
    source: 'fallback',
  };

  const tasks: Promise<SiteMetadata>[] = [
    (async () => {
      const { signal: s, cleanup } = timeoutSignal(signal, 4500);
      try {
        const result = await fetchDirectHtml(url, s);
        if (!result.title && !result.description) throw new Error('未找到元数据');
        return { ...fallback, ...result, title: result.title || fallback.title, description: result.description || fallback.description, source: 'html' as const };
      } finally {
        cleanup();
      }
    })(),
    (async () => {
      const { signal: s, cleanup } = timeoutSignal(signal, 6500);
      try {
        const result = await fetchMicrolink(url, s);
        if (!result.title && !result.description) throw new Error('未找到元数据');
        return { ...fallback, ...result, title: result.title || fallback.title, description: result.description || fallback.description, source: 'microlink' as const };
      } finally {
        cleanup();
      }
    })(),
  ];

  try {
    return await Promise.any(tasks);
  } catch {
    return fallback;
  }
}
