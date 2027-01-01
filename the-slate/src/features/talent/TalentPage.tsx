import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { api } from '../../data/api';
import { ALL_RECRUITMENT_KEYS, K, useAction, useConfig, useMandates, useSettings } from '../../data/hooks';
import { distinct } from '../../domain/mandateFilters';
import { sortRows, type Accessor, type SortDir } from '../../domain/listSort';
import type { Candidate } from '../../domain/types';
import { Empty, ErrorBox, Icon, Loading, Select, TextInput, useDebounced } from '../../ui/kit';
import { CandidateCard } from './CandidateCard';
import { CandidateForm } from './CandidateForm';
import { useCvIntake } from './CvIntake';
import { DashButton } from '../shell/DashDock';
import { useAuth } from '../auth/AuthProvider';
import { DeleteDialog, type DeleteSpec } from '../../ui/DeleteDialog';
import { BulkBar, Pick, useSelection } from '../../ui/Selection';
import { AiStrip } from '../ai/AiStrip';

const PAGE = 24;
/** Sorting the Talent Pool. "Default order" is the order the list has always had; any other order needs every match, so they are all read (in pages of 200, up to 2,000) and sorted here — nothing in the database changes. */
const TALENT_SORTS: { value: string; label: string; firstDir: SortDir }[] = [
  { value: '', label: 'Default order', firstDir: 'asc' }, { value: 'updated', label: 'Last updated', firstDir: 'desc' }, { value: 'added', label: 'Date added', firstDir: 'desc' }, { value: 'name', label: 'Name', firstDir: 'asc' },
  { value: 'company', label: 'Current company', firstDir: 'asc' }, { value: 'designation', label: 'Designation', firstDir: 'asc' }, { value: 'location', label: 'Location', firstDir: 'asc' }, { value: 'source', label: 'Source', firstDir: 'asc' },
  { value: 'fit', label: 'AI score for the chosen mandate', firstDir: 'desc' },
];
const BY: Record<string, Accessor<Candidate>> = { updated: (c) => c.updated_at, added: (c) => c.created_at, name: (c) => c.name, company: (c) => c.current_company, designation: (c) => c.designation, location: (c) => c.current_location, source: (c) => c.source };
async function readAll(f: Parameters<typeof api.searchCandidates>[0]) {
  const first = await api.searchCandidates({ ...f, limit: 200, offset: 0 }); const rows = [...first.rows];
  for (let off = 200; off < first.total && off < 2000; off += 200) rows.push(...(await api.searchCandidates({ ...f, limit: 200, offset: off })).rows);
  return { total: first.total, rows };
}
export default function TalentPage() {
  const { isMember } = useAuth();
  const nav = useNavigate(); const loc = useLocation(); const [sp, setSp] = useSearchParams(); const cfg = useConfig(); const mandates = useMandates(); const { settings } = useSettings();
  const [text, setText] = useState(sp.get('q') ?? ''); const dq = useDebounced(text, 250);
  const [limit, setLimit] = useState(PAGE); const [creating, setCreating] = useState<null | 'quick' | 'form'>(null);
  const sel = useSelection(); const qc = useQueryClient(); const { run: act, busy: acting } = useAction(); const [del, setDel] = useState<DeleteSpec | null>(null);
  const [over, setOver] = useState(false);
  const intake = useCvIntake({ onSaved: (id) => nav(`/talent/${id}`) }); const reading = intake.reading;
  const f = { q: dq, mandate: sp.get('mandate') ?? '', status: sp.get('status') ?? '', stage: sp.get('stage') ?? '', source: sp.get('source') ?? '', location: sp.get('location') ?? '' };
  const setF = (patch: Partial<typeof f>) => { const n = new URLSearchParams(sp); for (const [k, v] of Object.entries(patch)) { if (v) n.set(k, v); else n.delete(k); } setSp(n, { replace: true }); setLimit(PAGE); };
  // Mirror the search text into the URL, but never once the browser has already moved to another page (a lazy page can take a moment to appear).
  useEffect(() => { if (window.location.pathname === loc.pathname) setF({ q: dq }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [dq]);
  const sortKey0 = TALENT_SORTS.some((x) => x.value === sp.get('sort')) ? (sp.get('sort') ?? '') : ''; const sortKey = sortKey0 === 'fit' && !f.mandate ? '' : sortKey0; const sortDef = TALENT_SORTS.find((x) => x.value === sortKey)!; const sortDir: SortDir = sp.get('dir') === 'asc' ? 'asc' : sp.get('dir') === 'desc' ? 'desc' : sortDef.firstDir; const sorted = sortKey !== ''; // ("fit" needs a mandate to measure against)
  const setSort = (key: string, dir?: SortDir) => { const n = new URLSearchParams(sp); if (key) n.set('sort', key); else n.delete('sort'); if (key && dir) n.set('dir', dir); else n.delete('dir'); setSp(n, { replace: true }); setLimit(PAGE); };
  const q = useQuery({ queryKey: [...K.candidates, f, sorted ? 'all' : limit], queryFn: () => (sorted ? readAll(f) : api.searchCandidates({ ...f, limit })), placeholderData: keepPreviousData });
  const fitQ = useQuery({ queryKey: ['ai', 'fits', f.mandate], queryFn: () => api.aiFits(f.mandate), enabled: sortKey === 'fit' && !!f.mandate });
  const fitOf = new Map((fitQ.data ?? []).map((x) => [x.candidate_id, x.score as number | null]));
  const allRows = q.data?.rows ?? [];
  const rows = sorted ? sortRows(allRows, sortKey === 'fit' ? { fit: (c: Candidate) => fitOf.get(c.id) } : BY, { key: sortKey, dir: sortDir }).slice(0, limit) : allRows;
  const hasMore = rows.length < (sorted ? allRows.length : (q.data?.total ?? 0));
  const stageLabel = (k: string) => cfg.allStages.find((s) => s.key === k)?.label ?? k;
  const locations = distinct((q.data?.rows ?? []).map((c) => c.current_location));
  const activeFilters = f.mandate || f.status || f.stage || f.source || f.location;
  /** Every candidate matching the current search and filters (not just the ones on screen), fetched page by page. */
  async function selectAll() {
    const total = q.data?.total ?? 0; if (total <= (q.data?.rows.length ?? 0)) { sel.add((q.data?.rows ?? []).map((c) => c.id)); return; }
    await act(async () => { const ids: string[] = []; for (let off = 0; off < total && off < 5000; off += 200) { const r = await api.searchCandidates({ ...f, limit: 200, offset: off }); ids.push(...r.rows.map((c) => c.id)); if (r.rows.length < 200) break; } sel.add(ids); });
  }
  function bulkDelete() {
    const ids = [...sel.ids]; const n = ids.length; const people = `${n} candidate${n === 1 ? '' : 's'}`;
    setDel({ title: `Delete ${people} permanently?`, typed: true,
      goes: [`${people} — profiles, contact details, pay and notes`, 'Their place on every mandate and the status history there', 'Their CV files, comments and checklist steps'], stays: ['The mandates themselves, and every candidate you did not tick'],
      run: async (_o, progress) => {
        let done = 0; let failed = 0; let filesLeft = 0;
        for (const id of ids) { try { filesLeft += (await api.deleteCandidate(id)).filesLeft; done++; } catch { failed++; } progress(done + failed, n); }
        await Promise.all([...ALL_RECRUITMENT_KEYS, ['cand-detail'], ['candidate']].map((k) => qc.invalidateQueries({ queryKey: k })));
        if (done === 0 && failed > 0) throw new Error(`None of the ${n} candidates could be deleted. Nothing was changed.`);
        return { message: `Deleted ${done} candidate${done === 1 ? '' : 's'}`, warning: failed || filesLeft ? [failed ? `${failed} could not be deleted — try them again.` : '', filesLeft ? `${filesLeft} stored file${filesLeft === 1 ? '' : 's'} could not be removed (no longer linked to anything).` : ''].filter(Boolean).join(' ') : undefined };
      } });
  }

  return (
    <div className="stack">
      <div className="row wrap"><h1>Talent Pool</h1><span className="muted">{q.data ? `${q.data.total} candidate${q.data.total === 1 ? '' : 's'}` : ''}</span>
        <div className="right row wrap"><DashButton />{!isMember && q.data && q.data.total > 0 && <button className={`btn ${sel.on ? 'primary' : ''}`} onClick={() => (sel.on ? sel.exit() : sel.setOn(true))} aria-pressed={sel.on}><Icon n="check" size={15} /> {sel.on ? 'Selecting' : 'Select'}</button>}<button className="btn primary" onClick={intake.choose} disabled={reading}><Icon n="upload" size={15} /> Upload CVs</button><button className="btn" onClick={() => setCreating('quick')}><Icon n="spark" size={15} /> Describe a candidate</button><button className="btn primary" onClick={() => setCreating('form')}><Icon n="plus" size={15} /> New candidate</button></div></div>
      <AiStrip page="talent" />
      {intake.input}
      <div className={`cv-drop ${over ? 'over' : ''}`} role="region" aria-label="Add a candidate from a CV" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); intake.take(e.dataTransfer.files); }}>
        <div className="cv-ic"><Icon n="file" size={20} /></div>
        <div className="cv-txt"><b>{reading ? 'Reading the CV…' : 'Add a candidate from a CV — or many at once'}</b><span className="small muted">Drop a PDF or Word file here, or press Upload CV. The name, phone, email, company, designation and location are read for you to check — nothing is saved until you confirm. The CV is read on your device and is not sent anywhere until you save.</span></div>
        <button className="btn" onClick={intake.choose} disabled={reading}>{reading ? <><span className="spinner" /> Reading…</> : <><Icon n="upload" size={15} /> Choose a CV</>}</button>
      </div>
      <div className="search-hero"><div className="grow"><TextInput autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Search by name, company, designation, mandate, location…" aria-label="Search candidates" /></div>
        {(text || activeFilters) && <button className="btn" onClick={() => { setText(''); setSp(new URLSearchParams(), { replace: true }); }}>Clear</button>}</div>
      <div className="filters">
        <Select aria-label="Mandate" value={f.mandate} onChange={(e) => setF({ mandate: e.target.value })} options={(mandates.data ?? []).map((m) => ({ value: m.id, label: `${m.title} — ${m.company_name ?? ''}` }))} placeholder="Mandate: any" />
        <Select aria-label="Status" value={f.status} onChange={(e) => setF({ status: e.target.value })} options={[{ value: 'active', label: 'In process' }, { value: 'selected', label: 'Selected' }, { value: 'offered', label: 'Offered' }, { value: 'joined', label: 'Joined' }, { value: 'rejected', label: 'Rejected' }, { value: 'dropped', label: 'Dropped' }, { value: 'on_hold', label: 'On hold' }]} placeholder="Status: any" />
        <Select aria-label="Stage" value={f.stage} onChange={(e) => setF({ stage: e.target.value })} options={cfg.allStages.map((s) => ({ value: s.key, label: s.label }))} placeholder="Stage: any" />
        <Select aria-label="Source" value={f.source} onChange={(e) => setF({ source: e.target.value })} options={cfg.labels('source')} placeholder="Source: any" />
        <Select aria-label="Location" value={f.location} onChange={(e) => setF({ location: e.target.value })} options={locations.length ? locations : f.location ? [f.location] : []} placeholder="Location: any" />
        <Select aria-label="Sort by" value={sortKey} onChange={(e) => setSort(e.target.value, TALENT_SORTS.find((x) => x.value === e.target.value)!.firstDir)} options={TALENT_SORTS.filter((x) => x.value !== 'fit' || !!f.mandate).map((x) => ({ value: x.value, label: x.value ? `Sort: ${x.label}` : 'Sort: default order' }))} />
        {sorted && <button type="button" className="btn sm" onClick={() => setSort(sortKey, sortDir === 'asc' ? 'desc' : 'asc')} aria-label={`Sort direction: ${sortDir === 'asc' ? 'ascending' : 'descending'}. Click to reverse.`} title="Reverse the order">{sortDir === 'asc' ? '↑ Ascending' : '↓ Descending'}</button>}
      </div>
      {q.isLoading && <Loading />}{q.error && <ErrorBox error={q.error} retry={() => q.refetch()} />}
      {sel.on && q.data && <BulkBar sel={sel} noun="candidate" shown={rows.length} total={q.data.total} onAll={selectAll} onDelete={bulkDelete} working={acting} />}
      {q.data && (rows.length === 0
        ? <Empty title={text || activeFilters ? 'No candidates match' : 'No candidates yet'}>{text || activeFilters ? 'Try fewer words or clear a filter.' : 'Add your first candidate — or describe them in a sentence.'}</Empty>
        : <><div className="grid auto" style={{ opacity: q.isPlaceholderData ? .6 : 1 }}>{rows.map((c) => <Pick key={c.id} sel={sel} id={c.id} label={c.name}><CandidateCard c={c} mask={settings.maskSensitive} stageLabel={stageLabel} /></Pick>)}</div>
          {hasMore && <div className="center"><button className="btn" onClick={() => setLimit(limit + PAGE)}>Show more ({(sorted ? allRows.length : q.data.total) - rows.length} remaining)</button></div>}</>)}
      {creating && <CandidateForm startInQuick={creating === 'quick'} onClose={() => setCreating(null)} onSaved={(id) => { setCreating(null); nav(`/talent/${id}`); }} />}
      {del && <DeleteDialog spec={del} onClose={() => setDel(null)} onDone={() => { setDel(null); sel.exit(); }} />}
      {intake.dialogs}
    </div>
  );
}
