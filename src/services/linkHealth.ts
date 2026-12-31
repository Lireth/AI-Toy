import type { Website } from '../types';
import { LINK_HEALTH_STALE_MS } from '../constants';

const LINK_CHECK_ENDPOINT = '/api/link-check';
const LINK_CHECK_TIMEOUT_MS = 12000;

export interface LinkCheckResult {
  ok: boolean;
  statusCode: number | null;
  finalUrl: string;
  checkedAt: number;
  error?: string;
}

export interface LinkCheckSummary {
  total: number;
  ok: number;
  broken: number;
  results: Record<string, LinkCheckResult>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function checkWebsiteLink(url: string, signal?: AbortSignal): Promise<LinkCheckResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LINK_CHECK_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const checkedAt = Date.now();
  try {
    const response = await fetch(`${LINK_CHECK_ENDPOINT}?url=${encodeURIComponent(url)}`, {
      signal: controller.signal,
      credentials: 'omit',
      cache: 'no-store',
    });
    const payload: unknown = await response.json().catch(() => null);
    if (response.ok && isRecord(payload)) {
      const statusCode =
        typeof payload.statusCode === 'number' && Number.isFinite(payload.statusCode)
          ? Math.floor(payload.statusCode)
          : null;
      const finalUrl = typeof payload.finalUrl === 'string' ? payload.finalUrl : '';
      const ok =
        typeof payload.ok === 'boolean'
          ? payload.ok
          : statusCode !== null && statusCode >= 200 && statusCode < 400;
      return { ok, statusCode, finalUrl, checkedAt };
    }
    if (isRecord(payload) && typeof payload.error === 'string') {
      const error =
        payload.error === 'INVALID_URL'
          ? 'URL 无效'
          : payload.error === 'CHECK_FAILED'
            ? '无法访问'
            : payload.error;
      return { ok: false, statusCode: null, finalUrl: '', checkedAt, error };
    }
    return { ok: false, statusCode: null, finalUrl: '', checkedAt, error: `HTTP ${response.status}` };
  } catch (error) {
    return {
      ok: false,
      statusCode: null,
      finalUrl: '',
      checkedAt: Date.now(),
      error: error instanceof Error && error.name === 'AbortError' ? '检测超时' : '检测请求失败',
    };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export interface LinkCheckOptions {
  concurrency?: number;
  onResult?: (websiteId: string, result: LinkCheckResult) => void;
  onProgress?: (done: number, total: number) => void;
}

export async function checkWebsitesLinks(
  websites: Website[],
  options: LinkCheckOptions = {},
): Promise<LinkCheckSummary> {
  const { concurrency = 4, onResult, onProgress } = options;
  const queue = [...websites];
  const summary: LinkCheckSummary = { total: queue.length, ok: 0, broken: 0, results: {} };
  let done = 0;

  const runOne = async (website: Website) => {
    const result = await checkWebsiteLink(website.url);
    summary.results[website.id] = result;
    if (result.ok) summary.ok += 1;
    else summary.broken += 1;
    onResult?.(website.id, result);
    done += 1;
    onProgress?.(done, queue.length);
  };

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

const BLOCKED_STATUS_CODES = new Set([401, 403, 429]);

export function healthFromResult(result: LinkCheckResult): Pick<
  Website,
  'healthStatus' | 'healthStatusCode' | 'healthCheckedAt' | 'healthFinalUrl'
> {
  const blocked = !result.ok && result.statusCode !== null && BLOCKED_STATUS_CODES.has(result.statusCode);
  return {
    healthStatus: result.ok ? 'ok' : blocked ? 'unknown' : 'broken',
    healthStatusCode: result.statusCode,
    healthCheckedAt: result.checkedAt,
    healthFinalUrl: result.ok && result.finalUrl ? result.finalUrl : '',
  };
}

/** 从未检测或检测时间超过阈值（默认 7 天）的链接视为需要重新巡检 */
export function isHealthStale(
  website: Pick<Website, 'healthCheckedAt'>,
  now: number = Date.now(),
  staleMs: number = LINK_HEALTH_STALE_MS,
): boolean {
  return !website.healthCheckedAt || now - website.healthCheckedAt > staleMs;
}

export function getStaleHealthTargets(
  websites: Website[],
  now: number = Date.now(),
  staleMs: number = LINK_HEALTH_STALE_MS,
): Website[] {
  return websites.filter((website) => isHealthStale(website, now, staleMs));
}
