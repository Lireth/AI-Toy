import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, BarChart3, Home, Menu, Search } from 'lucide-react';
import type { AppData } from '../../types';
import { useAppStore } from '../../stores/useAppStore';
import { useUiStore } from '../../stores/useUiStore';
import { parseExportPayload, serializeExport } from '../../services/storage';
import { loadVisitorPreferences } from '../../services/preferences';
import { applyDocumentTheme } from '../../services/theme';
import { checkWebsitesLinks, getStaleHealthTargets, healthFromResult } from '../../services/linkHealth';
import { useToast } from '../ui/Toast';
import { useUndoSnapshotToast } from '../../hooks/useUndoSnapshotToast';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Modal } from '../ui/Modal';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { WebsiteModal } from '../modals/WebsiteModal';
import { PageModal } from '../modals/PageModal';
import { CategoryModal } from '../modals/CategoryModal';
import { cn } from '../../utils';
import type { Route } from '../../hooks/useHashRoute';
import { IS_LOCAL_DEV, MAX_IMPORT_FILE_BYTES } from '../../constants';

const GlobalSearch = lazy(() =>
  import('../search/GlobalSearch').then((module) => ({ default: module.GlobalSearch })),
);

function MobileNav({ route }: { route: Route }) {
  const setSearchOpen = useUiStore((s) => s.setSearchOpen);
  const setMobileSidebarOpen = useUiStore((s) => s.setMobileSidebarOpen);
  const itemClass = (active: boolean) =>
    cn(
      'flex flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-semibold transition-colors',
      active ? 'text-accent' : 'text-muted hover:text-ink',
    );
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface lg:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      aria-label="移动端导航"
    >
      <div className="flex h-14 items-stretch">
        <a href="#/" className={itemClass(route.name === 'home')} aria-current={route.name === 'home' ? 'page' : undefined}>
          <Home className="h-4.5 w-4.5" />
          首页
        </a>
        <button type="button" onClick={() => setSearchOpen(true)} className={itemClass(false)}>
          <Search className="h-4.5 w-4.5" />
          搜索
        </button>
        <a href="#/stats" className={itemClass(route.name === 'stats')} aria-current={route.name === 'stats' ? 'page' : undefined}>
          <BarChart3 className="h-4.5 w-4.5" />
          统计
        </a>
        <button type="button" onClick={() => setMobileSidebarOpen(true)} className={itemClass(false)}>
          <Menu className="h-4.5 w-4.5" />
          菜单
        </button>
      </div>
    </nav>
  );
}

