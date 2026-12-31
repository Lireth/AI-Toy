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

  return (
    <header className="sticky top-0 z-30 border-b-2 border-line bg-paper/95 backdrop-blur-md">
      <div className="mx-auto flex h-[76px] w-full max-w-[1500px] items-center gap-3 px-4 sm:gap-4 sm:px-6 lg:px-8">
        <button type="button" className="nb-icon-btn h-10 w-10 lg:hidden" onClick={() => setMobileSidebarOpen(true)} aria-label="打开侧边栏">
          <Menu className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="group flex h-11 min-w-0 flex-1 max-w-2xl items-center gap-2.5 rounded-xl border-2 border-line bg-surface px-3.5 text-left shadow-hard-sm transition hover:-translate-y-0.5 hover:shadow-hard"
          aria-label="打开全局搜索"
        >
          <Search className="h-4 w-4 shrink-0 text-muted" />
          <span className="truncate text-xs font-semibold text-muted sm:text-sm">搜索网站、域名或分类…</span>
          <kbd className="ml-auto hidden shrink-0 rounded-md border-2 border-line bg-surfaceAlt px-1.5 py-0.5 font-mono text-[11px] font-bold text-ink md:block">{SEARCH_SHORTCUT_LABEL}</kbd>
        </button>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          {IS_LOCAL_DEV && (
            <button
              type="button"
              onClick={() => openWebsiteModal(currentPage ? { defaultPageId: currentPage.id } : undefined)}
              className="nb-btn-accent h-11 px-3 sm:px-4"
              title="添加网站"
            >
              <Plus className="h-4 w-4 stroke-[3]" />
              <span className="hidden md:inline">添加网站</span>
            </button>
          )}

          {!IS_LOCAL_DEV && <VisitorPreferencesMenu />}

          <button
            type="button"
            className="nb-icon-btn h-11 w-11"
            onClick={() => updateSettings({ theme: effectiveTheme === 'light' ? 'dark' : 'light' })}
            aria-label={effectiveTheme === 'light' ? '切换到深色主题' : '切换到浅色主题'}
            title={effectiveTheme === 'light' ? '深色模式' : '浅色模式'}
          >
            {effectiveTheme === 'light' ? <Moon className="h-4.5 w-4.5" /> : <Sun className="h-4.5 w-4.5 text-lemon" />}
          </button>
        </div>
      </div>
    </header>
  );
}
