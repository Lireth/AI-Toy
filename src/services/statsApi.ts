import { IS_LOCAL_DEV } from '../constants';
import type { VisitRecord } from '../types';

/**
 * 全局访问统计后端对接层。
 *
 * 仅在部署构建（非 DEV）且配置了 VITE_STATS_API_URL 时启用，接口约定：
 *
 * 1. POST `${BASE}/visit`
 *    请求体：{ id, websiteId, pageId, categoryId, visitedAt }（即 VisitRecord）
 *    响应体（可选返回权威计数）：
 *    { visitCount: number, lastVisitedAt: number }
 *
 * 2. GET `${BASE}/stats`
 *    响应体：
 *    {
 *      websites: { [websiteId]: { visitCount: number, lastVisitedAt: number | null } },
 *      records: Array<{ id?: string, websiteId: string, visitedAt: number }>
 *    }
 *    records 应保留客户端上报的 id，便于前端去重；建议只返回最近的 N 条（最多 5000 条）。
 */

const rawBase = (import.meta.env.VITE_STATS_API_URL || '').trim().replace(/\/+$/, '');

export const isGlobalStatsEnabled = !IS_LOCAL_DEV && Boolean(rawBase);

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

export async function reportVisit(record: VisitRecord): Promise<GlobalWebsiteStat | null> {
  if (!isGlobalStatsEnabled) return null;
  try {
    const response = await fetch(`${rawBase}/visit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body: unknown = await response.json().catch(() => null);
    if (!isRecord(body) || typeof body.visitCount !== 'number' || !Number.isFinite(body.visitCount)) return null;
    return {
      visitCount: Math.max(0, Math.floor(body.visitCount)),
      lastVisitedAt:
        typeof body.lastVisitedAt === 'number' && Number.isFinite(body.lastVisitedAt)
          ? body.lastVisitedAt
          : record.visitedAt,
    };
  } catch (error) {
    console.warn('[AI-Toy] 全局访问上报失败', error);
    return null;
  }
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
