import {
  createId,
  formatDateTime,
  isValidDateTimeString,
  normalizeTags,
  normalizeUrl,
} from '../shared/workspaceSchema.mjs';

export { createId, formatDateTime, isValidDateTimeString, normalizeTags, normalizeUrl };

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function getDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return url;
  }
}

export function getFaviconUrl(url: string, size = 64): string {
  const endpoint = `/api/favicon?url=${encodeURIComponent(url)}&size=${size}`;
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${endpoint}`;
  }
  return endpoint;
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return `rgba(255, 225, 90, ${alpha})`;
  return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
}

export function getContrastText(hex: string): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return '#171717';
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.58 ? '#171717' : '#FFFFFF';
}

export function formatDate(date: Date | number = new Date()): string {
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  }).format(new Date(date));
}

export function formatDateKey(timestamp: number): string {
  const d = new Date(timestamp);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatTime(timestamp: number): string {
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(timestamp));
}

export function formatRelativeTime(timestamp: number | null): string {
  if (!timestamp) return '尚未访问';
  const diff = Date.now() - timestamp;
  if (diff < 60_000) return '刚刚访问';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)} 天前`;
  return formatTime(timestamp).slice(0, 5);
}

export function getSiteInitial(name: string, url: string): string {
  const trimmed = name.trim();
  if (trimmed) {
    const first = Array.from(trimmed)[0];
    return /[a-z]/i.test(first) ? first.toUpperCase() : first;
  }
  return getDomain(url).charAt(0).toUpperCase() || 'A';
}

export function titleFromDomain(url: string): string {
  const domain = getDomain(url);
  const first = domain.split('.')[0] || domain;
  return first.charAt(0).toUpperCase() + first.slice(1);
}
