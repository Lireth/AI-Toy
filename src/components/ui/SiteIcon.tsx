import { useEffect, useMemo, useState } from 'react';
import { cn, getFaviconUrl, getSiteInitial, hexToRgba } from '../../utils';

interface SiteIconProps {
  name: string;
  url: string;
  icon?: string;
  size?: 'sm' | 'md' | 'lg';
  accentColor?: string;
  className?: string;
}

export function SiteIcon({ name, url, icon = '', size = 'md', accentColor = '#FFE15A', className }: SiteIconProps) {
  const isCustomImage = /^(https?:|data:image\/|blob:)/i.test(icon.trim());
  const sources = useMemo(() => {
    const domain = url ? (() => { try { return new URL(url).hostname; } catch { return ''; } })() : '';
    const list: string[] = [];
    if (isCustomImage) list.push(icon.trim());
    if (domain) list.push(`https://icons.duckduckgo.com/ip3/${encodeURIComponent(domain)}.ico`);
    list.push(getFaviconUrl(url, size === 'lg' ? 128 : 64));
    return Array.from(new Set(list));
  }, [icon, isCustomImage, url, size]);

  const [sourceIndex, setSourceIndex] = useState(0);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);

  useEffect(() => {
    setSourceIndex(0);
    setLoadedSrc(null);
  }, [icon, url]);

  const dim = size === 'sm' ? 'h-9 w-9 rounded-lg text-sm' : size === 'lg' ? 'h-16 w-16 rounded-2xl text-2xl' : 'h-12 w-12 rounded-xl text-lg';
  const innerDim = size === 'sm' ? 'h-5 w-5' : size === 'lg' ? 'h-10 w-10' : 'h-7 w-7';
  const isEmoji = icon && !isCustomImage && Array.from(icon.trim()).length <= 4;
  const currentSrc = sources[sourceIndex];

  return (
    <div
      className={cn('relative flex shrink-0 items-center justify-center overflow-hidden border-2 border-line font-black text-[#171717] select-none', dim, className)}
      style={{ backgroundColor: isEmoji ? '#FFFFFF' : hexToRgba(accentColor, 0.55) }}
      aria-hidden="true"
    >
      {isEmoji ? (
        <span className={size === 'lg' ? 'text-3xl' : size === 'sm' ? 'text-lg' : 'text-2xl'}>{icon}</span>
      ) : (
        <span>{getSiteInitial(name, url)}</span>
      )}

      {!isEmoji && currentSrc && (
        <div className={cn('absolute inset-0 flex items-center justify-center', loadedSrc === currentSrc ? 'bg-white' : '')}>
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
