import { lazy, Suspense, useState } from 'react';
import { BarChart3, Home, PanelLeftClose, PanelLeftOpen, Plus, Settings2, SlidersHorizontal, X } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { useUiStore } from '../../stores/useUiStore';
import { AppIcon } from '../ui/AppIcon';
import { cn, hexToRgba } from '../../utils';
import type { Route } from '../../hooks/useHashRoute';
import { IS_LOCAL_DEV } from '../../constants';

const ManagePagesModal = lazy(() =>
  import('../modals/ManagePagesModal').then((module) => ({ default: module.ManagePagesModal })),
);

interface SidebarProps {
  route: Route;
  mobile?: boolean;
}

export function Sidebar({ route, mobile = false }: SidebarProps) {
  const pages = useAppStore((s) => s.data.pages);
  const settings = useAppStore((s) => s.data.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setMobileSidebarOpen = useUiStore((s) => s.setMobileSidebarOpen);
  const openPageModal = useUiStore((s) => s.openPageModal);

  const [manageOpen, setManageOpen] = useState(false);
  const collapsed = !mobile && settings.sidebarCollapsed;
  const sortedPages = [...pages].sort((a, b) => a.order - b.order);

  const closeMobile = () => {
    if (mobile) setMobileSidebarOpen(false);
  };

  const isPageActive = (id: string) => route.name === 'page' && route.pageId === id;

  const fixedLink = (href: string, active: boolean, label: string, icon: React.ReactNode, badge?: number) => (
    <a
      href={href}
      onClick={closeMobile}
      title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group relative flex items-center rounded-btn text-sm font-medium transition-colors duration-150',
        collapsed ? 'justify-center px-0 py-2.5' : 'gap-2.5 px-2.5 py-2',
        active ? 'bg-accent-soft font-semibold text-accent' : 'text-muted hover:bg-surfaceAlt hover:text-ink',
      )}
    >
      {active && !collapsed && (
        <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-accent-solid" aria-hidden="true" />
      )}
      <span className="shrink-0">{icon}</span>
      {!collapsed && <span className="flex-1 truncate">{label}</span>}
      {!collapsed && badge !== undefined && badge > 0 && (
        <span className="rounded-tag bg-surfaceAlt px-1.5 text-[11px] font-semibold text-muted">{badge}</span>
      )}
    </a>
  );

  const content = (
    <div className="flex h-full flex-col bg-surface text-ink">
      {/* 品牌 */}
      <div className={cn('flex h-topbar shrink-0 items-center border-b border-line', collapsed ? 'justify-center px-2' : 'justify-between px-4')}>
        <a href="#/" onClick={closeMobile} className="flex min-w-0 items-center gap-2.5" aria-label="AI-Toy 首页">
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-btn bg-accent-solid text-accent-fg shadow-xs">
            <span className="font-display text-lg font-bold leading-none">A</span>
            <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-surface bg-danger" aria-hidden="true" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="font-display text-base font-bold leading-none tracking-tight text-ink">AI-Toy</p>
              <p className="mt-1 truncate text-xs font-medium text-subtle">AI工具导航站</p>
            </div>
          )}
        </a>
        {mobile && (
          <button type="button" onClick={() => setMobileSidebarOpen(false)} className="nb-icon-btn h-8 w-8" aria-label="关闭菜单">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-3">
        {fixedLink('#/', route.name === 'home', '首页', <Home className="h-4 w-4" />)}

        {!collapsed && (
          <div className="mb-1 mt-4 flex items-center justify-between px-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-subtle">资源空间</span>
            {IS_LOCAL_DEV && (
              <div className="flex items-center gap-0.5">
                <button type="button" onClick={() => setManageOpen(true)} className="rounded-md p-1 text-muted transition-colors hover:bg-surfaceAlt hover:text-ink" title="管理/排序一级页面" aria-label="管理一级页面">
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => { closeMobile(); openPageModal(); }} className="rounded-md p-1 text-muted transition-colors hover:bg-surfaceAlt hover:text-ink" title="新建一级页面" aria-label="新建一级页面">
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        )}

        {collapsed && IS_LOCAL_DEV && (
          <div className="my-2 flex justify-center">
            <button type="button" onClick={() => openPageModal()} className="rounded-btn border border-dashed border-line p-1.5 text-muted transition-colors hover:border-line-strong hover:text-ink" title="新建一级页面" aria-label="新建一级页面">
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
              aria-label={collapsed ? page.name : undefined}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'group relative flex items-center rounded-btn text-sm font-medium transition-colors duration-150',
                collapsed ? 'justify-center px-0 py-2' : 'gap-2.5 px-2.5 py-1.5',
                active ? 'bg-accent-soft font-semibold text-accent' : 'text-muted hover:bg-surfaceAlt hover:text-ink',
              )}
            >
              {active && !collapsed && (
                <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-accent-solid" aria-hidden="true" />
              )}
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md"
                style={{ backgroundColor: active ? hexToRgba(page.color, 0.9) : hexToRgba(page.color, 0.22) }}
              >
                <AppIcon name={page.icon} className={cn('h-3.5 w-3.5', active ? 'text-[#171717]' : 'text-ink')} />
              </span>
              {!collapsed && <span className="flex-1 truncate">{page.name}</span>}
            </a>
          );
        })}

        {sortedPages.length === 0 && !collapsed && IS_LOCAL_DEV && (
          <button type="button" onClick={() => openPageModal()} className="mt-1 w-full rounded-btn border border-dashed border-line px-3 py-2.5 text-xs font-medium text-muted transition-colors hover:border-line-strong hover:text-ink">
            + 创建第一个资源空间
          </button>
        )}

        {!collapsed && <p className="mb-1 mt-4 px-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-subtle">工作台</p>}
        {collapsed && <div className="my-2 border-t border-line" />}
        {fixedLink('#/stats', route.name === 'stats', '访问统计', <BarChart3 className="h-4 w-4" />)}
        {IS_LOCAL_DEV && fixedLink('#/settings', route.name === 'settings', '外观设置', <Settings2 className="h-4 w-4" />)}
      </nav>

      {!mobile && (
        <div className="border-t border-line p-2.5">
          <button
            type="button"
            onClick={() => updateSettings({ sidebarCollapsed: !settings.sidebarCollapsed })}
            className={cn(
              'flex w-full items-center gap-2 rounded-btn px-2.5 py-2 text-xs font-medium text-muted transition-colors hover:bg-surfaceAlt hover:text-ink',
              collapsed && 'justify-center px-0',
            )}
            title={collapsed ? '展开侧边栏' : '折叠侧边栏'}
            aria-label={collapsed ? '展开侧边栏' : '折叠侧边栏'}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <><PanelLeftClose className="h-4 w-4" /><span>折叠侧边栏</span></>}
          </button>
        </div>
      )}

      {IS_LOCAL_DEV && manageOpen && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}
    </div>
  );

  if (mobile) return <div className="h-full w-[260px] border-r border-line shadow-lg">{content}</div>;

  return (
    <aside
      className={cn(
        'fixed inset-y-0 left-0 z-40 hidden border-r border-line transition-[width] duration-200 lg:block',
        collapsed ? 'w-sidebar-collapsed' : 'w-sidebar',
      )}
    >
      {content}
    </aside>
  );
}
