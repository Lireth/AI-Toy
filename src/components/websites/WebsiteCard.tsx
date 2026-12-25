import { useState, useRef } from 'react';
import type { CSSProperties } from 'react';
import type { DraggableAttributes } from '@dnd-kit/core';
import type { SyntheticListenerMap } from '@dnd-kit/core/dist/hooks/utilities';
import {
  ArrowUpRight,
  Edit3,
  FolderInput,
  Github,
  GripVertical,
  MoreHorizontal,
  Pin,
  Trash2,
} from 'lucide-react';
import type { Website } from '../../types';
import { useAppStore } from '../../stores/useAppStore';
import { useUiStore } from '../../stores/useUiStore';
import { useToast } from '../ui/Toast';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { SiteIcon } from '../ui/SiteIcon';
import { useClickOutside } from '../../hooks/useClickOutside';
import { IS_LOCAL_DEV } from '../../constants';
import { cn, formatRelativeTime, getDomain } from '../../utils';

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
}

export function WebsiteCard({
  website,
  accentColor = '#FFE15A',
  showCategory = false,
  compact = false,
  dragAttributes,
  dragListeners,
  dragStyle,
  innerRef,
  isDragging,
  sortableEnabled = false,
}: WebsiteCardProps) {
  const pages = useAppStore((s) => s.data.pages);
  const categories = useAppStore((s) => s.data.categories);
  const density = useAppStore((s) => s.data.settings.density);
  const togglePinned = useAppStore((s) => s.togglePinned);
  const moveWebsiteCategory = useAppStore((s) => s.moveWebsiteCategory);
  const deleteWebsite = useAppStore((s) => s.deleteWebsite);
  const recordVisit = useAppStore((s) => s.recordVisit);
  const openWebsiteModal = useUiStore((s) => s.openWebsiteModal);
  const { toast } = useToast();

  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useClickOutside(menuRef, () => setMenuOpen(false), menuOpen);

  const page = pages.find((p) => p.id === website.pageId);
  const category = categories.find((c) => c.id === website.categoryId);
  const isCompact = compact || density === 'compact';

  return (
    <>
      <div
        ref={innerRef}
        style={dragStyle}
        className={cn(
          'group relative flex flex-col rounded-2xl border-2 border-line bg-surface text-ink transition-all duration-150',
          isDragging ? 'z-30 rotate-1 opacity-90 shadow-hard-lg' : 'shadow-hard hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-hard-hover',
        )}
      >
        <a
          href={website.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => recordVisit(website.id)}
          className={cn('block flex-1 rounded-t-2xl focus:outline-none', isCompact ? 'p-3.5' : 'p-4')}
        >
          <div className="flex items-start gap-3.5">
            <SiteIcon name={website.name} url={website.url} icon={website.icon} size={isCompact ? 'sm' : 'md'} accentColor={accentColor} />
            <div className="min-w-0 flex-1 pr-1">
              <div className="flex items-center gap-1.5">
                <h4 className="truncate text-[15px] font-black tracking-tight text-ink">{website.name}</h4>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted transition group-hover:text-ink group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </div>
              <p className="mt-0.5 font-mono text-[10px] font-bold text-muted">{getDomain(website.url)}</p>
            </div>
          </div>
          <p className={cn('mt-3 text-xs leading-relaxed text-muted', isCompact ? 'line-clamp-1' : 'line-clamp-2 min-h-[2.25rem]')}>
            {website.description || (IS_LOCAL_DEV ? '这个网站还没有描述，点击编辑补充一句话介绍。' : '这个网站还没有描述。')}
          </p>

          {showCategory && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <span className="nb-tag bg-surfaceAlt text-ink">{page?.name || '未知页面'}</span>
              <span className="nb-tag border-line/50 bg-surface text-muted">{category?.name || '未分类'}</span>
            </div>
          )}
        </a>

        <div className="flex items-center justify-between gap-1 border-t-2 border-line/10 px-3 py-2">
          <div className="flex items-center gap-1">
            {website.githubUrl && (
              <a
                href={website.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="flex h-7 items-center gap-1.5 rounded-md bg-surfaceAlt px-2 font-mono text-[10px] font-bold text-ink transition hover:bg-lemon hover:text-[#171717]"
                title={`查看 ${website.name} 的开源仓库`}
                aria-label={`查看 ${website.name} 的开源仓库`}
              >
                <Github className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">OPEN SOURCE</span>
              </a>
            )}
            {IS_LOCAL_DEV && (
              <button
                type="button"
                onClick={() => togglePinned(website.id)}
                className={cn('flex h-7 w-7 items-center justify-center rounded-md transition', website.isPinned ? 'bg-lemon text-[#171717]' : 'text-muted hover:bg-surfaceAlt hover:text-ink')}
                title={website.isPinned ? '取消常用' : '设为常用网站'}
                aria-label={website.isPinned ? '取消常用' : '设为常用网站'}
              >
                <Pin className={cn('h-3.5 w-3.5', website.isPinned && 'fill-current')} />
              </button>
            )}
            <span className="ml-1 hidden font-mono text-[10px] font-semibold text-muted sm:inline" title={`累计访问 ${website.visitCount} 次`}>
              {website.visitCount > 0 ? `${website.visitCount} 次` : formatRelativeTime(website.lastVisitedAt)}
            </span>
          </div>

          {IS_LOCAL_DEV && (
            <div className="flex items-center gap-1">
              {sortableEnabled && dragListeners && (
              <button
                type="button"
                className="flex h-7 w-7 cursor-grab touch-none items-center justify-center rounded-md text-muted hover:bg-surfaceAlt hover:text-ink active:cursor-grabbing"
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
                onClick={() => setMenuOpen((v) => !v)}
                className={cn('flex h-7 w-7 items-center justify-center rounded-md transition', menuOpen ? 'bg-surfaceAlt text-ink' : 'text-muted hover:bg-surfaceAlt hover:text-ink')}
                aria-label={`更多操作：${website.name}`}
                aria-expanded={menuOpen}
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>

              {menuOpen && (
                <div className="absolute bottom-9 right-0 z-40 w-56 rounded-xl border-2 border-line bg-surface p-1.5 text-ink shadow-hard-lg animate-pop-in">
                  <button
                    type="button"
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-bold hover:bg-surfaceAlt"
                    onClick={() => { openWebsiteModal({ websiteId: website.id }); setMenuOpen(false); }}
                  >
                    <Edit3 className="h-3.5 w-3.5" /> 编辑网站信息
                  </button>
                  <div className="px-3 py-2">
                    <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-muted">
                      <FolderInput className="h-3.5 w-3.5" /> 快速移动到分类
                    </label>
                    <select
                      className="w-full rounded-lg border-2 border-line bg-surface px-2 py-1.5 text-xs font-semibold text-ink"
                      value={website.categoryId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        if (nextId !== website.categoryId) {
                          moveWebsiteCategory(website.id, nextId);
                          const target = categories.find((c) => c.id === nextId);
                          toast(`已移动到「${target?.name || '目标分类'}」`);
                        }
                        setMenuOpen(false);
                      }}
                    >
                      {[...categories]
                        .sort((a, b) => (a.pageId === website.pageId ? -1 : 0) - (b.pageId === website.pageId ? -1 : 0))
                        .map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {pages.find((p) => p.id === cat.pageId)?.name} / {cat.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="my-1 border-t border-line/15" />
                  <button
                    type="button"
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-bold text-red-600 hover:bg-coral/15 dark:text-red-300"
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
            toast(`已删除网站「${website.name}」`);
            setConfirmDelete(false);
          }}
          title={`删除「${website.name}」？`}
          description="网站将从所属分类、常用网站和首页模块中移除，对应的本地访问记录也会一并清除。此操作无法撤销。"
        />
      )}
    </>
  );
}
