import { Menu, Moon, Plus, Search, Sun } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { useUiStore } from '../../stores/useUiStore';
import type { Route } from '../../hooks/useHashRoute';
import { IS_LOCAL_DEV } from '../../constants';

export function Topbar({ route }: { route: Route }) {
  const pages = useAppStore((s) => s.data.pages);
  const settings = useAppStore((s) => s.data.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const openWebsiteModal = useUiStore((s) => s.openWebsiteModal);
  const setSearchOpen = useUiStore((s) => s.setSearchOpen);
  const setMobileSidebarOpen = useUiStore((s) => s.setMobileSidebarOpen);
  const setProfileOpen = useUiStore((s) => s.setProfileOpen);

  const currentPage = route.name === 'page' ? pages.find((p) => p.id === route.pageId) : undefined;
  const titleMap: Record<string, { title: string; eyebrow: string }> = {
    home: { title: '首页仪表盘', eyebrow: 'DASHBOARD' },
    favorites: { title: '我的收藏夹', eyebrow: 'FAVORITES' },
    stats: { title: '访问统计', eyebrow: 'ANALYTICS' },
    settings: { title: '外观设置', eyebrow: 'APPEARANCE' },
  };
  const meta = route.name === 'page'
    ? { title: currentPage?.name || '资源页面', eyebrow: 'COLLECTION SPACE' }
    : titleMap[route.name] || titleMap.home;

  return (
    <header className="sticky top-0 z-30 border-b-2 border-line bg-paper/95 backdrop-blur-md">
      <div className="flex h-[76px] items-center gap-3 px-4 sm:gap-4 sm:px-6 lg:px-8">
        <button type="button" className="nb-icon-btn h-10 w-10 lg:hidden" onClick={() => setMobileSidebarOpen(true)} aria-label="打开侧边栏">
          <Menu className="h-5 w-5" />
        </button>

        <div className="min-w-0 shrink-0 sm:w-40 lg:w-52">
          <p className="hidden font-mono text-[10px] font-bold tracking-widest text-muted sm:block">{meta.eyebrow}</p>
          <h1 className="truncate font-display text-lg font-black tracking-tight text-ink sm:text-xl">{meta.title}</h1>
        </div>

        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="group flex h-11 min-w-0 flex-1 max-w-xl items-center gap-2.5 rounded-xl border-2 border-line bg-surface px-3.5 text-left shadow-hard-sm transition hover:-translate-y-0.5 hover:shadow-hard"
          aria-label="打开全局搜索"
        >
          <Search className="h-4 w-4 shrink-0 text-muted" />
          <span className="truncate text-xs font-semibold text-muted sm:text-sm">搜索网站、域名或分类…</span>
          <kbd className="ml-auto hidden shrink-0 rounded-md border-2 border-line bg-surfaceAlt px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink md:block">Ctrl K</kbd>
        </button>

        <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
          {IS_LOCAL_DEV && (
            <>
              <button
                type="button"
                onClick={() => openWebsiteModal(currentPage ? { defaultPageId: currentPage.id } : undefined)}
                className="nb-btn-accent h-11 px-3 sm:px-4"
                title="添加网站"
              >
                <Plus className="h-4 w-4 stroke-[3]" />
                <span className="hidden md:inline">添加网站</span>
              </button>

              <button
                type="button"
                className="nb-icon-btn h-11 w-11"
                onClick={() => updateSettings({ theme: settings.theme === 'light' ? 'dark' : 'light' })}
                aria-label={settings.theme === 'light' ? '切换到深色主题' : '切换到浅色主题'}
                title={settings.theme === 'light' ? '深色模式' : '浅色模式'}
              >
                {settings.theme === 'light' ? <Moon className="h-4.5 w-4.5" /> : <Sun className="h-4.5 w-4.5 text-lemon" />}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            className="flex h-11 items-center gap-2 rounded-xl border-2 border-line bg-surface px-1.5 text-ink shadow-hard-sm transition hover:-translate-y-0.5 sm:pr-3"
            title="个人资料与数据备份"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border-2 border-[#171717] bg-lemon text-base leading-none">{settings.avatarEmoji}</span>
            <span className="hidden max-w-24 truncate text-xs font-black xl:block">{settings.nickname}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
