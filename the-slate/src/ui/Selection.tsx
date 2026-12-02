import { useCallback, useState } from 'react';
import { Icon } from './kit';

/** "Select" mode for a list: tick several cards, then act on them together (used for bulk delete). */
export function useSelection() {
  const [on, setOn] = useState(false); const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const toggle = useCallback((id: string) => setIds((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; }), []);
  const add = useCallback((more: string[]) => setIds((cur) => new Set([...cur, ...more])), []);
  const clear = useCallback(() => setIds(new Set()), []);
  const exit = useCallback(() => { setOn(false); setIds(new Set()); }, []);
  return { on, setOn, ids, toggle, add, clear, exit, has: (id: string) => ids.has(id) };
}
export type Selection = ReturnType<typeof useSelection>;

/** Wraps one card. In select mode a transparent cover takes the click (so the card does not open) and shows a tick. */
export function Pick({ sel, id, label, children }: { sel: Selection; id: string; label: string; children: React.ReactNode }) {
  const picked = sel.has(id);
  return (
    <div className={`selbox ${sel.on ? 'on' : ''} ${picked ? 'picked' : ''}`}>
      {children}
      {sel.on && <button type="button" className="selbox-cover" role="checkbox" aria-checked={picked} aria-label={`Select ${label}`} onClick={() => sel.toggle(id)}><span className="selbox-mark" aria-hidden="true">{picked && <Icon n="check" size={14} />}</span></button>}
    </div>
  );
}

/** The bar that appears while selecting: how many, select-all, and the one dangerous action. */
export function BulkBar({ sel, noun, shown, total, onAll, onDelete, working }: { sel: Selection; noun: string; shown: number; total: number; onAll: () => void; onDelete: () => void; working?: boolean }) {
  const n = sel.ids.size; const plural = (x: number) => `${x} ${noun}${x === 1 ? '' : 's'}`;
  return (
    <div className="bulkbar" role="region" aria-label="Selection">
      <b>{n === 0 ? `Tick the ${noun}s you want to delete` : `${plural(n)} selected`}</b>
      <button className="btn sm" onClick={onAll} disabled={working}>{total > shown ? `Select all ${total}` : `Select all ${shown}`}</button>
      {n > 0 && <button className="btn sm" onClick={sel.clear}>Clear</button>}
      <span className="grow" />
      <button className="btn sm danger" onClick={onDelete} disabled={n === 0 || working}><Icon n="trash" size={14} /> Delete {n > 0 ? n : ''}</button>
      <button className="btn sm" onClick={sel.exit}>Done</button>
    </div>
  );
}
