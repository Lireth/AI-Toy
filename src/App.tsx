import { useEffect } from 'react';
import { useHashRoute } from './hooks/useHashRoute';
import { IS_LOCAL_DEV } from './constants';
import { useAppStore } from './stores/useAppStore';
import { AppLayout } from './components/layout/AppLayout';
import { ToastProvider } from './components/ui/Toast';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { DashboardPage } from './pages/DashboardPage';
import { PageView } from './pages/PageView';
import { StatsPage } from './pages/StatsPage';
import { SettingsPage } from './pages/SettingsPage';

function RoutedView() {
  const { route } = useHashRoute();

  useEffect(() => {
    void useAppStore.getState().syncGlobalStats();
  }, [route.name]);

  let content: React.ReactNode;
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

  return <AppLayout route={route}>{content}</AppLayout>;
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
