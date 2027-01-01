import type { ReactNode } from 'react';
import { getContrastText, hexToRgba } from '../../utils';

interface PageHeaderProps {
  title: string;
  eyebrow: string;
  description?: string;
  color: string;
  icon: ReactNode;
  actions?: ReactNode;
}

/** 统一的页面标题区：图标、眉标、标题、描述与操作区（瑞士极简，无大面积彩色横幅） */
export function PageHeader({ title, eyebrow, description, color, icon, actions }: PageHeaderProps) {
  return (
    <section className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 items-start gap-3.5">
        <div
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-card border border-line text-[#171717] shadow-xs"
          style={{ backgroundColor: hexToRgba(color, 0.9), color: getContrastText(color) }}
        >
          {icon}
        </div>
        <div className="min-w-0">
          <p className="ui-eyebrow">{eyebrow}</p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">{title}</h1>
          {description && <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </section>
  );
}
