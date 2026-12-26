import type { AppData, VisitRecord } from '../types';
import { CORRUPT_BACKUP_KEY, IS_LOCAL_DEV, MIGRATION_BACKUP_KEY, STORAGE_KEY, VISIT_RECORDS_KEY } from '../constants';
import { createInitialData } from './seed';
import { applyVisitorPreferences } from './preferences';
import {
  DATA_VERSION,
  isRecord,
  parseExportPayload,
  validateAppData,
} from '../shared/workspaceSchema.mjs';
import workspaceSnapshot from '../data/workspace.json';

export { parseExportPayload, validateAppData };

const DEV_WRITEBACK_ENDPOINT = '/__dev/workspace';
const DEV_WRITEBACK_DELAY = 300;
let devWritebackTimer: ReturnType<typeof setTimeout> | null = null;
let devWritebackPendingData: AppData | null = null;
let devWritebackFailed = false;
let lastSavedVisitsRef: VisitRecord[] | null = null;

function canWriteBackToWorkspace(): boolean {
  return IS_LOCAL_DEV && typeof window !== 'undefined' && typeof fetch === 'function';
}

const DEV_WRITEBACK_TOKEN =
  typeof __AI_TOY_WRITEBACK_TOKEN__ === 'string' ? __AI_TOY_WRITEBACK_TOKEN__ : '';

function postDevWorkspaceWriteback(content: string): void {
  fetch(DEV_WRITEBACK_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-AI-Toy-Token': DEV_WRITEBACK_TOKEN,
    },
    body: content,
    keepalive: true,
  })
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      if (devWritebackFailed) {
        devWritebackFailed = false;
        console.info('[AI-Toy] 已恢复回写 src/data/workspace.json');
      }
    })
    .catch((error: unknown) => {
      if (!devWritebackFailed) {
        devWritebackFailed = true;
        console.warn('[AI-Toy] 回写 src/data/workspace.json 失败，请确认使用 npm run dev 启动', error);
      }
    });
}

export function flushDevWorkspaceWriteback(): void {
  if (devWritebackTimer !== null) {
    clearTimeout(devWritebackTimer);
    devWritebackTimer = null;
  }
  const data = devWritebackPendingData;
  if (!data) return;
  devWritebackPendingData = null;
  postDevWorkspaceWriteback(serializeExport(data));
}

function scheduleDevWorkspaceWriteback(data: AppData): void {
  if (!canWriteBackToWorkspace()) return;
  // 只更新待写数据引用，序列化推迟到真正冲刷时执行，避免每次变更都格式化整份数据
  devWritebackPendingData = data;
  if (devWritebackTimer === null) {
    devWritebackTimer = setTimeout(flushDevWorkspaceWriteback, DEV_WRITEBACK_DELAY);
  }
}

if (typeof window !== 'undefined') {
  // 页面关闭/切走时把尚未冲刷的变更立即写出（keepalive 保证请求在卸载后仍能完成）
  window.addEventListener('pagehide', () => {
    if (devWritebackPendingData) flushDevWorkspaceWriteback();
  });
}

function loadWorkspaceSnapshot(): AppData | null {
  try {
    return parseExportPayload(workspaceSnapshot);
  } catch (error) {
    console.warn('[AI-Toy] 数据快照校验失败，已忽略 workspace.json 快照', error);
    return null;
  }
}

function writeLocalData(data: AppData): void {
  const toSave: AppData = { ...data, updatedAt: new Date().toISOString(), visitRecords: [] };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
  // 访问记录单独分键保存；仅当引用变化或记录键缺失时才重新序列化，避免编辑元数据时重复写大数组
  if (data.visitRecords !== lastSavedVisitsRef || localStorage.getItem(VISIT_RECORDS_KEY) === null) {
    localStorage.setItem(VISIT_RECORDS_KEY, JSON.stringify(data.visitRecords));
    lastSavedVisitsRef = data.visitRecords;
  }
}

export function saveAppData(data: AppData, syncDevFile = true): boolean {
  if (!IS_LOCAL_DEV) return true; // 部署版本为纯展示，运行时变更不持久化
  try {
    writeLocalData(data);
    if (syncDevFile) scheduleDevWorkspaceWriteback(data);
    return true;
  } catch (error) {
    console.error('[AI-Toy] LocalStorage 写入失败', error);
    return false;
  }
}

function readLocalVisitRecords(legacyRecords: unknown): unknown[] {
  const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(VISIT_RECORDS_KEY) : null;
  if (raw !== null) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      console.warn('[AI-Toy] 本地访问记录解析失败，回退到主存储中的记录');
    }
  }
  return Array.isArray(legacyRecords) ? legacyRecords : [];
}

export function loadAppData(): { data: AppData; recoveredFromError: boolean } {
  const snapshot = loadWorkspaceSnapshot();
  if (!IS_LOCAL_DEV) {
    // 部署版本：导航数据只读固化在构建产物中，仅在内存中叠加访客本地展示偏好
    if (snapshot) return { data: applyVisitorPreferences(snapshot), recoveredFromError: false };
    console.warn('[AI-Toy] 部署数据快照校验失败，已回退到初始演示数据');
    return { data: applyVisitorPreferences(createInitialData(true)), recoveredFromError: false };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = snapshot ?? createInitialData(true);
      saveAppData(initial, false);
      return { data: initial, recoveredFromError: false };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) throw new Error('本地数据格式不正确');
    const parsedVersion = typeof parsed.version === 'number' ? parsed.version : null;
    if (parsedVersion !== null && parsedVersion < DATA_VERSION) {
      try {
        localStorage.setItem(
          MIGRATION_BACKUP_KEY,
          JSON.stringify({
            savedAt: new Date().toISOString(),
            version: parsedVersion,
            core: raw,
            visits: localStorage.getItem(VISIT_RECORDS_KEY),
          }),
        );
      } catch {
        console.warn('[AI-Toy] 迁移前备份写入失败，已跳过备份');
      }
    }
    const legacyRecords = parsed.visitRecords;
    const visitRecords = readLocalVisitRecords(legacyRecords);
    const validated = validateAppData({ ...parsed, visitRecords });
    // 本地开发时 workspace.json 可能被 MCP 或手动编辑更新，快照更新则以快照为准并同步回 localStorage
    if (snapshot && snapshot.updatedAt > validated.updatedAt) {
      saveAppData(snapshot, false);
      return { data: snapshot, recoveredFromError: false };
    }
    // 旧版数据把访问记录与元数据存在同一个键中，或数据版本需要迁移时，加载后顺手写回新结构
    if (
      (Array.isArray(legacyRecords) && legacyRecords.length > 0) ||
      (parsedVersion !== null && parsedVersion < DATA_VERSION)
    ) {
      saveAppData(validated, false);
    }
    return { data: validated, recoveredFromError: false };
  } catch (error) {
    console.warn('[AI-Toy] 本地数据读取失败，已使用初始数据并备份原始内容', error);
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) localStorage.setItem(CORRUPT_BACKUP_KEY, raw);
    } catch {
      // 忽略备份写入异常
    }
    const fallback = createInitialData(true);
    saveAppData(fallback, false);
    return { data: fallback, recoveredFromError: true };
  }
}

export function serializeExport(data: AppData): string {
  return JSON.stringify(
    {
      app: 'AI-Toy',
      version: DATA_VERSION,
      exportedAt: new Date().toISOString(),
      data: { ...data, updatedAt: new Date().toISOString() },
    },
    null,
    2,
  );
}
