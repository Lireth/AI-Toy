import type { DashboardModuleKey } from './types';

export const IS_LOCAL_DEV = import.meta.env.DEV;
export const DATA_VERSION = 1;
export const STORAGE_KEY = 'ai-toy:workspace:v1';
export const CORRUPT_BACKUP_KEY = 'ai-toy:corrupt-backup';
export const MAX_VISIT_RECORDS = 5000;

export const COLOR_PRESETS = [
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

export const AVATAR_EMOJIS = ['✦', '🦊', '🐼', '🐯', '🐸', '🦉', '🚀', '🎨', '🍋', '🍀', '⚡', '🌊'];

export const DASHBOARD_MODULE_META: { id: DashboardModuleKey; name: string; description: string }[] = [
  { id: 'overview', name: '数据概览', description: '网站、分类与访问次数总览' },
  { id: 'categories', name: '资源分类入口', description: '快速进入各一级页面与分类' },
  { id: 'frequent', name: '常用网站', description: '你标记为常用的网站' },
  { id: 'recent', name: '最近访问', description: '最近打开过的网站' },
  { id: 'favorites', name: '我的收藏', description: '收藏夹中的精选资源' },
  { id: 'added', name: '最近添加', description: '最新收录的网站' },
];
