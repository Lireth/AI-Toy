import { Menu, Moon, Plus, Search, Sun } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { useUiStore } from '../../stores/useUiStore';
import type { Route } from '../../hooks/useHashRoute';
import { IS_LOCAL_DEV } from '../../constants';
import { resolveTheme } from '../../services/preferences';
import { VisitorPreferencesMenu } from './VisitorPreferencesMenu';

const SEARCH_SHORTCUT_LABEL =
  typeof navigator !== 'undefined' && /mac|iphone|ipad|ipod/i.test(navigator.userAgent)
    ? '⌘ K'
    : 'Ctrl K';

export function Topbar({ route }: { route: Route }) {
  const pages = useAppStore((s) => s.data.pages);
  const settings = useAppStore((s) => s.data.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const openWebsiteModal = useUiStore((s) => s.openWebsiteModal);
  const setSearchOpen = useUiStore((s) => s.setSearchOpen);
  const setMobileSidebarOpen = useUiStore((s) => s.setMobileSidebarOpen);
  const currentPage = route.name === 'page' ? pages.find((p) => p.id === route.pageId) : undefined;
  const effectiveTheme = resolveTheme(settings.theme);

  const sectionTitle =
    route.name === 'page'
      ? currentPage?.name || '资源空间'
      : route.name === 'stats'
        ? '访问统计'
        : route.name === 'settings'
          ? '外观设置'
          : '首页';

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper">
      <div className="mx-auto flex h-topbar w-full max-w-[1440px] items-center gap-3 px-4 sm:px-6 lg:px-8">
        <button type="button" className="nb-icon-btn h-9 w-9 lg:hidden" onClick={() => setMobileSidebarOpen(true)} aria-label="打开侧边栏">
          <Menu className="h-4.5 w-4.5" />
        </button>

        <div className="hidden min-w-0 shrink-0 items-center gap-1.5 text-sm lg:flex">
          <span className="font-medium text-subtle">AI-Toy</span>
          <span className="text-subtle">/</span>
          <span className="truncate font-semibold text-ink">{sectionTitle}</span>
        </div>

        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="group flex h-9 min-w-0 flex-1 items-center gap-2 rounded-btn border border-line bg-surface px-3 text-left text-muted shadow-xs transition-colors hover:border-line-strong hover:bg-surfaceAlt sm:max-w-md lg:ml-4"
          aria-label="打开全局搜索"
        >
          <Search className="h-4 w-4 shrink-0" />
          <span className="truncate text-xs font-medium sm:text-sm">搜索网站、域名或分类…</span>
          <kbd className="ml-auto hidden shrink-0 rounded-tag border border-line bg-surfaceAlt px-1.5 py-0.5 font-mono text-[11px] font-semibold text-muted md:block">{SEARCH_SHORTCUT_LABEL}</kbd>
        </button>

        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          {IS_LOCAL_DEV && (
            <button
              type="button"
              onClick={() => openWebsiteModal(currentPage ? { defaultPageId: currentPage.id } : undefined)}
              className="nb-btn-accent h-9 px-3 sm:px-3.5"
              title="添加网站"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden md:inline">添加网站</span>
            </button>
          )}

          {!IS_LOCAL_DEV && <VisitorPreferencesMenu />}

          <button
            type="button"
            className="nb-icon-btn h-9 w-9"
            onClick={() => updateSettings({ theme: effectiveTheme === 'light' ? 'dark' : 'light' })}
            aria-label={effectiveTheme === 'light' ? '切换到深色主题' : '切换到浅色主题'}
            title={effectiveTheme === 'light' ? '深色模式' : '浅色模式'}
          >
            {effectiveTheme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
