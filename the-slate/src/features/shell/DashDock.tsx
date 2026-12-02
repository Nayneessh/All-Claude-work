import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { Icon, Loading } from '../../ui/kit';
import { Modal } from '../../ui/Modal';

/**
 * The dashboard, on every page except the Dashboard page itself and Settings: a panel that opens from the right edge of the screen — half the width,
 * or all of it — and shows the dashboard that belongs to the page you are on (Mandates, Talent Pool, The Slate; elsewhere the main one).
 * Nothing here loads until the panel is opened.
 */
export type DockKind = 'mandates' | 'candidates' | 'slate';
/** Which dashboard belongs to this page, or null when the page has no panel (the Dashboard page shows it directly; Settings has none). */
export function dockFor(pathname: string): { kind: DockKind; title: string } | null {
  if (pathname === '/' || pathname.startsWith('/settings')) return null;
  if (pathname.startsWith('/talent')) return { kind: 'candidates', title: 'Talent dashboard' };
  if (pathname.startsWith('/slate')) return { kind: 'slate', title: 'Slate dashboard' };
  if (pathname.startsWith('/mandates')) return { kind: 'mandates', title: 'Mandates dashboard' };
  return { kind: 'mandates', title: 'Dashboard' };
}

interface Ctx { available: boolean; open: boolean; show: () => void; hide: () => void }
const DockCtx = createContext<Ctx>({ available: false, open: false, show: () => undefined, hide: () => undefined });
export const useDashDock = () => useContext(DockCtx);

const Body = lazy(() => import('./DockBody'));
const WIDTH_KEY = 'slate.dock.width';
const savedWidth = (): 'half' | 'full' => { try { return localStorage.getItem(WIDTH_KEY) === 'full' ? 'full' : 'half'; } catch { return 'half'; } };

export function DashDockProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation(); const target = useMemo(() => dockFor(pathname), [pathname]);
  const [open, setOpen] = useState(false); const [width, setWidth] = useState<'half' | 'full'>(savedWidth);
  useEffect(() => { setOpen(false); }, [pathname]); // following a link from inside the panel (or the menu) leaves it behind
  const show = useCallback(() => setOpen(true), []); const hide = useCallback(() => setOpen(false), []);
  const toggleWidth = () => { const n = width === 'half' ? 'full' : 'half'; setWidth(n); try { localStorage.setItem(WIDTH_KEY, n); } catch { /* the choice just won't be remembered */ } };
  const ctx = useMemo<Ctx>(() => ({ available: !!target, open, show, hide }), [target, open, show, hide]);
  return (
    <DockCtx.Provider value={ctx}>
      {children}
      {target && !open && <button className="dash-tab" onClick={show} aria-label="Open the dashboard" title="Open the dashboard"><span>Dashboard</span><Icon n="chev" size={14} /></button>}
      {target && open && (
        <Modal drawer wide title={target.title} onClose={hide} drawerClass={`dock-${width}`}
          actions={<button type="button" className="btn sm" onClick={toggleWidth} aria-label={width === 'half' ? 'Stretch the dashboard to full width' : 'Shrink the dashboard to half width'} title={width === 'half' ? 'Stretch across the whole screen' : 'Back to half the screen'}>{width === 'half' ? <>⤢ Full width</> : <>⤡ Half width</>}</button>}>
          <Suspense fallback={<Loading text="Opening the dashboard…" />}><Body kind={target.kind} /></Suspense>
        </Modal>)}
    </DockCtx.Provider>
  );
}

/** The "Dashboard" button for a page header. Renders nothing on pages without a panel. */
export function DashButton({ sub }: { sub?: ReactNode }) {
  const d = useDashDock(); if (!d.available) return null;
  return <button type="button" className="btn dash-btn" onClick={d.show} aria-haspopup="dialog" aria-expanded={d.open} title="Open the dashboard"><Icon n="dashboard" size={15} /> Dashboard{sub ? <span className="dash-btn-sub">{sub}</span> : null}</button>;
}
