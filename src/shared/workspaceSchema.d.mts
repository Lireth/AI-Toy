export type ThemeMode = 'light' | 'dark' | 'system';
export type DensityMode = 'comfortable' | 'compact';
export type DashboardModuleKey = 'overview' | 'categories' | 'recent' | 'added';
export type WebsiteHealthStatus = 'unknown' | 'ok' | 'broken';

export interface Page {
  id: string;
  name: string;
  icon: string;
  description: string;
  color: string;
  order: number;
  createdAt: string;
}

export interface Category {
  id: string;
  pageId: string;
  name: string;
  description: string;
  color: string;
  order: number;
  createdAt: string;
}

export interface Website {
  id: string;
  name: string;
  url: string;
  icon: string;
  description: string;
  pageId: string;
  categoryId: string;
  /** 开源项目的 GitHub 仓库地址，空字符串表示非开源 */
  githubUrl: string;
  /** 厂商名称，空字符串表示未标注厂商 */
  vendor: string;
  /** 是否收藏 */
  favorite: boolean;
  /** 是否置顶（在分类内优先展示） */
  pinned: boolean;
  /** 自定义标签，已去重并限制数量 */
  tags: string[];
  order: number;
  createdAt: string;
  lastVisitedAt: number | null;
  visitCount: number;
  healthStatus: WebsiteHealthStatus;
  healthStatusCode: number | null;
  healthCheckedAt: number | null;
  healthFinalUrl: string;
}

export interface VisitRecord {
  id: string;
  websiteId: string;
  visitedAt: number;
}

export interface UserSettings {
  theme: ThemeMode;
  accentColor: string;
  sidebarCollapsed: boolean;
  density: DensityMode;
}

export interface DashboardModuleItem {
  id: DashboardModuleKey;
  visible: boolean;
}

export interface DashboardLayout {
  modules: DashboardModuleItem[];
}

export interface AppData {
  version: number;
  updatedAt: string;
  pages: Page[];
  categories: Category[];
  websites: Website[];
  visitRecords: VisitRecord[];
  settings: UserSettings;
  dashboardLayout: DashboardLayout;
}

export interface ExportEnvelope {
  app: 'AI-Toy';
  version: number;
  exportedAt: string;
  data: AppData;
}

export const DATA_VERSION: number;
export const MAX_VISIT_RECORDS: number;
export const DASHBOARD_MODULE_IDS: readonly DashboardModuleKey[];

export function isRecord(value: unknown): value is Record<string, unknown>;
export function formatDateTime(timestamp?: number): string;
export function isValidDateTimeString(value: string): boolean;
export function createId(prefix: string, existingIds?: Iterable<string>): string;
export function normalizeUrl(raw: string): string | null;
export function getUrlKey(raw: string): string | null;
export function normalizeTags(input: unknown): string[];
export function normalizeVendor(input: unknown): string;
export function migrateAppData(raw: unknown): AppData;
export function validateAppData(raw: unknown): AppData;
export function parseExportPayload(payload: unknown): AppData;
