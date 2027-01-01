import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { useHashRoute } from './hooks/useHashRoute';
import { IS_LOCAL_DEV } from './constants';
import { useAppStore } from './stores/useAppStore';
import { AppLayout } from './components/layout/AppLayout';
import { ToastProvider } from './components/ui/Toast';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { DashboardPage } from './pages/DashboardPage';
import { SettingsPage } from './pages/SettingsPage';

const PageView = lazy(() => import('./pages/PageView').then((module) => ({ default: module.PageView })));
const StatsPage = lazy(() => import('./pages/StatsPage').then((module) => ({ default: module.StatsPage })));

function RouteFallback() {
  return (
    <div className="flex min-h-[240px] items-center justify-center gap-2 text-xs font-medium text-muted">
      <Loader2 className="h-4 w-4 animate-spin" />
      加载中…
    </div>
  );
}

function RoutedView() {
  const { route } = useHashRoute();
  const pages = useAppStore((s) => s.data.pages);

  useEffect(() => {
    void useAppStore.getState().syncGlobalStats();
  }, [route.name]);

  useEffect(() => {
    const baseTitle = 'AI-Toy — 收藏你的数字世界';
    let title = baseTitle;
    if (route.name === 'page') {
      const page = pages.find((p) => p.id === route.pageId);
      if (page) title = `${page.name} · AI-Toy`;
    } else if (route.name === 'stats') {
      title = '访问统计 · AI-Toy';
    } else if (route.name === 'settings') {
      title = '外观设置 · AI-Toy';
    }
    document.title = title;
  }, [route, pages]);

  let content: ReactNode;
  switch (route.name) {
    case 'page':
      content = <PageView pageId={route.pageId} />;
      break;
    case 'stats':
      content = <StatsPage />;
      break;
    case 'settings':
      content = IS_LOCAL_DEV ? <SettingsPage /> : <DashboardPage />;
      break;
    default:
      content = <DashboardPage />;
  }

  const routeKey = `${route.name}-${route.name === 'page' ? route.pageId : ''}`;

  return (
    <AppLayout route={route}>
      <ErrorBoundary
        resetKeys={[routeKey]}
        fallback={(error, reset) => (
          <div className="nb-card p-6">
            <div className="flex flex-wrap items-start gap-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-card bg-danger-soft text-lg font-bold text-danger">!</span>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-semibold text-ink">当前页面出现了一点问题</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  页面渲染异常，侧边栏、导航与已保存的数据不受影响。可以重试或返回首页继续浏览。
                </p>
                <p className="sr-only">{error.message}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" className="nb-btn-accent text-xs" onClick={reset}>重新加载页面</button>
                  <a href="#/" className="nb-btn text-xs">返回首页</a>
                </div>
              </div>
            </div>
          </div>
        )}
      >
        <Suspense fallback={<RouteFallback />}>{content}</Suspense>
      </ErrorBoundary>
    </AppLayout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <RoutedView />
      </ToastProvider>
    </ErrorBoundary>
  );
}
