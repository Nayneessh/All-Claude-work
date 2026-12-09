import { useCallback, useSyncExternalStore } from 'react';

/** Day / night. The choice lives on this device only (localStorage); `public/theme-init.js` applies it before the first paint. Night is the default. */
export type Theme = 'dark' | 'light';
const KEY = 'slate.theme';
const listeners = new Set<() => void>();

export const currentTheme = (): Theme => (typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
export function setTheme(t: Theme): void {
  document.documentElement.setAttribute('data-theme', t);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#F6F1DF' : '#050E08');
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', t === 'light' ? 'light' : 'dark');
  try { localStorage.setItem(KEY, t); } catch { /* the choice just will not be remembered */ }
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export function useTheme(): [Theme, () => void] {
  const t = useSyncExternalStore(subscribe, currentTheme, () => 'dark' as Theme);
  const toggle = useCallback(() => setTheme(currentTheme() === 'light' ? 'dark' : 'light'), []);
  return [t, toggle];
}
