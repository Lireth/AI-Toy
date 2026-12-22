import { useCallback, useEffect, useState } from 'react';

export type Route =
  | { name: 'home' }
  | { name: 'page'; pageId: string }
  | { name: 'favorites' }
  | { name: 'stats' }
  | { name: 'settings' };

function parseHash(hash: string): Route {
  const clean = hash.replace(/^#/, '') || '/';
  const segments = clean.split('/').filter(Boolean);
  if (segments[0] === 'page' && segments[1]) return { name: 'page', pageId: decodeURIComponent(segments[1]) };
  if (segments[0] === 'favorites') return { name: 'favorites' };
  if (segments[0] === 'stats') return { name: 'stats' };
  if (segments[0] === 'settings') return { name: 'settings' };
  return { name: 'home' };
}

export function useHashRoute() {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));

  useEffect(() => {
    const onChange = () => {
      setRoute(parseHash(window.location.hash));
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    };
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
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      window.location.hash = target;
    }
  }, []);

  return { route, navigate };
}
