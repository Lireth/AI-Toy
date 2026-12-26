import type { AppData } from '../types';
import { IS_LOCAL_DEV, SNAPSHOT_STORAGE_KEY } from '../constants';

export const MAX_SNAPSHOTS = 10;
const SNAPSHOT_VERSION = 1;

export type SnapshotReason =
  | 'delete-page'
  | 'delete-category'
  | 'delete-website'
  | 'import'
  | 'reset'
  | 'batch'
  | 'manual';

export interface SnapshotSummary {
  pages: number;
  categories: number;
  websites: number;
}

export interface SnapshotRecord {
  id: string;
  createdAt: number;
  reason: SnapshotReason;
  title: string;
  summary: SnapshotSummary;
  data: AppData;
}

interface SnapshotEnvelope {
  version: number;
  snapshots: SnapshotRecord[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSnapshotRecord(value: unknown): value is SnapshotRecord {
  if (!isRecord(value)) return false;
  if (typeof value.id !== 'string' || !value.id) return false;
  if (typeof value.createdAt !== 'number' || !Number.isFinite(value.createdAt)) return false;
  if (typeof value.reason !== 'string' || typeof value.title !== 'string') return false;
  if (!isRecord(value.summary)) return false;
  const summary = value.summary;
  if (
    typeof summary.pages !== 'number' ||
    typeof summary.categories !== 'number' ||
    typeof summary.websites !== 'number'
  ) {
    return false;
  }
  if (!isRecord(value.data)) return false;
  const data = value.data;
  return Array.isArray(data.pages) && Array.isArray(data.categories) && Array.isArray(data.websites);
}

function writeSnapshots(snapshots: SnapshotRecord[]): boolean {
  if (!IS_LOCAL_DEV || typeof localStorage === 'undefined') return true;
  try {
    if (!snapshots.length) {
      localStorage.removeItem(SNAPSHOT_STORAGE_KEY);
    } else {
      const envelope: SnapshotEnvelope = { version: SNAPSHOT_VERSION, snapshots };
      localStorage.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(envelope));
    }
    return true;
  } catch (error) {
    console.warn('[AI-Toy] 历史快照写入失败', error);
    return false;
  }
}

export function loadSnapshots(): SnapshotRecord[] {
  if (!IS_LOCAL_DEV || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SNAPSHOT_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !Array.isArray(parsed.snapshots)) return [];
    return parsed.snapshots.filter(isSnapshotRecord).slice(-MAX_SNAPSHOTS);
  } catch {
    return [];
  }
}

function sameSnapshotData(a: AppData, b: AppData): boolean {
  const normalize = (data: AppData) => JSON.stringify({ ...data, updatedAt: '', visitRecords: [] });
  return normalize(a) === normalize(b);
}

export function createSnapshotRecord(
  data: AppData,
  reason: SnapshotReason,
  title: string,
  options: { includeVisitRecords?: boolean } = {},
): SnapshotRecord {
  const createdAt = Date.now();
  const snapshotData: AppData = {
    ...data,
    visitRecords: options.includeVisitRecords ? [...data.visitRecords] : [],
  };
  return {
    id: `snap_${createdAt}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt,
    reason,
    title,
    summary: {
      pages: snapshotData.pages.length,
      categories: snapshotData.categories.length,
      websites: snapshotData.websites.length,
    },
    data: snapshotData,
  };
}

export interface AddSnapshotResult {
  ok: boolean;
  snapshots: SnapshotRecord[];
  record: SnapshotRecord | null;
  duplicate: boolean;
}

/** 追加快照并维持环形上限；空间不足时从最旧快照开始淘汰重试 */
export function addSnapshot(current: SnapshotRecord[], record: SnapshotRecord): AddSnapshotResult {
  const latest = current[current.length - 1];
  if (latest && sameSnapshotData(latest.data, record.data)) {
    return { ok: true, snapshots: current, record: latest, duplicate: true };
  }

  let list = [...current, record].slice(-MAX_SNAPSHOTS);
  while (list.length) {
    if (writeSnapshots(list)) {
      return { ok: true, snapshots: list, record, duplicate: false };
    }
    list = list.slice(1);
  }
  return { ok: false, snapshots: current, record: null, duplicate: false };
}
