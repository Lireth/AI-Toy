import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { DraggableAttributes } from '@dnd-kit/core';
import type { SyntheticListenerMap } from '@dnd-kit/core/dist/hooks/utilities';
import {
  Activity,
  ArrowUpRight,
  Building2,
  Check,
  Edit3,
  FolderInput,
  Github,
  GripVertical,
  Loader2,
  MoreHorizontal,
  Pin,
  RefreshCw,
  Star,
  Trash2,
} from 'lucide-react';
import type { Category, Page, Website } from '../../types';
import { useAppStore } from '../../stores/useAppStore';
import { useUiStore } from '../../stores/useUiStore';
import { useToast } from '../ui/Toast';
import { useUndoSnapshotToast } from '../../hooks/useUndoSnapshotToast';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { NbSelect } from '../ui/NbSelect';
import { SiteIcon } from '../ui/SiteIcon';
import { useClickOutside } from '../../hooks/useClickOutside';
import { IS_LOCAL_DEV } from '../../constants';
import { checkWebsiteLink, healthFromResult } from '../../services/linkHealth';
import { cn, formatDateTime, formatRelativeTime, getDomain, hexToRgba } from '../../utils';

const EMPTY_PAGES: Page[] = [];
const EMPTY_CATEGORIES: Category[] = [];

export const WEBSITE_CARD_WIDTH = 272;
export const WEBSITE_CARD_HEIGHT = { comfortable: 212, compact: 180 } as const;

interface WebsiteCardProps {
  website: Website;
  accentColor?: string;
  showCategory?: boolean;
  compact?: boolean;
  dragAttributes?: DraggableAttributes;
  dragListeners?: SyntheticListenerMap;
  dragStyle?: CSSProperties;
  innerRef?: (node: HTMLElement | null) => void;
  isDragging?: boolean;
  sortableEnabled?: boolean;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
}

