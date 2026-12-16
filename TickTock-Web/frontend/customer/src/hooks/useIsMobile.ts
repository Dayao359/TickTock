import { useSyncExternalStore } from 'react';

function getMediaQueryMatch(query: string) {
  if (typeof window === 'undefined') {
    return false;
  }

  return window.matchMedia(query).matches;
}

export function useIsMobile(breakpoint = 768) {
  const query = import.meta.env.MODE === 'desktop-preview'
    ? 'not all'
    : `(max-width: ${breakpoint - 1}px), (pointer: coarse) and (max-height: 600px) and (orientation: landscape)`;

  return useSyncExternalStore(
    (onStoreChange) => {
      if (typeof window === 'undefined') {
        return () => {};
      }

      const mediaQuery = window.matchMedia(query);
      const handleChange = () => onStoreChange();

      mediaQuery.addEventListener('change', handleChange);

      return () => {
        mediaQuery.removeEventListener('change', handleChange);
      };
    },
    () => getMediaQueryMatch(query),
    () => false,
  );
}
