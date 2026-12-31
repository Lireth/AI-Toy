import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn, getContrastText } from '../../utils';
import { isTopModal, pushModal, removeModal } from './modalStack';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  eyebrow?: string;
  accentColor?: string;
  maxWidth?: string;
  children: ReactNode;
  footer?: ReactNode;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function getFocusableElements(panel: HTMLElement | null): HTMLElement[] {
  if (!panel) return [];
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) =>
      !element.hasAttribute('hidden') &&
      element.getAttribute('aria-hidden') !== 'true' &&
      (element.offsetParent !== null || element === document.activeElement),
  );
}

export function Modal({ open, onClose, title, subtitle, eyebrow, accentColor, maxWidth = 'max-w-xl', children, footer }: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const modalIdRef = useRef<symbol | null>(null);
  if (modalIdRef.current === null) modalIdRef.current = Symbol('modal');
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const titleId = useId();
  const subtitleId = useId();
  const accentForeground = accentColor ? getContrastText(accentColor) : undefined;

  useEffect(() => {
    if (!open) return;
    const modalId = modalIdRef.current!;
    pushModal(modalId);
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const timer = window.setTimeout(() => {
      const autofocus = panelRef.current?.querySelector<HTMLElement>('[data-autofocus]');
      const firstInput = panelRef.current?.querySelector<HTMLElement>(
        'input:not([type="hidden"]), textarea, select, button',
      );
      (autofocus || firstInput)?.focus();
    }, 30);

    const onKeyDown = (e: KeyboardEvent) => {
      if (!isTopModal(modalId)) return;
      if (e.key === 'Tab') {
        const focusable = getFocusableElements(panelRef.current);
        if (!focusable.length) {
          e.preventDefault();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (e.shiftKey) {
          if (active === first || !panelRef.current?.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last || !panelRef.current?.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      } else if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
      removeModal(modalId);
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={subtitle ? subtitleId : undefined}
    >
      <div className="absolute inset-0 bg-[#171717]/55 backdrop-blur-[2px] animate-fade-up" onMouseDown={onClose} />
      <div
        ref={panelRef}
        className={cn(
          'relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl border-2 border-line bg-surface text-ink shadow-hard-lg animate-pop-in',
          maxWidth,
        )}
      >
        <div
          className="flex items-start gap-3 border-b-2 border-line px-5 py-4 sm:px-6"
          style={accentColor ? { backgroundColor: accentColor, color: accentForeground } : undefined}
        >
          <div className="min-w-0 flex-1">
            {eyebrow && <p className="mb-1 font-mono text-[11px] font-bold uppercase tracking-widest opacity-80">{eyebrow}</p>}
            <h2 id={titleId} className={cn('font-display text-xl font-black tracking-tight sm:text-2xl', !accentColor && 'text-ink')}>{title}</h2>
            {subtitle && (
              <p id={subtitleId} className={cn('mt-1 text-xs font-medium sm:text-sm', accentColor ? 'opacity-80' : 'text-muted')}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className={cn('nb-icon-btn h-9 w-9 shrink-0', accentColor && 'bg-[#FFFFFF] text-[#171717] border-[#171717]')}
            aria-label="关闭弹窗"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-3 border-t-2 border-line bg-surfaceAlt px-5 py-3.5 sm:px-6">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
