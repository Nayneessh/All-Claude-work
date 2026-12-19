import { nextSort, type SortDir, type SortState } from '../domain/listSort';
import { Select, TextInput } from './kit';

/** A table header you can click to sort by that column: first the natural way, again to reverse, a third time to go back to the page's own order. */
export function SortTh<K extends string>({ label, k, sort, onSort, firstDir = 'asc', className, title }: { label: string; k: K; sort: SortState<K> | null; onSort: (s: SortState<K> | null) => void; firstDir?: SortDir; className?: string; title?: string }) {
  const on = sort?.key === k; const state = on ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : 'none';
  return (
    <th className={className} aria-sort={state}>
      <button type="button" className="th-sort" title={title ?? `Sort by ${label.toLowerCase()}`} onClick={() => onSort(nextSort(sort, k, firstDir))}>{label}<span className="th-arrow" aria-hidden="true">{on ? (sort!.dir === 'asc' ? '▲' : '▼') : '↕'}</span></button>
    </th>
  );
}

export interface BarFilter { key: string; label: string; value: string; onChange: (v: string) => void; options: (string | { value: string; label: string })[]; placeholder: string }
/** One bar for every list: words to search for, filters, how to sort (and which way), and how many of how many are showing. Nothing here changes data — it only changes what you see. */
export function ListBar({ search, filters = [], sort, count, onClear }: {
  search?: { value: string; onChange: (v: string) => void; placeholder: string; label: string };
  filters?: BarFilter[];
  sort?: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; dir?: SortDir; onDir?: (d: SortDir) => void; label?: string };
  count?: { shown: number; total: number; noun: string }; onClear?: () => void;
}) {
  return (
    <div className="filters listbar" role="group" aria-label="Search, filter and sort">
      {search && <div className="listbar-q"><TextInput value={search.value} onChange={(e) => search.onChange(e.target.value)} placeholder={search.placeholder} aria-label={search.label} /></div>}
      {filters.map((f) => <Select key={f.key} aria-label={f.label} value={f.value} onChange={(e) => f.onChange(e.target.value)} options={f.options} placeholder={f.placeholder} />)}
      {sort && <>
        <Select aria-label={sort.label ?? 'Sort by'} value={sort.value} onChange={(e) => sort.onChange(e.target.value)} options={sort.options.map((o) => ({ value: o.value, label: /^sort/i.test(o.label) ? o.label : `Sort: ${o.label}` }))} />
        {sort.onDir && <button type="button" className="btn sm" onClick={() => sort.onDir!(sort.dir === 'asc' ? 'desc' : 'asc')} aria-label={`Sort direction: ${sort.dir === 'asc' ? 'ascending' : 'descending'}. Click to reverse.`} title="Reverse the order">{sort.dir === 'asc' ? '↑ Ascending' : '↓ Descending'}</button>}
      </>}
      {onClear && <button type="button" className="btn sm" onClick={onClear}>Clear filters</button>}
      {count && <span className="small muted listbar-n" role="status" aria-live="polite">{count.shown === count.total ? `${count.total} ${count.noun}${count.total === 1 ? '' : 's'}` : `Showing ${count.shown} of ${count.total} ${count.noun}${count.total === 1 ? '' : 's'}`}</span>}
    </div>
  );
}
