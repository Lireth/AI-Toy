import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '../../utils';

type ToastType = 'success' | 'error' | 'info';

interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastItem {
  id: number;
  message: string;
  type: ToastType;
  action?: ToastAction;
}

interface ToastContextValue {
  toast: (message: string, type?: ToastType, action?: ToastAction) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast 必须在 ToastProvider 内使用');
  return ctx;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback((message: string, type: ToastType = 'success', action?: ToastAction) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setItems((prev) => [...prev.slice(-3), { id, message, type, action }]);
    window.setTimeout(() => dismiss(id), action ? 6000 : 3400);
  }, [dismiss]);

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-20 right-4 z-[100] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2.5 lg:bottom-5" aria-live="polite">
        {items.map((item) => {
          const tone =
            item.type === 'error'
              ? 'border-danger text-danger'
              : item.type === 'info'
                ? 'border-accent-border text-accent'
                : 'border-line text-success';
          const Icon = item.type === 'error' ? AlertTriangle : item.type === 'info' ? Info : CheckCircle2;
          return (
            <div
              key={item.id}
              className={cn('pointer-events-auto flex animate-pop-in items-start gap-3 rounded-card border bg-surface p-3.5 text-ink shadow-lg', tone)}
              role={item.type === 'error' ? 'alert' : 'status'}
            >
              <Icon className="mt-0.5 h-5 w-5 shrink-0" />
              <p className="flex-1 text-sm font-medium leading-snug text-ink">{item.message}</p>
              {item.action && (
                <button
                  type="button"
                  onClick={() => {
                    item.action?.onClick();
                    dismiss(item.id);
                  }}
                  className="shrink-0 rounded-btn border border-line px-2 py-0.5 text-xs font-semibold text-ink transition-colors hover:bg-surfaceAlt"
                >
                  {item.action.label}
                </button>
              )}
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                className="rounded-md p-0.5 text-muted transition-colors hover:bg-surfaceAlt hover:text-ink"
                aria-label="关闭提示"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
