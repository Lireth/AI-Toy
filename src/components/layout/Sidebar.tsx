import { useState } from 'react';
import { BarChart3, Heart, Home, PanelLeftClose, PanelLeftOpen, Plus, Settings2, SlidersHorizontal, X } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { useUiStore } from '../../stores/useUiStore';
import { AppIcon } from '../ui/AppIcon';
import { ManagePagesModal } from '../modals/ManagePagesModal';
import { cn } from '../../utils';
import type { Route } from '../../hooks/useHashRoute';
import { IS_LOCAL_DEV } from '../../constants';

interface SidebarProps {
  route: Route;
  mobile?: boolean;
}

export function Sidebar({ route, mobile = false }: SidebarProps) {
  const pages = useAppStore((s) => s.data.pages);
  const websites = useAppStore((s) => s.data.websites);
  const settings = useAppStore((s) => s.data.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setMobileSidebarOpen = useUiStore((s) => s.setMobileSidebarOpen);
  const openPageModal = useUiStore((s) => s.openPageModal);

  const [manageOpen, setManageOpen] = useState(false);
  const collapsed = !mobile && settings.sidebarCollapsed;
  const sortedPages = [...pages].sort((a, b) => a.order - b.order);
  const favoritesCount = websites.filter((w) => w.isFavorite).length;

  const closeMobile = () => {
    if (mobile) setMobileSidebarOpen(false);
  };

  const isPageActive = (id: string) => route.name === 'page' && route.pageId === id;

  const fixedLink = (href: string, active: boolean, label: string, icon: React.ReactNode, badge?: number) => (
    <a
      href={href}
      onClick={closeMobile}
      title={collapsed ? label : undefined}
      className={cn(
        'group flex items-center rounded-xl border-2 font-bold transition-all duration-150',
        collapsed ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2.5',
        active
          ? 'border-line bg-lemon text-[#171717] shadow-hard-sm -translate-x-0.5 -translate-y-0.5'
          : 'border-transparent text-ink hover:border-line hover:bg-surface',
      )}
    >
      <span className={cn('shrink-0', active ? 'text-[#171717]' : 'text-ink')}>{icon}</span>
      {!collapsed && <span className="flex-1 truncate text-sm">{label}</span>}
      {!collapsed && badge !== undefined && badge > 0 && (
        <span className={cn('rounded-md border px-1.5 text-[10px] font-black', active ? 'border-[#171717] bg-[#FFFFFF]' : 'border-line bg-surfaceAlt text-muted')}>{badge}</span>
      )}
    </a>
  );

  const content = (
    <div className="flex h-full flex-col bg-[#FFFDF7] text-[#171717] dark:bg-[#20232D] dark:text-[var(--text-main)]">
      {/* 品牌 */}
      <div className={cn('flex items-center border-b-2 border-line', collapsed ? 'justify-center px-2 py-5' : 'justify-between px-4 py-5')}>
        <a href="#/" onClick={closeMobile} className="flex min-w-0 items-center gap-3">
          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-[#171717] bg-lemon shadow-hard-sm">
            <span className="font-display text-2xl font-black text-[#171717]">A</span>
            <span className="absolute -right-1.5 -top-1.5 h-3.5 w-3.5 rounded-full border-2 border-[#171717] bg-coral" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="font-display text-2xl font-black leading-none tracking-tight text-ink">AI-Toy</p>
              <p className="mt-1.5 font-mono text-[9px] font-bold tracking-wider text-muted">COLLECT YOUR WORLD</p>
            </div>
          )}
        </a>
        {mobile && (
          <button type="button" onClick={() => setMobileSidebarOpen(false)} className="nb-icon-btn h-9 w-9" aria-label="关闭菜单">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {fixedLink('#/', route.name === 'home', '首页', <Home className="h-4.5 w-4.5" />)}

        {!collapsed && (
          <div className="mb-2 mt-5 flex items-center justify-between px-2">
            <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-muted">资源空间</span>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => setManageOpen(true)} className="rounded p-1 text-muted hover:bg-surface hover:text-ink" title="管理/排序一级页面">
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => { closeMobile(); openPageModal(); }} className="rounded p-1 text-muted hover:bg-surface hover:text-ink" title="新建一级页面">
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {collapsed && (
          <div className="my-3 flex justify-center">
            <button type="button" onClick={() => openPageModal()} className="rounded-lg border-2 border-dashed border-line p-1.5 text-muted hover:text-ink" title="新建一级页面">
              <Plus className="h-4 w-4" />
            </button>
          </div>
        )}

        {sortedPages.map((page) => {
          const active = isPageActive(page.id);
          return (
            <a
              key={page.id}
              href={`#/page/${encodeURIComponent(page.id)}`}
              onClick={closeMobile}
              title={collapsed ? page.name : page.description}
              className={cn(
                'flex items-center rounded-xl border-2 font-bold transition-all duration-150',
                collapsed ? 'justify-center px-0 py-2' : 'gap-3 px-2.5 py-2',
                active
                  ? 'border-line shadow-hard-sm -translate-x-0.5 -translate-y-0.5'
                  : 'border-transparent text-ink hover:border-line hover:bg-surface',
              )}
              style={active ? { backgroundColor: page.color, color: '#171717' } : undefined}
            >
              <span
                className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2', active ? 'border-[#171717] bg-white text-[#171717]' : 'border-line')}
                style={!active ? { backgroundColor: page.color } : undefined}
              >
                <AppIcon name={page.icon} className="h-4 w-4 text-[#171717]" />
              </span>
              {!collapsed && <span className="flex-1 truncate text-sm" style={active ? { color: '#171717' } : undefined}>{page.name}</span>}
              {!collapsed && active && <span className="text-xs font-black text-[#171717]">→</span>}
            </a>
          );
        })}

        {sortedPages.length === 0 && !collapsed && (
          <button type="button" onClick={() => openPageModal()} className="w-full rounded-xl border-2 border-dashed border-line px-3 py-3 text-xs font-bold text-muted hover:bg-surface">
            + 创建你的第一个分类页面
          </button>
        )}

        {!collapsed && <p className="mb-2 mt-5 px-2 font-mono text-[10px] font-bold uppercase tracking-widest text-muted">个人工作台</p>}
        {collapsed && <div className="my-3 border-t-2 border-dashed border-line" />}
        {fixedLink('#/favorites', route.name === 'favorites', '收藏夹', <Heart className="h-4.5 w-4.5" />, favoritesCount)}
        {fixedLink('#/stats', route.name === 'stats', '访问统计', <BarChart3 className="h-4.5 w-4.5" />)}
        {IS_LOCAL_DEV && fixedLink('#/settings', route.name === 'settings', '外观设置', <Settings2 className="h-4.5 w-4.5" />)}
      </nav>

      <div className="border-t-2 border-line p-3">
        {!collapsed && (
          <div className="mb-3 rounded-xl border-2 border-line bg-mint p-3 text-[#171717] shadow-hard-sm">
            <div className="flex items-center gap-2 text-xs font-black">
              <span className="h-2 w-2 rounded-full border border-[#171717] bg-[#22C55E]" />
              LOCAL FIRST · 本地存储
            </div>
            <p className="mt-1 text-[11px] font-medium leading-snug opacity-80">已收录 {websites.length} 个网站，无需登录，刷新不丢失。</p>
          </div>
        )}
        {!mobile && IS_LOCAL_DEV && (
          <button
            type="button"
            onClick={() => updateSettings({ sidebarCollapsed: !settings.sidebarCollapsed })}
            className={cn('nb-btn w-full bg-surface text-xs', collapsed && 'px-0')}
            title={collapsed ? '展开侧边栏' : '折叠侧边栏'}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <><PanelLeftClose className="h-4 w-4" />折叠侧边栏</>}
          </button>
        )}
      </div>

      {manageOpen && (
        <ManagePagesModal
          onClose={() => setManageOpen(false)}
          onAddPage={() => {
            setManageOpen(false);
            openPageModal();
          }}
          onEditPage={(id) => {
            setManageOpen(false);
            openPageModal({ pageId: id });
          }}
        />
      )}
    </div>
  );

  if (mobile) return <div className="h-full w-[276px] border-r-2 border-line">{content}</div>;

  return (
    <aside className={cn('fixed inset-y-0 left-0 z-40 hidden border-r-2 border-line transition-all duration-200 lg:block', collapsed ? 'w-[88px]' : 'w-[264px]')}>
      {content}
    </aside>
  );
}