export function AppLayout({ route, children }: { route: Route; children: ReactNode }) {
  const settings = useAppStore((s) => s.data.settings);
  const storageWarning = useAppStore((s) => s.storageWarning);
  const recoveredFromError = useAppStore((s) => s.recoveredFromError);
  const importData = useAppStore((s) => s.importData);
  const mobileSidebarOpen = useUiStore((s) => s.mobileSidebarOpen);
  const setMobileSidebarOpen = useUiStore((s) => s.setMobileSidebarOpen);
  const searchOpen = useUiStore((s) => s.searchOpen);
  const shortcutsOpen = useUiStore((s) => s.shortcutsOpen);
  const websiteModal = useUiStore((s) => s.websiteModal);
  const pageModal = useUiStore((s) => s.pageModal);
  const categoryModal = useUiStore((s) => s.categoryModal);
  const importRequestCount = useUiStore((s) => s.importRequestCount);
  const { toast } = useToast();
  const notifyWithUndo = useUndoSnapshotToast();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const mobileDrawerRef = useRef<HTMLDivElement>(null);
  const [pendingImport, setPendingImport] = useState<{ data: AppData; fileName: string } | null>(null);
  const [systemTheme, setSystemTheme] = useState<'light' | 'dark'>(() =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light',
  );

  useEffect(() => {
    applyDocumentTheme(settings.theme, settings.accentColor, settings.density, systemTheme);
  }, [settings.theme, settings.accentColor, settings.density, systemTheme]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => {
      const next = event.matches ? 'dark' : 'light';
      setSystemTheme(next);
      if (!IS_LOCAL_DEV) {
        const preference = loadVisitorPreferences().theme;
        if (!preference) useAppStore.getState().applySystemTheme(next);
      }
    };
    media.addEventListener?.('change', onChange);
    return () => media.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    if (!IS_LOCAL_DEV) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const targets = getStaleHealthTargets(useAppStore.getState().data.websites);
      if (!targets.length) return;
      void checkWebsitesLinks(targets, { concurrency: 3 })
        .then((summary) => {
          if (cancelled) return;
          const updates: Record<string, ReturnType<typeof healthFromResult>> = {};
          for (const [id, result] of Object.entries(summary.results)) {
            updates[id] = healthFromResult(result);
          }
          useAppStore.getState().batchUpdateWebsiteHealth(updates);
          console.info(`[AI-Toy] 后台链接巡检完成：正常 ${summary.ok} 个，异常 ${summary.broken} 个`);
        })
        .catch(() => undefined);
    }, 2500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    let pendingG = false;
    let chordTimer: number | null = null;
    const resetChord = () => {
      pendingG = false;
      if (chordTimer !== null) {
        window.clearTimeout(chordTimer);
        chordTimer = null;
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        useUiStore.getState().setSearchOpen(true);
        return;
      }
      if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '/') {
        e.preventDefault();
        useUiStore.getState().setSearchOpen(true);
        return;
      }
      if (useUiStore.getState().searchOpen) return;
      if (pendingG) {
        const key = e.key.toLowerCase();
        resetChord();
        if (key === 'h') {
          e.preventDefault();
          window.location.hash = '#/';
          return;
        }
        if (key === 's') {
          e.preventDefault();
          window.location.hash = '#/stats';
          return;
        }
      }
      if (e.key.toLowerCase() === 'g') {
        pendingG = true;
        if (chordTimer !== null) window.clearTimeout(chordTimer);
        chordTimer = window.setTimeout(() => {
          pendingG = false;
          chordTimer = null;
        }, 1200);
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        useUiStore.getState().setShortcutsOpen(true);
        return;
      }
      if (e.key.toLowerCase() === 'n' && IS_LOCAL_DEV) {
        e.preventDefault();
        useUiStore.getState().openWebsiteModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      resetChord();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (importRequestCount > 0) fileInputRef.current?.click();
  }, [importRequestCount]);

  useEffect(() => {
    setMobileSidebarOpen(false);
  }, [route, setMobileSidebarOpen]);

  useEffect(() => {
    if (!mobileSidebarOpen) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const drawer = mobileDrawerRef.current;
    const focusTarget =
      drawer?.querySelector<HTMLElement>('button[aria-label="关闭菜单"]') ??
      drawer?.querySelector<HTMLElement>('a[href], button');
    focusTarget?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMobileSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (previous?.isConnected) previous.focus();
    };
  }, [mobileSidebarOpen, setMobileSidebarOpen]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      toast(`导入文件超过 ${MAX_IMPORT_FILE_BYTES / 1024 / 1024}MB 限制`, 'error');
      return;
    }
    try {
      const text = await file.text();
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error('文件不是合法的 JSON 格式');
      }
      const parsed = parseExportPayload(json);
      setPendingImport({ data: parsed, fileName: file.name });
    } catch (err) {
      toast(`导入校验未通过：${err instanceof Error ? err.message : '文件格式错误'}`, 'error');
    }
  };

  const pages = useAppStore((s) => s.data.pages);
  const currentPageMissing = route.name === 'page' && !pages.some((p) => p.id === route.pageId);

  useEffect(() => {
    if (currentPageMissing) window.location.hash = '#/';
  }, [currentPageMissing]);

  return (
    <div className="min-h-screen bg-paper text-ink">
      <Sidebar route={route} />

      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-[70] flex lg:hidden" role="dialog" aria-modal="true" aria-label="导航菜单">
          <div className="absolute inset-0 bg-black/40 animate-fade-up" onClick={() => setMobileSidebarOpen(false)} />
          <div ref={mobileDrawerRef} className="relative z-10 animate-slide-in-left" tabIndex={-1}>
            <Sidebar route={route} mobile />
          </div>
        </div>
      )}

      <div className={cn('min-h-screen transition-[padding] duration-200', settings.sidebarCollapsed ? 'lg:pl-sidebar-collapsed' : 'lg:pl-sidebar')}>
        <Topbar route={route} />

        {(storageWarning || recoveredFromError) && (
          <div className="mx-auto w-full max-w-[1440px] px-4 pt-4 sm:px-6 lg:px-8">
            <div className="flex items-start gap-2 rounded-card border border-danger bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-ink">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" />
              {storageWarning || '检测到本地数据曾损坏，已自动备份原始内容并恢复初始数据。'}
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-[1440px] px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:py-7 lg:pb-8">
          <div key={`${route.name}-${route.name === 'page' ? route.pageId : ''}`} className="animate-fade-up">
            {children}
          </div>
        </main>

        <footer className="hidden border-t border-line px-6 py-5 text-center text-[11px] font-medium text-subtle lg:block">
          AI-Toy · 收藏你的数字世界
        </footer>
      </div>

      <MobileNav route={route} />

      {searchOpen && (
        <Suspense fallback={null}>
          <GlobalSearch />
        </Suspense>
      )}

      {shortcutsOpen && (
        <Modal
          open
          onClose={() => useUiStore.getState().setShortcutsOpen(false)}
          title="键盘快捷键"
          eyebrow="KEYBOARD SHORTCUTS"
          maxWidth="max-w-lg"
        >
          <ul className="space-y-2 text-sm">
            {[
              ['Ctrl / ⌘ + K', '打开全局搜索'],
              ['/', '打开全局搜索'],
              ['↑ ↓', '在搜索结果中移动'],
              ['Enter', '执行选中项'],
              ['g h', '返回首页'],
              ['g s', '打开访问统计'],
              ...(IS_LOCAL_DEV ? [['n', '添加网站']] : []),
              ['?', '打开本帮助'],
              ['Esc', '关闭弹窗 / 菜单'],
            ].map(([keys, label]) => (
              <li key={keys} className="flex items-center justify-between gap-3 rounded-btn border border-line bg-surfaceAlt px-3 py-2">
                <span className="font-medium text-ink">{label}</span>
                <kbd className="rounded-tag border border-line bg-surface px-2 py-0.5 font-mono text-[11px] font-semibold text-muted">{keys}</kbd>
              </li>
            ))}
          </ul>
        </Modal>
      )}

      {IS_LOCAL_DEV && websiteModal?.open && (
        <WebsiteModal
          websiteId={websiteModal.websiteId}
          defaultPageId={websiteModal.defaultPageId}
          defaultCategoryId={websiteModal.defaultCategoryId}
          initialUrl={websiteModal.initialUrl}
          initialName={websiteModal.initialName}
          onClose={() => useUiStore.getState().closeWebsiteModal()}
        />
      )}
      {IS_LOCAL_DEV && pageModal?.open && (
        <PageModal pageId={pageModal.pageId} onClose={() => useUiStore.getState().closePageModal()} />
      )}
      {IS_LOCAL_DEV && categoryModal?.open && (
        <CategoryModal
          categoryId={categoryModal.categoryId}
          pageId={categoryModal.pageId}
          onClose={() => useUiStore.getState().closeCategoryModal()}
        />
      )}
      <input ref={fileInputRef} type="file" accept=".json,application/json" className="hidden" onChange={handleFileChange} />

      {pendingImport && (
        <ConfirmDialog
          open
          danger={false}
          onClose={() => setPendingImport(null)}
          onConfirm={() => {
            try {
              importData(pendingImport.data);
              notifyWithUndo('数据已成功导入并覆盖当前工作区', useAppStore.getState().lastSnapshotId);
              setPendingImport(null);
            } catch (err) {
              toast(err instanceof Error ? err.message : '导入失败，原有数据未改变', 'error');
              setPendingImport(null);
            }
          }}
          title="确认导入备份数据？"
          description={`来自「${pendingImport.fileName}」的备份包含 ${pendingImport.data.pages.length} 个一级页面、${pendingImport.data.categories.length} 个二级分类、${pendingImport.data.websites.length} 个网站。导入后将完整替换当前浏览器中的数据。`}
          confirmText="确认覆盖导入"
        >
          <button
            type="button"
            className="nb-btn mb-2 w-full text-xs"
            onClick={() => {
              const blob = new Blob([serializeExport(useAppStore.getState().data)], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `ai-toy-before-import-${Date.now()}.json`;
              a.click();
              URL.revokeObjectURL(url);
              toast('当前数据备份已下载');
            }}
          >
            先下载当前数据的备份再导入
          </button>
          <div className="flex items-center gap-2 rounded-btn border border-line bg-accent-soft p-2.5 text-xs font-medium text-muted">
            <AlertTriangle className="h-4 w-4 shrink-0 text-accent" />
            导入失败不会破坏现有数据，校验已通过。
          </div>
        </ConfirmDialog>
      )}
    </div>
  );
}
