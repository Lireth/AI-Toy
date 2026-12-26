import { useCallback, useEffect, useState } from 'react';
import { IS_LOCAL_DEV } from '../constants';

export type Route =
  | { name: 'home' }
  | { name: 'page'; pageId: string }
  | { name: 'stats' }
  | { name: 'settings' };

function parseHash(hash: string): Route {
  const clean = hash.replace(/^#/, '') || '/';
  const segments = clean.split('/').filter(Boolean);
  if (segments[0] === 'page' && segments[1]) return { name: 'page', pageId: decodeURIComponent(segments[1]) };
  if (segments[0] === 'stats') return { name: 'stats' };
  if (segments[0] === 'settings') return IS_LOCAL_DEV ? { name: 'settings' } : { name: 'home' };
  return { name: 'home' };
}

export function useHashRoute() {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));

  useEffect(() => {
    const normalizeHash = () => {
      const firstSegment = (window.location.hash.replace(/^#/, '') || '/').split('/').filter(Boolean)[0];
      if (!IS_LOCAL_DEV && firstSegment === 'settings') {
        window.history.replaceState(null, '', '#/');
      }
    };
    const onChange = () => {
      normalizeHash();
      setRoute(parseHash(window.location.hash));
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    };
    onChange();
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const navigate = useCallback((next: Route) => {
    const target =
      next.name === 'home'
        ? '#/'
        : next.name === 'page'
          ? `#/page/${encodeURIComponent(next.pageId)}`
          : `#/${next.name}`;
    if (window.location.hash === target) {
      setRoute(next);
      const reducedMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
    } else {
      window.location.hash = target;
    }
  }, []);

  return { route, navigate };
}
