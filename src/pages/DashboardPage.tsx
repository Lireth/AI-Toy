import {
  ArrowRight,
  BarChart3,
  Clock3,
  FolderTree,
  Globe,
  Heart,
  Layers,
  MousePointerClick,
  Plus,
  Settings2,
  Shuffle,
  Sparkles,
  Star,
  Clock,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { useUiStore } from '../stores/useUiStore';
import { AppIcon } from '../components/ui/AppIcon';
import { SiteIcon } from '../components/ui/SiteIcon';
import { EmptyState } from '../components/ui/EmptyState';
import { SortableWebsiteGrid } from '../components/websites/SortableWebsiteGrid';
import { DASHBOARD_MODULE_META, IS_LOCAL_DEV } from '../constants';
import { cn, formatDate, getContrastText, hexToRgba } from '../utils';
import type { DashboardModuleKey } from '../types';
import { useToast } from '../components/ui/Toast';

export function DashboardPage() {
  const pages = useAppStore((s) => s.data.pages);
  const categories = useAppStore((s) => s.data.categories);
  const websites = useAppStore((s) => s.data.websites);
  const dashboardLayout = useAppStore((s) => s.data.dashboardLayout);
  const settings = useAppStore((s) => s.data.settings);
  const recordVisit = useAppStore((s) => s.recordVisit);
  const openWebsiteModal = useUiStore((s) => s.openWebsiteModal);
  const openPageModal = useUiStore((s) => s.openPageModal);
  const { toast } = useToast();

  const sortedPages = [...pages].sort((a, b) => a.order - b.order);
  const totalVisits = websites.reduce((sum, w) => sum + w.visitCount, 0);
  const frequent = websites.filter((w) => w.isPinned).sort((a, b) => a.order - b.order);
  const favorites = websites.filter((w) => w.isFavorite).sort((a, b) => a.order - b.order);
  const recent = websites.filter((w) => w.lastVisitedAt).sort((a, b) => (b.lastVisitedAt || 0) - (a.lastVisitedAt || 0)).slice(0, 6);
  const added = [...websites].sort((a, b) => b.createdAt - a.createdAt).slice(0, 6);

  const hour = new Date().getHours();
  const greeting = hour < 6 ? '夜深了' : hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好';
  const heroTextColor = getContrastText(settings.accentColor);

  const openRandom = () => {
    if (!websites.length) {
      toast('还没有网站可以探索，先添加一个吧！', 'info');
      return;
    }
    const pick = websites[Math.floor(Math.random() * websites.length)];
    recordVisit(pick.id);
    toast(`带你随机探索：${pick.name}`, 'info');
    window.open(pick.url, '_blank', 'noopener,noreferrer');
  };

  const openPageCategory = (pageId: string, categoryId?: string) => {
    if (categoryId) sessionStorage.setItem('ai-toy:selected-category', categoryId);
    window.location.hash = `#/page/${encodeURIComponent(pageId)}`;
  };

  const sectionHeader = (icon: React.ReactNode, title: string, subtitle: string, action?: React.ReactNode) => (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl border-2 border-line bg-lemon text-[#171717] shadow-hard-sm">{icon}</span>
        <div>
          <h2 className="font-display text-xl font-black tracking-tight text-ink">{title}</h2>
          <p className="text-xs font-medium text-muted">{subtitle}</p>
        </div>
      </div>
      {action}
    </div>
  );

  const renderModule = (key: DashboardModuleKey) => {
    switch (key) {
      case 'overview': {
        const items = [
          { label: '收录网站', value: websites.length, sub: 'TOTAL SITES', color: '#FFE15A', icon: <Globe className="h-5 w-5" /> },
          { label: '一级页面', value: sortedPages.length, sub: 'SPACES', color: '#A8DDB5', icon: <Layers className="h-5 w-5" /> },
          { label: '二级分类', value: categories.length, sub: 'CATEGORIES', color: '#C4A7FF', icon: <FolderTree className="h-5 w-5" /> },
          { label: '累计访问', value: totalVisits, sub: 'TOTAL VISITS', color: '#FF746C', icon: <MousePointerClick className="h-5 w-5" /> },
        ];
        return (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            {items.map((item) => (
              <div key={item.label} className="nb-card flex items-center gap-3 p-4 sm:gap-4 sm:p-5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-[#171717] text-[#171717] shadow-hard-sm sm:h-12 sm:w-12" style={{ backgroundColor: item.color }}>
                  {item.icon}
                </div>
                <div className="min-w-0">
                  <p className="font-display text-2xl font-black leading-none text-ink sm:text-3xl">{item.value}</p>
                  <p className="mt-1.5 truncate text-xs font-extrabold text-ink">{item.label}</p>
                  <p className="hidden font-mono text-[9px] font-bold text-muted sm:block">{item.sub}</p>
                </div>
              </div>
            ))}
          </div>
        );
      }
      case 'categories':
        return (
          <div className="nb-card p-5 sm:p-6">
            {sectionHeader(
              <Layers className="h-5 w-5" />,
              '探索资源空间',
              `${sortedPages.length} 个一级页面 · ${categories.length} 个细分分类`,
              <div className="flex gap-2">
                <button type="button" className="nb-btn text-xs" onClick={() => openPageModal()}><Plus className="h-3.5 w-3.5" />新建页面</button>
              </div>,
            )}
            {sortedPages.length ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {sortedPages.map((page) => {
                  const pageCats = categories.filter((c) => c.pageId === page.id).sort((a, b) => a.order - b.order);
                  const pageSites = websites.filter((w) => w.pageId === page.id);
                  return (
                    <div key={page.id} className="group flex flex-col overflow-hidden rounded-2xl border-2 border-line bg-surface shadow-hard-sm transition hover:-translate-y-1 hover:shadow-hard">
                      <a href={`#/page/${encodeURIComponent(page.id)}`} className="block border-b-2 border-line p-4 transition" style={{ backgroundColor: hexToRgba(page.color, 0.26) }}>
                        <div className="flex items-start justify-between">
                          <span className="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-[#171717] shadow-hard-sm" style={{ backgroundColor: page.color }}>
                            <AppIcon name={page.icon} className="h-6 w-6 text-[#171717]" />
                          </span>
                          <span className="nb-tag bg-surface text-ink">{pageSites.length} SITES</span>
                        </div>
                        <h3 className="mt-3 flex items-center justify-between text-xl font-black text-ink">
                          {page.name}
                          <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
                        </h3>
                        <p className="mt-1 line-clamp-2 min-h-[2rem] text-xs leading-relaxed text-muted">{page.description}</p>
                      </a>
                      <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          {pageCats.slice(0, 4).map((cat) => (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => openPageCategory(page.id, cat.id)}
                              className="rounded-lg border-2 border-line bg-surface px-2 py-1 text-[11px] font-bold text-ink transition hover:bg-lemon hover:text-[#171717]"
                            >
                              {cat.name}
                            </button>
                          ))}
                          {pageCats.length === 0 && <span className="text-[11px] font-medium text-muted">尚未创建二级分类</span>}
                        </div>
                        <div className="flex items-center justify-between text-[11px] font-bold text-muted">
                          <span>{pageCats.length} 个分类</span>
                          <button type="button" className="text-[#5478F5] hover:underline" onClick={() => openPageCategory(page.id)}>进入空间 →</button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState title="还没有资源空间" description="新建一级页面来整理你的小说、音乐、灵感或工具收藏。" action={<button type="button" className="nb-btn-accent" onClick={() => openPageModal()}><Plus className="h-4 w-4" />创建一级页面</button>} />
            )}
          </div>
        );
      case 'frequent':
        return (
          <div className="nb-card p-5 sm:p-6">
            {sectionHeader(<Star className="h-5 w-5" />, '常用网站', '固定在快捷入口的效率工具', undefined)}
            <SortableWebsiteGrid
              websites={frequent.slice(0, 8)}
              emptyState={<EmptyState compact title="还没有标记常用网站" description="点击任意网站卡片下方的图钉图标，即可把它放到这里。" action={IS_LOCAL_DEV ? <button type="button" className="nb-btn" onClick={() => openWebsiteModal()}>添加网站</button> : undefined} />}
            />
          </div>
        );
      case 'recent':
        return (
          <div className="nb-card flex flex-col p-5 sm:p-6">
            {sectionHeader(<Clock3 className="h-5 w-5" />, '最近访问', '通过 AI-Toy 打开过的资源')}
            {recent.length ? (
              <div className="grid gap-3">
                {recent.map((website) => {
                  const page = sortedPages.find((p) => p.id === website.pageId);
                  return (
                    <a
                      key={website.id}
                      href={website.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => recordVisit(website.id)}
                      className="flex items-center gap-3 rounded-xl border-2 border-line bg-surface p-3 transition hover:bg-surfaceAlt hover:shadow-hard-sm"
                    >
                      <SiteIcon name={website.name} url={website.url} icon={website.icon} size="sm" accentColor={page?.color} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-black text-ink">{website.name}</p>
                        <p className="truncate text-xs text-muted">{website.description}</p>
                      </div>
                      <div className="hidden text-right sm:block">
                        <span className="nb-tag" style={{ backgroundColor: page?.color || '#FFE15A', color: '#171717' }}>{page?.name || '网站'}</span>
                        <p className="mt-1 font-mono text-[10px] text-muted">访问 {website.visitCount} 次</p>
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 text-muted" />
                    </a>
                  );
                })}
              </div>
            ) : (
              <EmptyState compact title="暂无访问足迹" description="点击任意网站卡片后，这里会自动记录你的最近访问。" action={<button type="button" className="nb-btn" onClick={openRandom}><Shuffle className="h-4 w-4" />随机打开一个</button>} />
            )}
          </div>
        );
      case 'favorites':
        return (
          <div className="nb-card flex flex-col p-5 sm:p-6">
            {sectionHeader(
              <Heart className="h-5 w-5" />,
              '我的收藏',
              `${favorites.length} 个精选网站`,
              <a href="#/favorites" className="text-xs font-black text-[#5478F5] hover:underline">查看全部 →</a>,
            )}
            {favorites.length ? (
              <div className="grid gap-3">
                {favorites.slice(0, 4).map((website) => {
                  const page = sortedPages.find((p) => p.id === website.pageId);
                  return (
                    <a
                      key={website.id}
                      href={website.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => recordVisit(website.id)}
                      className="flex items-center gap-2.5 rounded-xl border-2 border-line bg-surface p-2.5 transition hover:-translate-y-0.5 hover:shadow-hard-sm"
                    >
                      <SiteIcon name={website.name} url={website.url} icon={website.icon} size="sm" accentColor={page?.color} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-black text-ink">{website.name}</p>
                        <p className="truncate text-[11px] text-muted">{page?.name}</p>
                      </div>
                    </a>
                  );
                })}
              </div>
            ) : (
              <EmptyState compact title="收藏夹是空的" description="点亮网站卡片上的爱心，把最爱的网站收进来。" />
            )}
          </div>
        );
      case 'added':
        return (
          <div className="nb-card p-5 sm:p-6">
            {sectionHeader(
              <Clock className="h-5 w-5" />,
              '最近添加',
              '新鲜收录的数字角落',
              IS_LOCAL_DEV ? <button type="button" className="nb-btn text-xs" onClick={() => openWebsiteModal()}><Plus className="h-3.5 w-3.5" />再添加一个</button> : undefined,
            )}
            <SortableWebsiteGrid
              websites={added}
              showCategory
              compact
              enabled={false}
              emptyState={<EmptyState compact title="还没有收录网站" description="添加你常逛的网站，打造专属导航。" action={IS_LOCAL_DEV ? <button type="button" className="nb-btn-accent" onClick={() => openWebsiteModal()}>添加第一个网站</button> : undefined} />}
            />
          </div>
        );
      default:
        return null;
    }
  };

  const halfModules = new Set<DashboardModuleKey>(['recent', 'favorites']);
  const visibleModules = dashboardLayout.modules.filter((m) => m.visible);
  const halfPairAdjacent = (() => {
    const keys = visibleModules.map((m) => m.id);
    for (let i = 0; i < keys.length - 1; i++) {
      if (halfModules.has(keys[i]) && halfModules.has(keys[i + 1])) return true;
    }
    return false;
  })();

  return (
    <div className="space-y-6">
      {/* 欢迎主视觉 */}
      <section
        className="dot-grid relative overflow-hidden rounded-3xl border-2 border-[#171717] p-6 shadow-[6px_6px_0_#171717] sm:p-8 lg:p-10"
        style={{ backgroundColor: settings.accentColor, color: heroTextColor }}
      >
        <div className="relative z-10 grid items-center gap-8 lg:grid-cols-[1fr_auto]">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg border-2 border-[#171717] bg-[#FFFFFF] px-2.5 py-1 font-mono text-[10px] font-bold tracking-wider text-[#171717] shadow-[2px_2px_0_#171717]">
                <Sparkles className="h-3 w-3" /> {formatDate()}
              </span>
              <span className="rounded-lg border-2 border-[#171717] bg-lemon px-2.5 py-1 font-mono text-[10px] font-bold text-[#171717]">COLLECT YOUR DIGITAL WORLD.</span>
            </div>

            <h2 className="mt-5 font-display text-[2.4rem] font-black leading-[0.98] tracking-tight text-[#171717] sm:text-6xl lg:text-[4.35rem]">
              COLLECT YOUR
              <br />
              <span className="inline-block bg-[#FFFFFF] px-2 text-[#171717] decoration-[#171717]">DIGITAL WORLD.</span>
            </h2>
            <p className="mt-4 text-xl font-black tracking-tight text-[#171717] sm:text-2xl">收藏你的数字世界。</p>
            <p className="mt-2 text-sm font-semibold text-[#171717]/80">
              {greeting}，{settings.nickname}！今天想把哪片网络角落收入囊中？
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              {IS_LOCAL_DEV && (
                <button type="button" className="nb-btn-dark px-5 py-3" onClick={() => openWebsiteModal()}>
                  <Plus className="h-4 w-4 stroke-[3]" /> 收藏新网站
                </button>
              )}
              <button type="button" className="nb-btn border-[#171717] bg-[#FFFFFF] px-4 py-3 text-[#171717]" onClick={openRandom}>
                <Shuffle className="h-4 w-4" /> 随机探索
              </button>
              {IS_LOCAL_DEV && (
                <a href="#/settings" className="inline-flex items-center gap-1.5 px-2 text-xs font-extrabold text-[#171717] underline-offset-4 hover:underline">
                  <Settings2 className="h-3.5 w-3.5" /> 定制首页
                </a>
              )}
            </div>
          </div>

          {/* 几何拼贴装饰 */}
          <div className="relative hidden h-56 w-64 lg:block" aria-hidden="true">
            <div className="absolute right-4 top-2 flex h-24 w-24 rotate-12 items-center justify-center rounded-2xl border-2 border-[#171717] bg-coral shadow-[4px_4px_0_#171717]">
              <span className="font-display text-center text-xs font-black leading-tight text-[#171717]">MAKE<br />IT<br />YOURS</span>
            </div>
            <div className="absolute bottom-2 left-2 flex h-32 w-52 -rotate-6 items-center gap-3 rounded-2xl border-2 border-[#171717] bg-white p-4 shadow-[6px_6px_0_#171717]">
              <div className="flex h-14 w-14 items-center justify-center rounded-xl border-2 border-[#171717] bg-[#5478F5] text-white">
                <Globe className="h-7 w-7" />
              </div>
              <div>
                <p className="font-display text-2xl font-black text-[#171717]">{websites.length}</p>
                <p className="text-xs font-extrabold text-[#171717]">个数字宝藏</p>
              </div>
            </div>
            <div className="absolute -bottom-2 right-10 flex h-14 w-14 rotate-12 items-center justify-center rounded-full border-2 border-[#171717] bg-mint shadow-[3px_3px_0_#171717]">
              <BarChart3 className="h-6 w-6 text-[#171717]" />
            </div>
          </div>
        </div>
      </section>

      {visibleModules.length > 0 ? (
        <div className="grid grid-cols-12 items-start gap-6">
          {visibleModules.map((item) => (
            <section key={item.id} className={cn('col-span-12 animate-fade-up', halfPairAdjacent && halfModules.has(item.id) && 'xl:col-span-6')}>
              {renderModule(item.id)}
            </section>
          ))}
        </div>
      ) : (
        <div className="nb-card p-6">
          <EmptyState
            title="首页模块已全部隐藏"
            description={IS_LOCAL_DEV ? '去外观设置中重新开启数据概览、分类入口或最近访问模块。' : '当前首页模块均未显示，你可以继续使用顶栏搜索查找资源。'}
            action={IS_LOCAL_DEV ? <a href="#/settings" className="nb-btn-accent">前往外观设置</a> : undefined}
          />
        </div>
      )}

      <div className="flex items-center justify-between rounded-xl border-2 border-dashed border-line px-4 py-3 text-xs font-semibold text-muted">
        <span>提示：按 Ctrl / ⌘ + K 可随时搜索，所有网站与设置自动保存在本地。</span>
        <span className="hidden font-mono sm:inline">{DASHBOARD_MODULE_META.filter((m) => visibleModules.some((v) => v.id === m.id)).length} MODULES ACTIVE</span>
      </div>
    </div>
  );
}
