import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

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
      <div className="pointer-events-none fixed bottom-5 right-4 z-[100] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2.5" aria-live="polite">
        {items.map((item) => {
          const style =
            item.type === 'error'
              ? 'bg-coral text-[#171717]'
              : item.type === 'info'
                ? 'bg-[#5478F5] text-white'
                : 'bg-lemon text-[#171717]';
          const Icon = item.type === 'error' ? AlertTriangle : item.type === 'info' ? Info : CheckCircle2;
          return (
            <div
              key={item.id}
              className={`pointer-events-auto flex animate-pop-in items-start gap-3 rounded-xl border-2 border-line p-3.5 shadow-hard ${style}`}
              role={item.type === 'error' ? 'alert' : 'status'}
            >
              <Icon className="mt-0.5 h-5 w-5 shrink-0 stroke-[2.6]" />
              <p className="flex-1 text-sm font-bold leading-snug">{item.message}</p>
              {item.action && (
                <button
                  type="button"
                  onClick={() => {
                    item.action?.onClick();
                    dismiss(item.id);
                  }}
                  className="shrink-0 rounded-md border-2 border-current px-2 py-0.5 text-xs font-black transition hover:bg-black/10"
                >
                  {item.action.label}
                </button>
              )}
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                className="rounded p-0.5 transition hover:bg-black/10"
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
