import { useEffect, useMemo, useState } from 'react';
import { cn, getFaviconUrl, getSiteInitial, hexToRgba } from '../../utils';

interface SiteIconProps {
  name: string;
  url: string;
  icon?: string;
  size?: 'sm' | 'md';
  accentColor?: string;
  className?: string;
}

export function SiteIcon({ name, url, icon = '', size = 'md', accentColor = '#6577D8', className }: SiteIconProps) {
  const isCustomImage = /^(https?:|data:image\/|blob:)/i.test(icon.trim());
  const sources = useMemo(() => {
    const list: string[] = [];
    if (isCustomImage) list.push(icon.trim());
    list.push(getFaviconUrl(url, 64));
    return Array.from(new Set(list));
  }, [icon, isCustomImage, url]);

  const [sourceIndex, setSourceIndex] = useState(0);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);

  useEffect(() => {
    setSourceIndex(0);
    setLoadedSrc(null);
  }, [icon, url]);

  const dim = size === 'sm' ? 'h-9 w-9 rounded-btn text-sm' : 'h-11 w-11 rounded-card text-base';
  const innerDim = size === 'sm' ? 'h-5 w-5' : 'h-6 w-6';
  const isEmoji = icon && !isCustomImage && Array.from(icon.trim()).length <= 4;
  const currentSrc = sources[sourceIndex];

  return (
    <div
      className={cn(
        'relative flex shrink-0 select-none items-center justify-center overflow-hidden border border-line font-semibold text-ink',
        dim,
        className,
      )}
      style={{ backgroundColor: isEmoji ? 'var(--bg-card)' : hexToRgba(accentColor, 0.18) }}
      aria-hidden="true"
    >
      {isEmoji ? (
        <span className={size === 'sm' ? 'text-lg' : 'text-xl'}>{icon}</span>
      ) : (
        <span>{getSiteInitial(name, url)}</span>
      )}

      {!isEmoji && currentSrc && (
        <div className={cn('absolute inset-0 flex items-center justify-center', loadedSrc === currentSrc && 'bg-white')}>
          <img
            src={currentSrc}
            alt=""
            className={cn(innerDim, 'object-contain', loadedSrc === currentSrc ? 'opacity-100' : 'opacity-0')}
            referrerPolicy="no-referrer"
            onLoad={() => setLoadedSrc(currentSrc)}
            onError={() => {
              setLoadedSrc(null);
              setSourceIndex((i) => i + 1);
            }}
          />
        </div>
      )}
    </div>
  );
}
