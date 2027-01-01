import type {
  AppData,
  Category,
  DashboardLayout,
  DashboardModuleKey,
  DensityMode,
  Page,
  ThemeMode,
  UserSettings,
  VisitRecord,
  Website,
} from '../shared/workspaceSchema.mjs';

export type {
  AppData,
  Category,
  DashboardLayout,
  DashboardModuleKey,
  DensityMode,
  Page,
  ThemeMode,
  UserSettings,
  VisitRecord,
  Website,
};

export type PageInput = Pick<Page, 'name' | 'icon' | 'description' | 'color'>;
export type CategoryInput = Pick<Category, 'name' | 'pageId' | 'description' | 'color'>;
export type WebsiteInput = Pick<
  Website,
  'name' | 'url' | 'icon' | 'description' | 'pageId' | 'categoryId' | 'githubUrl' | 'vendor'
> &
  Partial<Pick<Website, 'favorite' | 'pinned' | 'tags'>>;

export type CategoryDeleteStrategy =
  | { mode: 'move'; targetCategoryId: string }
  | { mode: 'delete' };

export interface SiteMetadata {
  title: string;
  description: string;
  favicon: string;
  source: 'server' | 'html' | 'probe' | 'fallback';
}
