import type { DashboardModuleKey } from './types';
import { DATA_VERSION, MAX_VISIT_RECORDS } from './shared/workspaceSchema.mjs';

export { DATA_VERSION, MAX_VISIT_RECORDS };
export const IS_LOCAL_DEV = import.meta.env.DEV;
export const STORAGE_KEY = 'ai-toy:workspace:v1';
export const VISIT_RECORDS_KEY = 'ai-toy:visits:v1';
export const SNAPSHOT_STORAGE_KEY = 'ai-toy:snapshots:v1';
export const CORRUPT_BACKUP_KEY = 'ai-toy:corrupt-backup';
export const MIGRATION_BACKUP_KEY = 'ai-toy:pre-migration-backup';
export const SEARCH_HISTORY_KEY = 'ai-toy:search-history:v1';
export const VISITOR_PREFERENCES_KEY = 'ai-toy:visitor-preferences:v1';
export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
export const LINK_HEALTH_STALE_MS = 7 * 24 * 60 * 60 * 1000;

export const COLOR_PRESETS = [
  { name: '柔和靛蓝', value: '#6577D8' },
  { name: '柠檬黄', value: '#FFE15A' },
  { name: '宝蓝色', value: '#5478F5' },
  { name: '珊瑚红', value: '#FF746C' },
  { name: '薄荷绿', value: '#A8DDB5' },
  { name: '薰衣草', value: '#C4A7FF' },
  { name: '暖橘色', value: '#FFA94D' },
  { name: '天空蓝', value: '#7DD3FC' },
  { name: '蜜桃粉', value: '#FDA4AF' },
];

export const PAGE_ICON_OPTIONS = [
  { value: 'BookOpen', label: '书籍' },
  { value: 'Music', label: '音乐' },
  { value: 'Image', label: '图像' },
  { value: 'Film', label: '视频' },
  { value: 'Globe', label: '网络' },
  { value: 'Sparkles', label: '灵感' },
  { value: 'Code2', label: '代码' },
  { value: 'Gamepad2', label: '游戏' },
  { value: 'Palette', label: '设计' },
  { value: 'Camera', label: '摄影' },
  { value: 'Headphones', label: '播客' },
  { value: 'Newspaper', label: '资讯' },
  { value: 'ShoppingBag', label: '购物' },
  { value: 'Wrench', label: '工具' },
  { value: 'Rocket', label: '效率' },
  { value: 'Compass', label: '探索' },
  { value: 'Coffee', label: '生活' },
  { value: 'GraduationCap', label: '学习' },
  { value: 'Dumbbell', label: '运动' },
  { value: 'Plane', label: '旅行' },
  { value: 'Wallet', label: '理财' },
  { value: 'Brain', label: 'AI' },
  { value: 'FolderHeart', label: '收藏' },
  { value: 'Layers', label: '其他' },
];

export const DASHBOARD_MODULE_META: { id: DashboardModuleKey; name: string; description: string }[] = [
  { id: 'overview', name: '数据概览', description: '网站、分类与访问次数总览' },
  { id: 'categories', name: '资源分类入口', description: '快速进入各一级页面与分类' },
  { id: 'recent', name: '最近访问', description: '最近打开过的网站' },
  { id: 'added', name: '最近添加', description: '最新收录的网站' },
];
