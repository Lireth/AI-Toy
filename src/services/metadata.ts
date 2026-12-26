import type { SiteMetadata, Website } from '../types';
import { getDomain, getFaviconUrl } from '../utils';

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

function parseHtmlMetadata(text: string, baseUrl: string): Partial<SiteMetadata> {
  const doc = new DOMParser().parseFromString(text, 'text/html');
  const title = pickMeta(doc, ['meta[property="og:title"]', 'meta[name="twitter:title"]']) || doc.title.trim();
  const description = pickMeta(doc, ['meta[name="description"]', 'meta[property="og:description"]']);
  const iconEl =
    doc.querySelector('link[rel="apple-touch-icon"][href]') ||
    doc.querySelector('link[rel~="icon"][href]') ||
    doc.querySelector('link[rel="shortcut icon"][href]');
  const iconHref = iconEl?.getAttribute('href');
  return {
    title: title || undefined,
    description: description || undefined,
    favicon: iconHref ? resolveAsset(baseUrl, iconHref) : undefined,
  };
}

async function fetchDirectHtml(url: string, signal: AbortSignal): Promise<Partial<SiteMetadata>> {
  const response = await fetch(url, { signal, mode: 'cors', credentials: 'omit' });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return parseHtmlMetadata(await response.text(), url);
}

/** 免费公共 CORS 代理：绕过目标站点的跨域限制读取 HTML，任一代理成功即返回 */
const PROXY_HTML_ENDPOINTS = [
  (target: string) => `https://api.allorigins.win/raw?url=${encodeURIComponent(target)}`,
  (target: string) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(target)}`,
];

async function fetchProxiedHtml(url: string, signal: AbortSignal): Promise<Partial<SiteMetadata>> {
  let lastError: unknown = new Error('无可用代理');
  for (const build of PROXY_HTML_ENDPOINTS) {
    if (signal.aborted) throw new Error('已取消');
    try {
      const response = await fetch(build(url), { signal, mode: 'cors', credentials: 'omit' });
      if (!response.ok) throw new Error('代理 HTTP ' + response.status);
      const parsed = parseHtmlMetadata(await response.text(), url);
      if (parsed.favicon || parsed.title) return parsed;
      throw new Error('代理返回页面中未找到元数据');
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

/** 用 <img> 探测常见图标路径（图片元素不受 CORS 限制），按清晰度优先顺序逐个尝试 */
function probeImage(url: string, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const timer = window.setTimeout(() => {
      img.src = '';
      reject(new Error('探测超时'));
    }, timeoutMs);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(url);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error('图标不存在'));
    };
    img.referrerPolicy = 'no-referrer';
    img.src = url;
  });
}

const LOGO_PROBE_TIMEOUT = 6000;

async function probeSiteLogo(url: string, signal?: AbortSignal): Promise<Partial<SiteMetadata>> {
  let origin: string;
  let domain: string;
  try {
    const parsed = new URL(url);
    origin = parsed.origin;
    domain = parsed.hostname;
  } catch {
    throw new Error('URL 无效');
  }
  const candidates = [
    `${origin}/apple-touch-icon.png`,
    `${origin}/apple-touch-icon-precomposed.png`,
    `${origin}/favicon.ico`,
    `https://unavatar.io/${domain}?fallback=false`,
  ];
  for (const candidate of candidates) {
    if (signal?.aborted) throw new Error('已取消');
    try {
      const found = await probeImage(candidate, LOGO_PROBE_TIMEOUT);
      return { favicon: found };
    } catch {
      // 尝试下一个候选路径
    }
  }
  throw new Error('未找到站点图标');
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
  // 抓取失败时只保留可用的图标兜底，标题与描述留空，由调用方决定默认值
  const fallback: SiteMetadata = {
    title: '',
    description: '',
    favicon: getFaviconUrl(url),
    domain,
    source: 'fallback',
  };

  const tasks: Promise<SiteMetadata>[] = [
    (async () => {
      const { signal: s, cleanup } = timeoutSignal(signal, 4500);
      try {
        const result = await fetchDirectHtml(url, s);
        if (!result.title && !result.description && !result.favicon) throw new Error('未找到元数据');
        return { ...fallback, ...result, title: result.title || '', description: result.description || '', favicon: result.favicon || fallback.favicon, source: 'html' as const };
      } finally {
        cleanup();
      }
    })(),
    (async () => {
      const { signal: s, cleanup } = timeoutSignal(signal, 6500);
      try {
        const result = await fetchMicrolink(url, s);
        if (!result.title && !result.description && !result.favicon) throw new Error('未找到元数据');
        return { ...fallback, ...result, title: result.title || '', description: result.description || '', favicon: result.favicon || fallback.favicon, source: 'microlink' as const };
      } finally {
        cleanup();
      }
    })(),
    (async () => {
      const { signal: s, cleanup } = timeoutSignal(signal, 12000);
      try {
        const result = await fetchProxiedHtml(url, s);
        return { ...fallback, ...result, title: result.title || '', description: result.description || '', favicon: result.favicon || fallback.favicon, source: 'proxy' as const };
      } finally {
        cleanup();
      }
    })(),
    (async () => {
      const { signal: s, cleanup } = timeoutSignal(signal, LOGO_PROBE_TIMEOUT * 4 + 1000);
      try {
        const result = await probeSiteLogo(url, s);
        return { ...fallback, ...result, source: 'probe' as const };
      } finally {
        cleanup();
      }
    })(),
  ];

  try {
    const first = await Promise.any(tasks);
    if (first.title || first.description) return first;

    // 最快的结果（如纯图标探测）缺少文字信息时，继续等待带标题/描述的来源一小段时间
    const enriched = await Promise.race([
      new Promise<SiteMetadata | null>((resolve) => {
        let settled = false;
        for (const task of tasks) {
          task
            .then((meta) => {
              if (!settled && (meta.title || meta.description)) {
                settled = true;
                resolve(meta);
              }
            })
            .catch(() => {});
        }
        window.setTimeout(() => {
          if (!settled) resolve(null);
        }, 10000);
      }),
    ]);
    return enriched || first;
  } catch {
    return fallback;
  }
}

export interface LogoFetchSummary {
  total: number;
  updated: number;
  failed: number;
}

/** 批量为网站抓取 Logo 并通过 onUpdate 回调持久化，抓取失败的站点保留空 icon 由运行时兜底 */
export async function fetchWebsitesLogos(
  websites: Website[],
  options: {
    overwrite?: boolean;
    concurrency?: number;
    onUpdate: (id: string, icon: string) => void;
    onProgress?: (done: number, total: number) => void;
  },
): Promise<LogoFetchSummary> {
  const { overwrite = false, concurrency = 4, onUpdate, onProgress } = options;
  const queue = overwrite ? [...websites] : websites.filter((w) => !w.icon.trim());
  const summary: LogoFetchSummary = { total: queue.length, updated: 0, failed: 0 };
  let done = 0;

  async function runOne(website: Website): Promise<void> {
    try {
      const result = await fetchSiteMetadata(website.url);
      if (result.source !== 'fallback' && result.favicon && /^https?:\/\//i.test(result.favicon)) {
        onUpdate(website.id, result.favicon);
        summary.updated += 1;
      } else {
        summary.failed += 1;
      }
    } catch {
      summary.failed += 1;
    } finally {
      done += 1;
      onProgress?.(done, queue.length);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (queue.length) {
      const next = queue.shift();
      if (!next) break;
      await runOne(next);
    }
  });
  await Promise.all(workers);
  return summary;
}
