import type {
  AppData,
  Category,
  DashboardLayout,
  DashboardModuleItem,
  DashboardModuleKey,
  DensityMode,
  ExportEnvelope,
  Page,
  ThemeMode,
  UserSettings,
  VisitRecord,
  Website,
  WebsiteHealthStatus,
} from '../shared/workspaceSchema.mjs';

export type {
  AppData,
  Category,
  DashboardLayout,
  DashboardModuleItem,
  DashboardModuleKey,
  DensityMode,
  ExportEnvelope,
  Page,
  ThemeMode,
  UserSettings,
  VisitRecord,
  Website,
  WebsiteHealthStatus,
};

export type PageInput = Pick<Page, 'name' | 'icon' | 'description' | 'color'>;
export type CategoryInput = Pick<Category, 'name' | 'pageId' | 'description' | 'color'>;
export type WebsiteInput = Pick<
  Website,
  'name' | 'url' | 'icon' | 'description' | 'pageId' | 'categoryId' | 'githubUrl'
> &
  Partial<Pick<Website, 'favorite' | 'pinned' | 'tags'>>;

export type CategoryDeleteStrategy =
  | { mode: 'move'; targetCategoryId: string }
  | { mode: 'delete' };

export interface SiteMetadata {
  title: string;
  description: string;
  favicon: string;
  domain: string;
  source: 'server' | 'html' | 'probe' | 'fallback';
}
