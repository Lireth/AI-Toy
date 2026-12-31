import type { ReactNode } from 'react';
import { getContrastText } from '../../utils';

interface PageHeaderProps {
  title: string;
  eyebrow: string;
  description?: string;
  color: string;
  icon: ReactNode;
  actions?: ReactNode;
}

/** 统一的彩色页面横幅：图标、英文眉标、标题、描述与操作区 */
export function PageHeader({ title, eyebrow, description, color, icon, actions }: PageHeaderProps) {
  const foreground = getContrastText(color);
  return (
    <section
      className="relative overflow-hidden rounded-3xl border-2 border-[#171717] p-6 shadow-[5px_5px_0_#171717] sm:p-7"
      style={{ backgroundColor: color, color: foreground }}
    >
      <div className="relative z-10 flex flex-wrap items-start justify-between gap-5">
        <div className="flex min-w-0 items-start gap-4 sm:items-center">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 border-[#171717] bg-white text-[#171717] shadow-[3px_3px_0_#171717] sm:h-20 sm:w-20">
            {icon}
          </div>
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-bold tracking-widest opacity-75">{eyebrow}</p>
            <h1 className="mt-1 text-3xl font-black tracking-tight sm:text-4xl">{title}</h1>
            {description && <p className="mt-1.5 max-w-2xl text-sm font-semibold opacity-80">{description}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </section>
  );
}
