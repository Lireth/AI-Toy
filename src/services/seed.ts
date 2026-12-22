import type { AppData, Category, DashboardLayout, Page, UserSettings, Website } from '../types';
import { COLOR_PRESETS, DATA_VERSION, DASHBOARD_MODULE_META } from '../constants';
import { createId } from '../utils';

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'light',
  accentColor: '#FFE15A',
  sidebarCollapsed: false,
  density: 'comfortable',
  nickname: '数字收藏家',
  avatarEmoji: '🦊',
};

export const DEFAULT_DASHBOARD_LAYOUT: DashboardLayout = {
  modules: DASHBOARD_MODULE_META.map((item) => ({ id: item.id, visible: true })),
};

interface SeedSite {
  name: string;
  url: string;
  description: string;
  categoryIndex: number;
  isFavorite?: boolean;
  isPinned?: boolean;
}

export function createInitialData(includeDemo = true): AppData {
  const now = Date.now();
  const pages: Page[] = [
    { id: 'page_novel', name: '小说', icon: 'BookOpen', description: '从网文连载到经典出版，随时坠入另一个世界。', color: '#FFE15A', order: 0, createdAt: now },
    { id: 'page_music', name: '音乐', icon: 'Music', description: '流媒体、无损下载与创作工具的声音据点。', color: '#FF746C', order: 1, createdAt: now },
    { id: 'page_image', name: '图像', icon: 'Image', description: '灵感图库、AI 绘图与设计素材的视觉仓库。', color: '#5478F5', order: 2, createdAt: now },
    { id: 'page_video', name: '视频', icon: 'Film', description: '影视平台、独立短片与视频创作灵感来源。', color: '#A8DDB5', order: 3, createdAt: now },
  ];

  const categoryDefs = [
    ['网络文学', '连载与原创文学平台', '#FFE15A'],
    ['出版小说', '经典著作与电子书库', '#FFA94D'],
    ['小说阅读工具', '阅读器与辅助工具', '#A8DDB5'],
    ['音乐平台', '正版流媒体音乐服务', '#FF746C'],
    ['音乐下载', '高品质音频资源站', '#FFA94D'],
    ['音乐创作', '编曲、合成与音频工具', '#C4A7FF'],
    ['AI 绘图', '人工智能图像生成', '#C4A7FF'],
    ['摄影图库', '高质量免费摄影作品', '#5478F5'],
    ['设计素材', '配色、字体与 UI 素材', '#FF746C'],
    ['视频平台', '综合视频与弹幕社区', '#A8DDB5'],
    ['影视资源', '电影、剧集与纪录片', '#FF746C'],
    ['视频创作', '剪辑、特效与素材工具', '#5478F5'],
  ] as const;

  const categories: Category[] = categoryDefs.map(([name, description, color], index) => ({
    id: `cat_${index + 1}`,
    pageId: pages[Math.floor(index / 3)].id,
    name,
    description,
    color,
    order: index % 3,
    createdAt: now - (categoryDefs.length - index) * 60_000,
  }));

  const siteDefs: Array<{ categoryIndex: number; items: SeedSite[] }> = [
    { categoryIndex: 0, items: [
      { name: '起点中文网', url: 'https://www.qidian.com/', description: '国内领先的原创网络文学平台，海量精品连载。', categoryIndex: 0, isFavorite: true, isPinned: true },
      { name: '番茄小说', url: 'https://fanqienovel.com/', description: '免费正版小说阅读平台，覆盖都市、玄幻等多种类型。', categoryIndex: 0, isPinned: true },
      { name: '晋江文学城', url: 'https://www.jjwxc.net/', description: '女性向原创文学网站，风格多元的耽美与言情小说。', categoryIndex: 0 },
    ] },
    { categoryIndex: 1, items: [
      { name: '微信读书', url: 'https://weread.qq.com/', description: '正版图书阅读与社交书评平台，支持网页端阅读。', categoryIndex: 1, isFavorite: true, isPinned: true },
      { name: 'Project Gutenberg', url: 'https://www.gutenberg.org/', description: '超过七万本公版英文经典电子书免费下载。', categoryIndex: 1 },
      { name: '豆瓣读书', url: 'https://book.douban.com/', description: '查书评、看榜单，发现下一本值得读的好书。', categoryIndex: 1, isFavorite: true },
    ] },
    { categoryIndex: 2, items: [
      { name: 'Koodo Reader', url: 'https://www.koodoreader.com/zh', description: '开源免费的跨平台电子书阅读器，支持多种格式。', categoryIndex: 2 },
    ] },
    { categoryIndex: 3, items: [
      { name: '网易云音乐', url: 'https://music.163.com/', description: '歌单、乐评与独立音乐人的社区型音乐平台。', categoryIndex: 3, isFavorite: true, isPinned: true },
      { name: 'QQ 音乐', url: 'https://y.qq.com/', description: '腾讯旗下正版在线音乐流媒体服务平台。', categoryIndex: 3 },
      { name: 'Spotify', url: 'https://open.spotify.com/', description: '全球流行音乐流媒体与个性化推荐电台。', categoryIndex: 3, isFavorite: true },
    ] },
    { categoryIndex: 4, items: [
      { name: 'Free Music Archive', url: 'https://freemusicarchive.org/', description: '策展人精选的独立与 Creative Commons 音乐库。', categoryIndex: 4 },
      { name: 'Jamendo', url: 'https://www.jamendo.com/', description: '独立艺术家作品分享与免费下载平台。', categoryIndex: 4 },
    ] },
    { categoryIndex: 5, items: [
      { name: 'Suno', url: 'https://suno.com/', description: '用一段文字提示生成完整歌曲的 AI 音乐工具。', categoryIndex: 5, isPinned: true },
      { name: 'BandLab', url: 'https://www.bandlab.com/', description: '浏览器里直接使用的在线协作数字音频工作站。', categoryIndex: 5 },
    ] },
    { categoryIndex: 6, items: [
      { name: 'Midjourney', url: 'https://www.midjourney.com/', description: '极具艺术表现力的 AI 图像生成平台。', categoryIndex: 6, isFavorite: true, isPinned: true },
      { name: 'Civitai', url: 'https://civitai.com/', description: 'AI 绘图模型分享社区，提供丰富 Checkpoint 与 LoRA。', categoryIndex: 6 },
      { name: '即梦 AI', url: 'https://jimeng.jianying.com/', description: '字节跳动推出的中文 AI 绘画与视频创作平台。', categoryIndex: 6 },
    ] },
    { categoryIndex: 7, items: [
      { name: 'Unsplash', url: 'https://unsplash.com/', description: '免费可商用的高分辨率摄影作品图库。', categoryIndex: 7, isFavorite: true, isPinned: true },
      { name: 'Pexels', url: 'https://www.pexels.com/zh-cn/', description: '才华横溢的摄影师分享的免费照片与视频素材。', categoryIndex: 7 },
    ] },
    { categoryIndex: 8, items: [
      { name: 'Coolors', url: 'https://coolors.co/', description: '敲一下空格就能生成漂亮配色方案的调色工具。', categoryIndex: 8, isFavorite: true },
      { name: 'Google Fonts', url: 'https://fonts.google.com/', description: '开放源代码字体目录，支持在线预览与嵌入。', categoryIndex: 8 },
      { name: '花瓣网', url: 'https://huaban.com/', description: '采集与整理设计灵感、插画和平面素材。', categoryIndex: 8 },
    ] },
    { categoryIndex: 9, items: [
      { name: '哔哩哔哩', url: 'https://www.bilibili.com/', description: '弹幕视频社区，动画、游戏、科技与知识内容聚集地。', categoryIndex: 9, isFavorite: true, isPinned: true },
      { name: 'YouTube', url: 'https://www.youtube.com/', description: '全球最大的视频分享与创作平台。', categoryIndex: 9 },
      { name: 'Vimeo', url: 'https://vimeo.com/', description: '高质量独立影像、短片与创作者社区。', categoryIndex: 9, isFavorite: true },
    ] },
    { categoryIndex: 10, items: [
      { name: '豆瓣电影', url: 'https://movie.douban.com/', description: '电影评分、影评与影人资料库。', categoryIndex: 10 },
      { name: '央视网', url: 'https://www.cctv.com/', description: '中央电视台官方网站，新闻与正版节目点播。', categoryIndex: 10 },
    ] },
    { categoryIndex: 11, items: [
      { name: '剪映专业版', url: 'https://www.capcut.cn/', description: '易上手的全能视频剪辑工具与特效素材库。', categoryIndex: 11 },
      { name: 'Mixkit', url: 'https://mixkit.co/', description: '免费视频片段、音乐与音效素材下载。', categoryIndex: 11 },
    ] },
  ];

  const websites: Website[] = [];
  let order = 0;
  for (const group of siteDefs) {
    const category = categories[group.categoryIndex];
    for (const item of group.items) {
      websites.push({
        id: createId('web'),
        name: item.name,
        url: item.url,
        icon: '',
        description: item.description,
        pageId: category.pageId,
        categoryId: category.id,
        isFavorite: Boolean(item.isFavorite),
        isPinned: Boolean(item.isPinned),
        order: order++,
        createdAt: now - (40 - order) * 3_600_000,
        lastVisitedAt: null,
        visitCount: 0,
      });
    }
  }

  return {
    version: DATA_VERSION,
    updatedAt: new Date().toISOString(),
    pages,
    categories,
    websites: includeDemo ? websites : [],
    visitRecords: [],
    settings: { ...DEFAULT_SETTINGS },
    dashboardLayout: { modules: DEFAULT_DASHBOARD_LAYOUT.modules.map((m) => ({ ...m })) },
  };
}

export { COLOR_PRESETS };
