import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Clock,
  Clock3,
  FolderTree,
  Globe,
  Layers,
  MousePointerClick,
  Plus,
  Search,
  Shuffle,
  X,
  Zap,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { useUiStore } from '../stores/useUiStore';
import { AppIcon } from '../components/ui/AppIcon';
import { SiteIcon } from '../components/ui/SiteIcon';
import { EmptyState } from '../components/ui/EmptyState';
import { SortableWebsiteGrid } from '../components/websites/SortableWebsiteGrid';
import { DASHBOARD_MODULE_META, IS_LOCAL_DEV } from '../constants';
import { cn, formatRelativeTime, getContrastText, getDomain } from '../utils';
import type { Category, DashboardModuleKey } from '../types';
import { useToast } from '../components/ui/Toast';

const SEARCH_SHORTCUT_LABEL =
  typeof navigator !== 'undefined' && /mac|iphone|ipad|ipod/i.test(navigator.userAgent) ? '⌘ K' : 'Ctrl K';

const MODULE_SPAN: Record<DashboardModuleKey, string> = {
  overview: 'xl:col-span-4',
  categories: 'xl:col-span-8',
  recent: 'xl:col-span-4',
  added: 'xl:col-span-8',
};

function getGreeting(hour: number): string {
  if (hour < 6) return '夜深了';
  if (hour < 12) return '上午好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

export function DashboardPage() {
  const pages = useAppStore((s) => s.data.pages);
  const categories = useAppStore((s) => s.data.categories);
  const websites = useAppStore((s) => s.data.websites);
  const dashboardLayout = useAppStore((s) => s.data.dashboardLayout);
  const recordVisit = useAppStore((s) => s.recordVisit);
  const openWebsiteModal = useUiStore((s) => s.openWebsiteModal);
  const openPageModal = useUiStore((s) => s.openPageModal);
  const setSearchOpen = useUiStore((s) => s.setSearchOpen);
  const { toast } = useToast();
  const [tipDismissed, setTipDismissed] = useState(false);

  const sortedPages = useMemo(() => [...pages].sort((a, b) => a.order - b.order), [pages]);
  const pageMap = useMemo(() => new Map(sortedPages.map((page) => [page.id, page])), [sortedPages]);
  const categoriesByPage = useMemo(() => {
    const map = new Map<string, Category[]>();
    for (const category of categories) {
      const list = map.get(category.pageId);
      if (list) list.push(category);
      else map.set(category.pageId, [category]);
    }
    for (const list of map.values()) list.sort((a, b) => a.order - b.order);
    return map;
  }, [categories]);
  const siteCountByPage = useMemo(() => {
    const map = new Map<string, number>();
    for (const website of websites) {
      map.set(website.pageId, (map.get(website.pageId) ?? 0) + 1);
    }
    return map;
  }, [websites]);
  const siteCountByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const website of websites) {
      map.set(website.categoryId, (map.get(website.categoryId) ?? 0) + 1);
    }
    return map;
  }, [websites]);
  const totalVisits = useMemo(() => websites.reduce((sum, w) => sum + w.visitCount, 0), [websites]);
  const recent = useMemo(
    () =>
      websites
        .filter((w) => w.lastVisitedAt)
        .sort((a, b) => (b.lastVisitedAt || 0) - (a.lastVisitedAt || 0))
        .slice(0, 6),
    [websites],
  );
  const quickAccess = useMemo(
    () =>
      [...websites]
        .sort(
          (a, b) =>
            Number(b.pinned) - Number(a.pinned) ||
            b.visitCount - a.visitCount ||
            Number(b.favorite) - Number(a.favorite) ||
            a.order - b.order,
        )
        .slice(0, 6),
    [websites],
  );
  const added = useMemo(
    () => [...websites].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6),
    [websites],
  );

  const now = new Date();
  const greeting = getGreeting(now.getHours());
  const dateLabel = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  }).format(now);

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
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-btn bg-accent-soft text-accent">{icon}</span>
        <div className="min-w-0">
          <h2 className="ui-section-title">{title}</h2>
          <p className="ui-section-subtitle">{subtitle}</p>
        </div>
      </div>
      {action}
    </div>
  );

  const renderModule = (key: DashboardModuleKey) => {
    switch (key) {
      case 'overview': {
        const items = [
          { label: '收录网站', value: websites.length, icon: <Globe className="h-4 w-4" /> },
          { label: '一级页面', value: sortedPages.length, icon: <Layers className="h-4 w-4" /> },
          { label: '二级分类', value: categories.length, icon: <FolderTree className="h-4 w-4" /> },
          { label: '累计访问', value: totalVisits, icon: <MousePointerClick className="h-4 w-4" /> },
        ];
        return (
          <div className="nb-card h-full p-4 sm:p-5">
            {sectionHeader(<MousePointerClick className="h-4 w-4" />, '统计概览', '工作区数据一览')}
            <div className="grid grid-cols-2 gap-2.5">
              {items.map((item) => (
                <div key={item.label} className="rounded-card border border-line bg-surfaceAlt p-3">
                  <div className="flex items-center justify-between text-accent">
                    {item.icon}
                  </div>
                  <p className="mt-2 font-display text-2xl font-bold leading-none tracking-tight text-ink">{item.value}</p>
                  <p className="mt-1.5 text-xs font-medium text-muted">{item.label}</p>
                </div>
              ))}
            </div>
          </div>
        );
      }
      case 'categories':
        return (
          <div className="nb-card h-full p-4 sm:p-5">
            {sectionHeader(
              <Layers className="h-4 w-4" />,
              '资源空间',
              `${sortedPages.length} 个一级页面 · ${categories.length} 个二级分类`,
              IS_LOCAL_DEV ? (
                <button type="button" className="nb-btn px-2.5 py-1.5 text-xs" onClick={() => openPageModal()}>
                  <Plus className="h-3.5 w-3.5" />新建页面
                </button>
              ) : undefined,
            )}
            {sortedPages.length ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {sortedPages.map((page) => {
                  const pageCats = categoriesByPage.get(page.id) ?? [];
                  const pageSiteCount = siteCountByPage.get(page.id) ?? 0;
                  return (
                    <div
                      key={page.id}
                      className="group flex flex-col rounded-card border border-line bg-surface p-3.5 transition-colors hover:border-line-strong hover:bg-surfaceAlt"
                    >
                      <a href={`#/page/${encodeURIComponent(page.id)}`} className="flex items-start gap-3">
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-btn"
                          style={{ backgroundColor: page.color, color: getContrastText(page.color) }}
                        >
                          <AppIcon name={page.icon} className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-semibold text-ink">{page.name}</span>
                            <span className="shrink-0 font-mono text-[11px] font-medium text-muted">{pageSiteCount} SITES</span>
                          </span>
                          <span className="mt-0.5 line-clamp-1 block text-xs text-muted">{page.description || '资源空间'}</span>
                        </span>
                        <ArrowUpRight className="h-4 w-4 shrink-0 text-subtle transition-colors group-hover:text-accent" />
                      </a>
                      <div className="mt-3 flex flex-1 flex-wrap content-start gap-1.5">
                        {pageCats.slice(0, 4).map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => openPageCategory(page.id, cat.id)}
                            className="inline-flex items-center gap-1 rounded-tag bg-surfaceAlt px-2 py-1 text-[11px] font-medium text-muted transition-colors hover:bg-accent-soft hover:text-accent"
                          >
                            {cat.name}
                            <span className="text-[10px] opacity-70">{siteCountByCategory.get(cat.id) ?? 0}</span>
                          </button>
                        ))}
                        {pageCats.length > 4 && (
                          <span className="inline-flex items-center px-1 text-[11px] font-medium text-subtle">+{pageCats.length - 4}</span>
                        )}
                        {pageCats.length === 0 && <span className="text-[11px] font-medium text-subtle">尚未创建二级分类</span>}
                      </div>
                      <div className="mt-3 flex items-center justify-between border-t border-line pt-2.5 text-[11px] font-medium text-muted">
                        <span>{pageCats.length} 个分类</span>
                        <button type="button" className="inline-flex items-center gap-1 text-accent hover:underline" onClick={() => openPageCategory(page.id)}>
                          进入空间 <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                title="还没有资源空间"
                description={IS_LOCAL_DEV ? '新建一级页面来整理你的小说、音乐、灵感或工具收藏。' : '当前还没有可展示的资源空间。'}
                action={IS_LOCAL_DEV ? <button type="button" className="nb-btn-accent" onClick={() => openPageModal()}><Plus className="h-4 w-4" />创建一级页面</button> : undefined}
              />
            )}
          </div>
        );
      case 'recent':
        return (
          <div className="nb-card flex h-full flex-col p-4 sm:p-5">
            {sectionHeader(<Clock3 className="h-4 w-4" />, '最近访问', '通过 AI-Toy 打开过的资源')}
            {recent.length ? (
              <div className="-mx-1 flex-1">
                {recent.map((website) => {
                  const page = pageMap.get(website.pageId);
                  return (
                    <a
                      key={website.id}
                      href={website.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => recordVisit(website.id)}
                      onAuxClick={(event) => {
                        if (event.button === 1) recordVisit(website.id);
                      }}
                      className="flex items-center gap-2.5 rounded-btn px-1 py-2 transition-colors hover:bg-surfaceAlt"
                    >
                      <SiteIcon name={website.name} url={website.url} icon={website.icon} size="sm" accentColor={page?.color} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">{website.name}</p>
                        <p className="truncate text-[11px] text-muted">
                          {page?.name || '网站'} · {formatRelativeTime(website.lastVisitedAt)}
                        </p>
                      </div>
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-subtle" />
                    </a>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                compact
                title="暂无访问足迹"
                description="点击任意网站卡片后，这里会自动记录你的最近访问。"
                action={<button type="button" className="nb-btn text-xs" onClick={openRandom}><Shuffle className="h-3.5 w-3.5" />随机打开一个</button>}
              />
            )}
          </div>
        );
      case 'added':
        return (
          <div className="nb-card h-full p-4 sm:p-5">
            {sectionHeader(
              <Clock className="h-4 w-4" />,
              '最近添加',
              '新鲜收录的数字角落',
              IS_LOCAL_DEV ? (
                <button type="button" className="nb-btn px-2.5 py-1.5 text-xs" onClick={() => openWebsiteModal()}>
                  <Plus className="h-3.5 w-3.5" />再添加一个
                </button>
              ) : undefined,
            )}
            {added.length ? (
              <SortableWebsiteGrid websites={added} showCategory compact enabled={false} />
            ) : (
              <EmptyState
                compact
                title="还没有收录网站"
                description="添加你常逛的网站，打造专属导航。"
                action={IS_LOCAL_DEV ? <button type="button" className="nb-btn-accent" onClick={() => openWebsiteModal()}>添加第一个网站</button> : undefined}
              />
            )}
          </div>
        );
      default:
        return null;
    }
  };

  const visibleModules = useMemo(
    () => dashboardLayout.modules.filter((m) => m.visible),
    [dashboardLayout.modules],
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* A. Welcome Header */}
      <section className="nb-card-feature p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <p className="ui-eyebrow">{dateLabel}</p>
            <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {greeting}，欢迎回来
            </h1>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted">
              收藏你的数字世界——从这里快速搜索、进入资源空间，查看最近访问与新增网站。
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex h-10 min-w-0 items-center gap-2 rounded-btn border border-line bg-surfaceAlt px-3 text-left text-sm text-muted transition-colors hover:border-line-strong hover:text-ink sm:w-60"
              aria-label="打开全局搜索"
            >
              <Search className="h-4 w-4 shrink-0" />
              <span className="flex-1 truncate">搜索网站、域名或分类…</span>
              <kbd className="hidden shrink-0 rounded-tag border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] font-medium text-subtle md:block">{SEARCH_SHORTCUT_LABEL}</kbd>
            </button>
            <button type="button" className="nb-btn h-10 shrink-0" onClick={openRandom}>
              <Shuffle className="h-4 w-4" />随机探索
            </button>
          </div>
        </div>
      </section>

      {/* B. Quick Access */}
      {quickAccess.length > 0 && (
        <section className="nb-card p-4 sm:p-5">
          {sectionHeader(
            <Zap className="h-4 w-4" />,
            '快捷入口',
            '置顶与常用网站，一键直达',
            IS_LOCAL_DEV ? (
              <button type="button" className="nb-btn px-2.5 py-1.5 text-xs" onClick={() => openWebsiteModal()}>
                <Plus className="h-3.5 w-3.5" />添加网站
              </button>
            ) : undefined,
          )}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {quickAccess.map((website) => {
              const page = pageMap.get(website.pageId);
              return (
                <a
                  key={website.id}
                  href={website.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => recordVisit(website.id)}
                  onAuxClick={(event) => {
                    if (event.button === 1) recordVisit(website.id);
                  }}
                  className="group flex min-w-0 items-center gap-2.5 rounded-card border border-line bg-surface p-2.5 transition-colors hover:border-line-strong hover:bg-surfaceAlt"
                  title={website.description || website.name}
                >
                  <SiteIcon name={website.name} url={website.url} icon={website.icon} size="sm" accentColor={page?.color} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">{website.name}</span>
                    <span className="block truncate font-mono text-[11px] text-muted">{getDomain(website.url)}</span>
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-subtle transition-colors group-hover:text-accent" />
                </a>
              );
            })}
          </div>
        </section>
      )}

      {/* C/D/E Bento Grid */}
      {visibleModules.length > 0 ? (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12 xl:gap-5">
          {visibleModules.map((item) => (
            <section key={item.id} className={cn('col-span-1 animate-fade-up', MODULE_SPAN[item.id])}>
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

      {!tipDismissed && (
        <div className="flex items-center justify-between gap-3 rounded-card border border-dashed border-line px-4 py-3 text-xs font-medium text-muted">
          <span>提示：按 Ctrl / ⌘ + K 或 / 可随时搜索，按 ? 查看全部快捷键。</span>
          <span className="ml-auto hidden font-mono text-[11px] text-subtle sm:inline">
            {DASHBOARD_MODULE_META.filter((m) => visibleModules.some((v) => v.id === m.id)).length} MODULES ACTIVE
          </span>
          <button type="button" onClick={() => setTipDismissed(true)} className="rounded-md p-0.5 text-muted transition-colors hover:text-ink" aria-label="关闭提示">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