export function WebsiteCard({
  website,
  accentColor = '#6577D8',
  showCategory = false,
  compact = false,
  dragAttributes,
  dragListeners,
  dragStyle,
  innerRef,
  isDragging,
  sortableEnabled = false,
  selectable = false,
  selected = false,
  onToggleSelect,
}: WebsiteCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPlacement, setMenuPlacement] = useState<'up' | 'down'>('up');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [checkingLink, setCheckingLink] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const page = useAppStore((s) => s.data.pages.find((p) => p.id === website.pageId));
  const category = useAppStore((s) => s.data.categories.find((c) => c.id === website.categoryId));
  const menuPages = useAppStore((s) => (menuOpen ? s.data.pages : null)) ?? EMPTY_PAGES;
  const menuCategories = useAppStore((s) => (menuOpen ? s.data.categories : null)) ?? EMPTY_CATEGORIES;
  const density = useAppStore((s) => s.data.settings.density);
  const moveWebsiteCategory = useAppStore((s) => s.moveWebsiteCategory);
  const deleteWebsite = useAppStore((s) => s.deleteWebsite);
  const updateWebsite = useAppStore((s) => s.updateWebsite);
  const updateWebsiteHealth = useAppStore((s) => s.updateWebsiteHealth);
  const recordVisit = useAppStore((s) => s.recordVisit);
  const openWebsiteModal = useUiStore((s) => s.openWebsiteModal);
  const { toast } = useToast();
  const notifyWithUndo = useUndoSnapshotToast();
  useClickOutside(menuRef, () => setMenuOpen(false), menuOpen);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const toggleMenu = () => {
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }
    const rect = menuRef.current?.getBoundingClientRect();
    if (rect) {
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      setMenuPlacement(spaceBelow >= 260 || spaceBelow >= spaceAbove ? 'down' : 'up');
    }
    setMenuOpen(true);
  };

  const isCompact = compact || density === 'compact';

  const handleCheckLink = async () => {
    if (checkingLink) return;
    setCheckingLink(true);
    try {
      const result = await checkWebsiteLink(website.url);
      updateWebsiteHealth(website.id, healthFromResult(result));
      toast(
        result.ok
          ? `「${website.name}」链接正常${result.statusCode ? `（HTTP ${result.statusCode}）` : ''}`
          : `「${website.name}」链接异常${result.statusCode ? `（HTTP ${result.statusCode}）` : result.error ? `（${result.error}）` : ''}`,
        result.ok ? 'success' : 'error',
      );
    } finally {
      setCheckingLink(false);
    }
  };

  const handleUseFinalUrl = () => {
    if (!website.healthFinalUrl || website.healthFinalUrl === website.url) return;
    updateWebsite(website.id, { url: website.healthFinalUrl });
    toast(`已将「${website.name}」更新为最新地址`);
    setMenuOpen(false);
  };

  const healthDot =
    website.healthStatus === 'ok'
      ? 'bg-success'
      : website.healthStatus === 'broken'
        ? 'bg-danger'
        : 'bg-subtle';
  const healthTitle = `链接状态：${
    website.healthStatus === 'ok' ? '正常' : website.healthStatus === 'broken' ? '失效' : '未知'
  }${website.healthCheckedAt ? `（上次检测 ${formatDateTime(website.healthCheckedAt)}）` : ''}`;

  return (
    <>
      <div
        ref={innerRef}
        style={{
          width: WEBSITE_CARD_WIDTH,
          maxWidth: '100%',
          height: isCompact ? WEBSITE_CARD_HEIGHT.compact : WEBSITE_CARD_HEIGHT.comfortable,
          ...dragStyle,
        }}
        className={cn(
          'group relative flex shrink-0 flex-col rounded-card border border-line bg-surface text-ink transition-all duration-150',
          isDragging
            ? 'z-30 rotate-1 opacity-90 shadow-lg'
            : 'shadow-xs hover:-translate-y-0.5 hover:border-line-strong hover:shadow-md',
          selected && 'border-accent ring-2 ring-accent-soft-strong',
        )}
      >
        {selectable && (
          <button
            type="button"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onToggleSelect?.();
            }}
            className={cn(
              'absolute right-2.5 top-2.5 z-20 flex h-5 w-5 items-center justify-center rounded-tag border transition-colors',
              selected ? 'border-accent bg-accent-solid text-accent-fg' : 'border-line bg-surface text-transparent hover:border-line-strong',
            )}
            aria-pressed={selected}
            aria-label={selected ? `取消选择 ${website.name}` : `选择 ${website.name}`}
          >
            <Check className="h-3.5 w-3.5 stroke-[3]" />
          </button>
        )}
        <a
          href={website.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(event) => {
            if (selectable && onToggleSelect) {
              event.preventDefault();
              onToggleSelect();
              return;
            }
            recordVisit(website.id);
          }}
          onAuxClick={(event) => {
            if (event.button === 1) recordVisit(website.id);
          }}
          className={cn(
            'flex min-h-0 flex-1 flex-col overflow-hidden rounded-t-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent',
            isCompact ? 'p-3.5' : 'p-4',
          )}
        >
          <div className="flex shrink-0 items-start gap-2.5">
            <SiteIcon
              name={website.name}
              url={website.url}
              icon={website.icon}
              size={isCompact ? 'sm' : 'md'}
              accentColor={accentColor}
            />
            <div className="min-w-0 flex-1 pr-1">
              <div className="flex items-center gap-1.5">
                <h4 className="truncate text-[14px] font-semibold tracking-tight text-ink">{website.name}</h4>
                {website.pinned && (
                  <Pin className="h-3 w-3 shrink-0 fill-accent text-accent" aria-label="已置顶" />
                )}
                {website.favorite && (
                  <Star className="h-3 w-3 shrink-0 fill-accent text-accent" aria-label="已收藏" />
                )}
                {!selectable && (
                  <ArrowUpRight className="ml-auto h-3.5 w-3.5 shrink-0 text-subtle transition-colors group-hover:text-ink" />
                )}
              </div>
              <div className="mt-1 flex items-center gap-1.5">
                <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', healthDot)} title={healthTitle} aria-hidden="true" />
                <p className="truncate font-mono text-[11px] font-medium text-muted">{getDomain(website.url)}</p>
              </div>
            </div>
          </div>
          <p
            title={website.description || undefined}
            className={cn(
              'mt-2 shrink-0 text-xs leading-5 text-muted',
              isCompact ? 'line-clamp-1 h-5' : 'line-clamp-2 h-10',
            )}
          >
            {website.description || (IS_LOCAL_DEV ? '这个网站还没有描述，点击编辑补充一句话介绍。' : '这个网站还没有描述。')}
          </p>

          <div className={cn('flex shrink-0 items-center gap-1 overflow-hidden', isCompact ? 'mt-1.5 h-5' : 'mt-2 h-6')}>
            {showCategory && (
              <>
                <span
                  className="inline-flex h-5 shrink-0 items-center rounded-tag px-1.5 text-[11px] font-semibold leading-none text-ink"
                  style={{ backgroundColor: hexToRgba(accentColor, 0.18) }}
                >
                  {page?.name || '未知页面'}
                </span>
                <span className="inline-flex h-5 shrink-0 items-center rounded-tag bg-surfaceAlt px-1.5 text-[11px] font-medium leading-none text-muted">
                  {category?.name || '未分类'}
                </span>
              </>
            )}
            {website.tags.slice(0, showCategory ? 1 : 3).map((tag) => (
              <span
                key={tag}
                className="inline-flex h-5 shrink-0 items-center rounded-tag bg-surfaceAlt px-1.5 text-[11px] font-medium leading-none text-muted"
              >
                #{tag}
              </span>
            ))}
            {website.tags.length > (showCategory ? 1 : 3) && (
              <span className="shrink-0 text-[11px] font-medium text-muted">
                +{website.tags.length - (showCategory ? 1 : 3)}
              </span>
            )}
          </div>
        </a>

        <div className="mt-auto flex h-10 shrink-0 items-center justify-between gap-2 border-t border-line px-3">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
            {website.vendor && (
              <span
                className="inline-flex h-6 max-w-[104px] shrink-0 items-center gap-1 rounded-tag border border-line bg-surfaceAlt px-1.5 text-[11px] font-semibold text-muted"
                title={`厂商：${website.vendor}`}
                aria-label={`厂商：${website.vendor}`}
              >
                <Building2 className="h-3 w-3 shrink-0" />
                <span className="truncate">{website.vendor}</span>
              </span>
            )}
            {website.githubUrl && (
              <a
                href={website.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="flex h-6 shrink-0 items-center gap-1 rounded-tag border border-line bg-surfaceAlt px-1.5 font-mono text-[11px] font-semibold text-muted transition-colors hover:text-ink"
                title={`查看 ${website.name} 的开源仓库`}
                aria-label={`查看 ${website.name} 的开源仓库`}
              >
                <Github className="h-3 w-3" />
                <span className="hidden sm:inline">OPEN SOURCE</span>
              </a>
            )}
            {website.healthStatus === 'broken' && (
              <span
                className="inline-flex h-5 shrink-0 items-center rounded-tag bg-danger-soft px-1.5 text-[11px] font-semibold text-danger"
                title={`最近一次巡检判定为失效${website.healthCheckedAt ? `（${formatDateTime(website.healthCheckedAt)}）` : ''}，可检测或编辑修复`}
              >
                链接失效{website.healthStatusCode ? ` ${website.healthStatusCode}` : ''}
              </span>
            )}
            <span className="truncate font-mono text-[11px] font-medium text-muted" title={`累计访问 ${website.visitCount} 次`}>
              {website.visitCount > 0 ? `${website.visitCount} 次` : formatRelativeTime(website.lastVisitedAt)}
            </span>
          </div>

          {IS_LOCAL_DEV && (
            <div className="flex shrink-0 items-center gap-0.5">
              {sortableEnabled && dragListeners && (
                <button
                  type="button"
                  className="flex h-7 w-7 cursor-grab touch-none items-center justify-center rounded-md text-muted transition-colors hover:bg-surfaceAlt hover:text-ink active:cursor-grabbing"
                  title="拖拽调整顺序"
                  aria-label={`拖拽排序 ${website.name}`}
                  {...dragAttributes}
                  {...dragListeners}
                >
                  <GripVertical className="h-3.5 w-3.5" />
                </button>
              )}
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={toggleMenu}
                  className={cn(
                    'flex h-7 w-7 items-center justify-center rounded-md transition-colors',
                    menuOpen ? 'bg-surfaceAlt text-ink' : 'text-muted hover:bg-surfaceAlt hover:text-ink',
                  )}
                  aria-label={`更多操作：${website.name}`}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    aria-label={`${website.name} 的更多操作`}
                    className={cn(
                      'absolute right-0 z-40 w-56 rounded-card border border-line bg-surface p-1.5 text-ink shadow-lg animate-pop-in',
                      menuPlacement === 'up' ? 'bottom-9' : 'top-9',
                    )}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      disabled={checkingLink}
                      className="flex w-full items-center gap-2.5 rounded-btn px-2.5 py-2 text-left text-xs font-medium text-ink transition-colors hover:bg-surfaceAlt disabled:opacity-60"
                      onClick={() => {
                        setMenuOpen(false);
                        void handleCheckLink();
                      }}
                    >
                      {checkingLink ? <Loader2 className="h-3.5 w-3.5 animate-spin text-muted" /> : <Activity className="h-3.5 w-3.5 text-muted" />} 检测链接状态
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="flex w-full items-center gap-2.5 rounded-btn px-2.5 py-2 text-left text-xs font-medium text-ink transition-colors hover:bg-surfaceAlt"
                      onClick={() => {
                        updateWebsite(website.id, { favorite: !website.favorite });
                        toast(website.favorite ? `已取消收藏「${website.name}」` : `已收藏「${website.name}」`);
                        setMenuOpen(false);
                      }}
                    >
                      <Star className={cn('h-3.5 w-3.5 text-muted', website.favorite && 'fill-accent text-accent')} />
                      {website.favorite ? '取消收藏' : '收藏网站'}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="flex w-full items-center gap-2.5 rounded-btn px-2.5 py-2 text-left text-xs font-medium text-ink transition-colors hover:bg-surfaceAlt"
                      onClick={() => {
                        updateWebsite(website.id, { pinned: !website.pinned });
                        toast(website.pinned ? `已取消置顶「${website.name}」` : `已置顶「${website.name}」`);
                        setMenuOpen(false);
                      }}
                    >
                      <Pin className={cn('h-3.5 w-3.5 text-muted', website.pinned && 'fill-accent text-accent')} />
                      {website.pinned ? '取消置顶' : '置顶网站'}
                    </button>
                    {website.healthFinalUrl && website.healthFinalUrl !== website.url && (
                      <button
                        type="button"
                        role="menuitem"
                        className="flex w-full items-center gap-2.5 rounded-btn px-2.5 py-2 text-left text-xs font-medium text-ink transition-colors hover:bg-surfaceAlt"
                        onClick={handleUseFinalUrl}
                      >
                        <RefreshCw className="h-3.5 w-3.5 text-muted" /> 更新为最新地址
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      className="flex w-full items-center gap-2.5 rounded-btn px-2.5 py-2 text-left text-xs font-medium text-ink transition-colors hover:bg-surfaceAlt"
                      onClick={() => { openWebsiteModal({ websiteId: website.id }); setMenuOpen(false); }}
                    >
                      <Edit3 className="h-3.5 w-3.5 text-muted" /> 编辑网站信息
                    </button>
                    <div className="px-2.5 py-2" role="none">
                      <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-muted">
                        <FolderInput className="h-3.5 w-3.5" /> 快速移动到分类
                      </label>
                      <NbSelect
                        size="sm"
                        ariaLabel="快速移动到分类"
                        value={website.categoryId}
                        onChange={(nextId) => {
                          if (nextId !== website.categoryId) {
                            moveWebsiteCategory(website.id, nextId);
                            const target = menuCategories.find((c) => c.id === nextId);
                            toast(`已移动到「${target?.name || '目标分类'}」`);
                          }
                          setMenuOpen(false);
                        }}
                        options={[...menuCategories]
                          .sort((a, b) => (a.pageId === website.pageId ? -1 : 0) - (b.pageId === website.pageId ? -1 : 0))
                          .map((cat) => ({
                            value: cat.id,
                            label: `${menuPages.find((p) => p.id === cat.pageId)?.name} / ${cat.name}`,
                          }))}
                      />
                    </div>
                    <div className="my-1 border-t border-line" />
                    <button
                      type="button"
                      role="menuitem"
                      className="flex w-full items-center gap-2.5 rounded-btn px-2.5 py-2 text-left text-xs font-medium text-danger transition-colors hover:bg-danger-soft"
                      onClick={() => { setMenuOpen(false); setConfirmDelete(true); }}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> 删除网站
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {IS_LOCAL_DEV && confirmDelete && (
        <ConfirmDialog
          open
          onClose={() => setConfirmDelete(false)}
          onConfirm={() => {
            deleteWebsite(website.id);
            notifyWithUndo(`已删除网站「${website.name}」`, useAppStore.getState().lastSnapshotId);
            setConfirmDelete(false);
          }}
          title={`删除「${website.name}」？`}
          description="网站将从所属分类和首页模块中移除，对应的本地访问记录也会一并清除。操作完成后可在提示中点击“撤销”恢复。"
        />
      )}
    </>
  );
}
