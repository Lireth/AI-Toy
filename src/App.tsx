import { lazy, Suspense, useEffect, type ReactNode } from 'react';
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
    <div className="flex min-h-[240px] items-center justify-center font-mono text-xs font-bold tracking-widest text-muted">
      LOADING…
    </div>
  );
}

function RoutedView() {
  const { route } = useHashRoute();

  useEffect(() => {
    void useAppStore.getState().syncGlobalStats();
  }, [route.name]);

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

  return (
    <AppLayout route={route}>
      <Suspense fallback={<RouteFallback />}>{content}</Suspense>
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
