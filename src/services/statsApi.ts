import { IS_LOCAL_DEV } from '../constants';
import type { VisitRecord } from '../types';

/**
 * 全局访问统计后端对接层。
 *
 * 仅在部署构建（非 DEV）且配置了 VITE_STATS_API_URL 时启用，接口约定：
 *
 * 1. POST `${BASE}/visit`
 *    请求体：{ id, websiteId, visitedAt }（即 VisitRecord；v2 起不再携带 pageId/categoryId）
 *    响应体（可选返回权威计数）：
 *    { visitCount: number, lastVisitedAt: number }
 *
 * 2. GET `${BASE}/stats`（可选 `?limit=1..5000` 限制返回记录数）
 *    响应体：
 *    {
 *      websites: { [websiteId]: { visitCount: number, lastVisitedAt: number | null } },
 *      records: Array<{ id?: string, websiteId: string, visitedAt: number }>
 *    }
 *    records 应保留客户端上报的 id，便于前端去重；建议只返回最近的 N 条（最多 5000 条）。
 *    边缘函数会在单个实例内缓存聚合结果 15 秒，新访问上报会立即失效缓存。
 *
 * 上报失败会自动进入本地重试队列（localStorage），在后续同步或网络恢复时补发；同一 id 由后端幂等去重。
 */

const rawBase = (import.meta.env.VITE_STATS_API_URL || '').trim().replace(/\/+$/, '');

export const isGlobalStatsEnabled = !IS_LOCAL_DEV && Boolean(rawBase);

const PENDING_STORAGE_KEY = 'ai-toy:stats-pending:v1';
const MAX_PENDING_VISITS = 100;
const REPORT_TIMEOUT_MS = 8000;

/**
 * 生成全局唯一的上报记录 ID。
 * 本地访问记录使用顺序 ID（visit_001…），不同访客会生成相同序号；
 * 上报到全局统计时必须使用包含站点、时间与随机后缀的唯一 ID，避免边缘函数按 ID 幂等去重时互相覆盖。
 */
export function createReportVisitId(record: Pick<VisitRecord, 'websiteId' | 'visitedAt'>): string {
  const suffix = Math.random().toString(36).slice(2, 10).padEnd(6, '0');
  return `visit_${record.websiteId}_${record.visitedAt}_${suffix}`;
}

export function toReportVisitRecord(record: VisitRecord): VisitRecord {
  return { ...record, id: createReportVisitId(record) };
}

export interface GlobalWebsiteStat {
  visitCount: number;
  lastVisitedAt: number | null;
}

export interface GlobalVisitRecord {
  id?: string;
  websiteId: string;
  visitedAt: number;
}

export interface GlobalStatsSnapshot {
  websites: Record<string, GlobalWebsiteStat>;
  records: GlobalVisitRecord[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeSnapshot(raw: unknown): GlobalStatsSnapshot {
  const websites: Record<string, GlobalWebsiteStat> = {};
  const records: GlobalVisitRecord[] = [];
  if (!isRecord(raw)) return { websites, records };

  if (isRecord(raw.websites)) {
    for (const [id, value] of Object.entries(raw.websites)) {
      if (!isRecord(value) || typeof value.visitCount !== 'number' || !Number.isFinite(value.visitCount)) continue;
      websites[id] = {
        visitCount: Math.max(0, Math.floor(value.visitCount)),
        lastVisitedAt:
          typeof value.lastVisitedAt === 'number' && Number.isFinite(value.lastVisitedAt)
            ? value.lastVisitedAt
            : null,
      };
    }
  }

  if (Array.isArray(raw.records)) {
    for (const item of raw.records) {
      if (!isRecord(item) || typeof item.websiteId !== 'string' || typeof item.visitedAt !== 'number' || !Number.isFinite(item.visitedAt)) {
        continue;
      }
      records.push({
        id: typeof item.id === 'string' ? item.id : undefined,
        websiteId: item.websiteId,
        visitedAt: item.visitedAt,
      });
    }
  }

  return { websites, records };
}

function isPendingRecord(value: unknown): value is VisitRecord {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    Boolean(value.id) &&
    typeof value.websiteId === 'string' &&
    Boolean(value.websiteId) &&
    typeof value.visitedAt === 'number' &&
    Number.isFinite(value.visitedAt)
  );
}

function readPendingVisits(): VisitRecord[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PENDING_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isPendingRecord).slice(-MAX_PENDING_VISITS);
  } catch {
    return [];
  }
}

function writePendingVisits(records: VisitRecord[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (!records.length) {
      localStorage.removeItem(PENDING_STORAGE_KEY);
    } else {
      localStorage.setItem(PENDING_STORAGE_KEY, JSON.stringify(records.slice(-MAX_PENDING_VISITS)));
    }
  } catch {
    // 本地存储不可用时忽略队列持久化，不影响正常访问
  }
}

function enqueuePendingVisit(record: VisitRecord): void {
  const pending = readPendingVisits().filter((item) => item.id !== record.id);
  pending.push(record);
  writePendingVisits(pending);
}

async function postVisit(record: VisitRecord): Promise<GlobalWebsiteStat> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REPORT_TIMEOUT_MS);
  try {
    const response = await fetch(`${rawBase}/visit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
      signal: controller.signal,
      keepalive: true,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body: unknown = await response.json().catch(() => null);
    if (!isRecord(body) || typeof body.visitCount !== 'number' || !Number.isFinite(body.visitCount)) {
      throw new Error('响应数据格式无效');
    }
    return {
      visitCount: Math.max(0, Math.floor(body.visitCount)),
      lastVisitedAt:
        typeof body.lastVisitedAt === 'number' && Number.isFinite(body.lastVisitedAt)
          ? body.lastVisitedAt
          : record.visitedAt,
    };
  } finally {
    clearTimeout(timer);
  }
}

let flushingPromise: Promise<void> | null = null;

export async function reportVisit(record: VisitRecord): Promise<GlobalWebsiteStat | null> {
  if (!isGlobalStatsEnabled) return null;
  try {
    return await postVisit(record);
  } catch (error) {
    enqueuePendingVisit(record);
    console.warn('[AI-Toy] 全局访问上报失败，已加入重试队列', error);
    return null;
  }
}

/** 补发本地队列中未成功上报的访问记录；网络仍不可用时保留剩余队列等待下次重试 */
export function flushPendingVisits(): Promise<void> {
  if (!isGlobalStatsEnabled) return Promise.resolve();
  if (flushingPromise) return flushingPromise;
  const task = (async () => {
    const pending = readPendingVisits();
    if (!pending.length) return;
    const deliveredIds = new Set<string>();
    for (const record of pending) {
      try {
        await postVisit(record);
        deliveredIds.add(record.id);
      } catch {
        break;
      }
    }
    if (deliveredIds.size) {
      writePendingVisits(readPendingVisits().filter((item) => !deliveredIds.has(item.id)));
    }
  })().finally(() => {
    flushingPromise = null;
  });
  flushingPromise = task;
  return task;
}

export async function fetchGlobalStats(): Promise<GlobalStatsSnapshot | null> {
  if (!isGlobalStatsEnabled) return null;
  try {
    const response = await fetch(`${rawBase}/stats`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body: unknown = await response.json();
    return normalizeSnapshot(body);
  } catch (error) {
    console.warn('[AI-Toy] 全局访问统计拉取失败', error);
    return null;
  }
}

if (typeof window !== 'undefined' && isGlobalStatsEnabled) {
  window.addEventListener('online', () => {
    void flushPendingVisits();
  });
}
