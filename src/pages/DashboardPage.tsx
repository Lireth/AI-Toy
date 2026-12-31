import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock3,
  FolderTree,
  Globe,
  LayoutDashboard,
  Layers,
  MousePointerClick,
  Plus,
  Shuffle,
  Clock,
  X,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { useUiStore } from '../stores/useUiStore';
import { PageHeader } from '../components/layout/PageHeader';
import { AppIcon } from '../components/ui/AppIcon';
import { SiteIcon } from '../components/ui/SiteIcon';
import { EmptyState } from '../components/ui/EmptyState';
import { WebsiteCard } from '../components/websites/WebsiteCard';
import { DASHBOARD_MODULE_META, IS_LOCAL_DEV } from '../constants';
import { getContrastText, hexToRgba } from '../utils';
import type { Category, DashboardModuleKey } from '../types';
import { useToast } from '../components/ui/Toast';

export function DashboardPage() {
  const pages = useAppStore((s) => s.data.pages);
  const categories = useAppStore((s) => s.data.categories);
  const websites = useAppStore((s) => s.data.websites);
  const dashboardLayout = useAppStore((s) => s.data.dashboardLayout);
  const recordVisit = useAppStore((s) => s.recordVisit);
  const openWebsiteModal = useUiStore((s) => s.openWebsiteModal);
  const openPageModal = useUiStore((s) => s.openPageModal);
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
  const totalVisits = useMemo(() => websites.reduce((sum, w) => sum + w.visitCount, 0), [websites]);
  const recent = useMemo(
    () =>
      websites
        .filter((w) => w.lastVisitedAt)
        .sort((a, b) => (b.lastVisitedAt || 0) - (a.lastVisitedAt || 0))
        .slice(0, 6),
    [websites],
  );
  const added = useMemo(
    () => [...websites].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6),
    [websites],
  );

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
                  <p className="hidden font-mono text-[11px] font-bold text-muted sm:block">{item.sub}</p>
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
              IS_LOCAL_DEV ? (
                <div className="flex gap-2">
                  <button type="button" className="nb-btn text-xs" onClick={() => openPageModal()}><Plus className="h-3.5 w-3.5" />新建页面</button>
                </div>
              ) : undefined,
            )}
            {sortedPages.length ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {sortedPages.map((page) => {
                  const pageCats = categoriesByPage.get(page.id) ?? [];
                  const pageSiteCount = siteCountByPage.get(page.id) ?? 0;
                  return (
                    <div key={page.id} className="group flex flex-col overflow-hidden rounded-2xl border-2 border-line bg-surface shadow-hard-sm transition hover:-translate-y-1 hover:shadow-hard">
                      <a href={`#/page/${encodeURIComponent(page.id)}`} className="block border-b-2 border-line p-4 transition" style={{ backgroundColor: hexToRgba(page.color, 0.26) }}>
                        <div className="flex items-start justify-between">
                          <span className="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-[#171717] shadow-hard-sm" style={{ backgroundColor: page.color }}>
                            <AppIcon name={page.icon} className="h-6 w-6 text-[#171717]" />
                          </span>
                          <span className="nb-tag bg-surface text-ink">{pageSiteCount} SITES</span>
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
              <EmptyState title="还没有资源空间" description={IS_LOCAL_DEV ? '新建一级页面来整理你的小说、音乐、灵感或工具收藏。' : '当前还没有可展示的资源空间。'} action={IS_LOCAL_DEV ? <button type="button" className="nb-btn-accent" onClick={() => openPageModal()}><Plus className="h-4 w-4" />创建一级页面</button> : undefined} />
            )}
          </div>
        );
      case 'recent':
        return (
          <div className="nb-card flex flex-col p-5 sm:p-6">
            {sectionHeader(<Clock3 className="h-5 w-5" />, '最近访问', '通过 AI-Toy 打开过的资源')}
            {recent.length ? (
              <div className="grid gap-3 md:grid-cols-2">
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
                      className="flex items-center gap-3 rounded-xl border-2 border-line bg-surface p-3 transition hover:bg-surfaceAlt hover:shadow-hard-sm"
                    >
                      <SiteIcon name={website.name} url={website.url} icon={website.icon} size="sm" accentColor={page?.color} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-black text-ink">{website.name}</p>
                        <p className="truncate text-xs text-muted">{website.description}</p>
                      </div>
                      <div className="hidden text-right sm:block">
                        <span className="nb-tag" style={{ backgroundColor: page?.color || '#FFE15A', color: getContrastText(page?.color || '#FFE15A') }}>{page?.name || '网站'}</span>
                        <p className="mt-1 font-mono text-[11px] text-muted">访问 {website.visitCount} 次</p>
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
      case 'added':
        return (
          <div className="nb-card p-5 sm:p-6">
            {sectionHeader(
              <Clock className="h-5 w-5" />,
              '最近添加',
              '新鲜收录的数字角落',
              IS_LOCAL_DEV ? <button type="button" className="nb-btn text-xs" onClick={() => openWebsiteModal()}><Plus className="h-3.5 w-3.5" />再添加一个</button> : undefined,
            )}
            {added.length ? (
              <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 230px), 1fr))' }}>
                {added.map((website) => (
                  <WebsiteCard
                    key={website.id}
                    website={website}
                    accentColor={pageMap.get(website.pageId)?.color || '#FFE15A'}
                    showCategory
                    compact
                    sortableEnabled={false}
                  />
                ))}
              </div>
            ) : (
              <EmptyState compact title="还没有收录网站" description="添加你常逛的网站，打造专属导航。" action={IS_LOCAL_DEV ? <button type="button" className="nb-btn-accent" onClick={() => openWebsiteModal()}>添加第一个网站</button> : undefined} />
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
    <div className="space-y-6">
      <PageHeader
        color="#C4A7FF"
        icon={<LayoutDashboard className="h-8 w-8 text-[#171717]" />}
        eyebrow="DASHBOARD · COLLECT YOUR WORLD"
        title="首页仪表盘"
        description="收藏你的数字世界——从这里进入各资源空间，查看最近访问与新增网站。"
        actions={
          <button type="button" className="nb-btn border-[#171717] bg-white text-xs text-[#171717]" onClick={openRandom}>
            <Shuffle className="h-3.5 w-3.5" />随机探索
          </button>
        }
      />
      {visibleModules.length > 0 ? (
        <div className="grid grid-cols-12 items-start gap-6">
          {visibleModules.map((item) => (
            <section key={item.id} className="col-span-12 animate-fade-up">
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
        <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-dashed border-line px-4 py-3 text-xs font-semibold text-muted">
          <span>提示：按 Ctrl / ⌘ + K 或 / 可随时搜索，按 ? 查看全部快捷键。</span>
          <span className="ml-auto hidden font-mono sm:inline">{DASHBOARD_MODULE_META.filter((m) => visibleModules.some((v) => v.id === m.id)).length} MODULES ACTIVE</span>
          <button type="button" onClick={() => setTipDismissed(true)} className="rounded p-0.5 text-muted transition hover:text-ink" aria-label="关闭提示">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
