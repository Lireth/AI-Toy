export type ThemeMode = 'light' | 'dark';
export type DensityMode = 'comfortable' | 'compact';

export type DashboardModuleKey =
  | 'overview'
  | 'categories'
  | 'frequent'
  | 'recent'
  | 'favorites'
  | 'added';

export interface Page {
  id: string;
  name: string;
  icon: string;
  description: string;
  color: string;
  order: number;
  createdAt: number;
}

export interface Category {
  id: string;
  pageId: string;
  name: string;
  description: string;
  color: string;
  order: number;
  createdAt: number;
}

export interface Website {
  id: string;
  name: string;
  url: string;
  icon: string;
  description: string;
  pageId: string;
  categoryId: string;
  isFavorite: boolean;
  isPinned: boolean;
  order: number;
  createdAt: number;
  lastVisitedAt: number | null;
  visitCount: number;
}

export interface VisitRecord {
  id: string;
  websiteId: string;
  pageId: string;
  categoryId: string;
  visitedAt: number;
}

export interface UserSettings {
  theme: ThemeMode;
  accentColor: string;
  sidebarCollapsed: boolean;
  density: DensityMode;
  nickname: string;
  avatarEmoji: string;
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

export type PageInput = Pick<Page, 'name' | 'icon' | 'description' | 'color'>;
export type CategoryInput = Pick<Category, 'name' | 'pageId' | 'description' | 'color'>;
export type WebsiteInput = Pick<
  Website,
  'name' | 'url' | 'icon' | 'description' | 'pageId' | 'categoryId' | 'isFavorite' | 'isPinned'
>;

export type CategoryDeleteStrategy =
  | { mode: 'move'; targetCategoryId: string }
  | { mode: 'delete' };

export interface SiteMetadata {
  title: string;
  description: string;
  favicon: string;
  domain: string;
  source: 'html' | 'microlink' | 'fallback';
}
