import type { ReactNode } from 'react';
import { Sparkles } from 'lucide-react';

interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
  compact?: boolean;
}

export function EmptyState({ title, description, action, compact = false }: EmptyStateProps) {
  return (
    <div className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-line/50 text-center ${compact ? 'px-4 py-6' : 'px-6 py-10'} bg-surfaceAlt/50`}>
      <div className="mb-3 flex h-11 w-11 rotate-[-6deg] items-center justify-center rounded-xl border-2 border-line bg-lemon text-[#171717] shadow-hard-sm">
        <Sparkles className="h-5 w-5" />
      </div>
      <h4 className="text-sm font-black text-ink">{title}</h4>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
