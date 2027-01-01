import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '../../utils';

export interface NbSelectOption {
  value: string;
  label: string;
}

interface NbSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: NbSelectOption[];
  id?: string;
  size?: 'sm' | 'md';
  width?: 'full' | 'auto';
  disabled?: boolean;
  ariaLabel?: string;
}

const POPUP_MAX_HEIGHT = 240;

const SIZE_CLASSES = {
  md: 'px-3.5 py-2.5 text-sm',
  sm: 'px-2.5 py-1.5 text-xs',
} as const;

export function NbSelect({
  value,
  onChange,
  options,
  id,
  size = 'md',
  width = 'full',
  disabled,
  ariaLabel,
}: NbSelectProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const optionId = (index: number) => `${listboxId}-option-${index}`;
  const typeaheadRef = useRef<{ value: string; timer: number | null }>({ value: '', timer: null });
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<{ left: number; top: number; width: number } | null>(null);
  const [flipUp, setFlipUp] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const selected = options.find((o) => o.value === value);

  const resetTypeahead = useCallback(() => {
    if (typeaheadRef.current.timer !== null) {
      window.clearTimeout(typeaheadRef.current.timer);
    }
    typeaheadRef.current = { value: '', timer: null };
  }, []);

  useEffect(() => resetTypeahead, [resetTypeahead]);
  useEffect(() => {
    if (!open) resetTypeahead();
  }, [open, resetTypeahead]);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const r = trigger.getBoundingClientRect();
    const spaceBelow = window.innerHeight - r.bottom;
    const shouldFlip = spaceBelow < POPUP_MAX_HEIGHT + 16 && r.top > spaceBelow;
    setFlipUp(shouldFlip);
    setRect({ left: r.left, top: shouldFlip ? r.top : r.bottom, width: r.width });
  }, []);

  useLayoutEffect(() => {
    if (open) updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onScroll = () => updatePosition();
    const onResize = () => setOpen(false);
    document.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open, updatePosition]);

  // 点击弹层外部关闭
  useEffect(() => {
    if (!open) return;
    const handler = (event: MouseEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || popupRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  // 键盘交互；捕获阶段拦截 Escape，避免触发外层 Modal 的关闭
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' ') {
        e.preventDefault();
        const nextValue = `${typeaheadRef.current.value}${e.key.toLowerCase()}`.slice(-12);
        typeaheadRef.current.value = nextValue;
        if (typeaheadRef.current.timer !== null) {
          window.clearTimeout(typeaheadRef.current.timer);
        }
        typeaheadRef.current.timer = window.setTimeout(() => {
          typeaheadRef.current = { value: '', timer: null };
        }, 700);
        const startIndex = nextValue.length === 1 && activeIndex >= 0 ? (activeIndex + 1) % options.length : 0;
        for (let offset = 0; offset < options.length; offset += 1) {
          const index = (startIndex + offset) % options.length;
          if (options[index].label.toLowerCase().startsWith(nextValue)) {
            setActiveIndex(index);
            break;
          }
        }
        return;
      }
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => {
          const delta = e.key === 'ArrowDown' ? 1 : -1;
          return (i + delta + options.length) % options.length;
        });
      } else if (e.key === 'Home') {
        e.preventDefault();
        setActiveIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setActiveIndex(options.length - 1);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (activeIndex >= 0 && activeIndex < options.length) {
          onChange(options[activeIndex].value);
        }
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'Tab') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, activeIndex, options, onChange]);

  // 打开时定位到当前选中项，并随键盘/键入搜索滚动活动项
  useEffect(() => {
    if (!open) return;
    const idx = options.findIndex((o) => o.value === value);
    setActiveIndex(idx >= 0 ? idx : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>('[data-active="true"]');
    el?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  const handleToggle = () => {
    if (disabled) return;
    setOpen((v) => !v);
  };

  const handlePick = (val: string) => {
    onChange(val);
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        id={id}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={open && activeIndex >= 0 && activeIndex < options.length ? optionId(activeIndex) : undefined}
        onClick={handleToggle}
        className={cn(
          'flex items-center justify-between gap-2 rounded-input border border-line bg-surface text-left font-medium text-ink transition-colors hover:border-line-strong hover:bg-surfaceAlt focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent-soft-strong disabled:cursor-not-allowed disabled:opacity-60',
          width === 'auto' ? 'w-auto' : 'w-full',
          SIZE_CLASSES[size],
          open && 'border-accent bg-surfaceAlt',
        )}
      >
        <span className={cn('truncate', !selected && 'text-muted')}>{selected?.label ?? '请选择'}</span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted transition-transform duration-200', open && 'rotate-180')} />
      </button>

      {open && rect && createPortal(
        <div
          ref={popupRef}
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel || '选项列表'}
          className="fixed z-[120] animate-pop-in rounded-card border border-line bg-surface text-ink shadow-lg"
          style={{
            left: rect.left,
            width: Math.max(rect.width, 160),
            ...(flipUp
              ? { bottom: window.innerHeight - rect.top, transform: 'translateY(-4px)' }
              : { top: rect.top, transform: 'translateY(4px)' }),
          }}
        >
          <div ref={listRef} className="max-h-60 overflow-y-auto rounded-card p-1.5">
            {options.map((opt, i) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  id={optionId(i)}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-selected={isSelected}
                  data-active={i === activeIndex}
                  onMouseEnter={() => setActiveIndex(i)}
                  onMouseDown={(e) => {
                    // 在 mousedown 阶段完成选择，避免被外层的点击外部关闭逻辑先卸载
                    e.preventDefault();
                    handlePick(opt.value);
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-btn px-2.5 py-2 text-left text-sm font-medium transition-colors',
                    i === activeIndex ? 'bg-surfaceAlt' : 'bg-transparent',
                    isSelected && 'bg-accent-soft font-semibold text-accent',
                  )}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
