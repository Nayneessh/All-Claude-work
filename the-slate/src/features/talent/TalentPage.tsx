import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { api } from '../../data/api';
import { ALL_RECRUITMENT_KEYS, K, useAction, useConfig, useMandates, useSettings } from '../../data/hooks';
import { distinct } from '../../domain/mandateFilters';
import { Empty, ErrorBox, Icon, Loading, Select, TextInput, useDebounced } from '../../ui/kit';
import { CandidateCard } from './CandidateCard';
import { BulkCv, BULK_MAX } from './BulkCv';
import { CandidateForm, type CvImport } from './CandidateForm';
import { DashButton } from '../shell/DashDock';
import { useToast } from '../../ui/Toast';
import { DeleteDialog, type DeleteSpec } from '../../ui/DeleteDialog';
import { BulkBar, Pick, useSelection } from '../../ui/Selection';

const PAGE = 24;
export default function TalentPage() {
  const nav = useNavigate(); const loc = useLocation(); const [sp, setSp] = useSearchParams(); const cfg = useConfig(); const mandates = useMandates(); const { settings } = useSettings();
  const [text, setText] = useState(sp.get('q') ?? ''); const dq = useDebounced(text, 250);
  const [limit, setLimit] = useState(PAGE); const [creating, setCreating] = useState<null | 'quick' | 'form'>(null);
  const sel = useSelection(); const qc = useQueryClient(); const { run: act, busy: acting } = useAction(); const [del, setDel] = useState<DeleteSpec | null>(null);
  const toast = useToast(); const fileRef = useRef<HTMLInputElement>(null); const [cv, setCv] = useState<CvImport | null>(null); const [batch, setBatch] = useState<File[] | null>(null); const [reading, setReading] = useState(false); const [over, setOver] = useState(false);
  /** One CV opens the new-candidate form pre-filled from it; several open the review queue (one card per CV). */
  function onFiles(list: FileList | File[] | null | undefined) {
    const files = [...(list ?? [])]; if (fileRef.current) fileRef.current.value = ''; if (files.length === 0 || reading) return;
    if (files.length === 1) { void onCv(files[0]); return; }
    if (files.length > BULK_MAX) toast.warn(`Taking the first ${BULK_MAX} of ${files.length} CVs — upload the rest after saving these.`);
    setBatch(files.slice(0, BULK_MAX));
  }
  /** Read the CV on this device, then open the new-candidate form pre-filled from it (or empty, with the file attached, if it can't be read). */
  async function onCv(file: File | undefined | null) {
    if (!file || reading) return; setReading(true);
    const { readCv } = await import('../../lib/cvImport'); // the CV reader (and the PDF engine behind it) loads only when a CV is chosen
    const r = await readCv(file); setReading(false); if (fileRef.current) fileRef.current.value = '';
    if (r.ok) setCv({ file, result: r.result, text: r.text, note: Object.keys(r.result.fields).length === 0 ? 'No details could be read from this CV — please fill the form in. The file will still be saved with the candidate.' : undefined });
    else if (r.reason === 'invalid') toast.error(r.message); else setCv({ file, note: r.message });
  }
  const f = { q: dq, mandate: sp.get('mandate') ?? '', status: sp.get('status') ?? '', stage: sp.get('stage') ?? '', source: sp.get('source') ?? '', location: sp.get('location') ?? '' };
  const setF = (patch: Partial<typeof f>) => { const n = new URLSearchParams(sp); for (const [k, v] of Object.entries(patch)) { if (v) n.set(k, v); else n.delete(k); } setSp(n, { replace: true }); setLimit(PAGE); };
  // Mirror the search text into the URL, but never once the browser has already moved to another page (a lazy page can take a moment to appear).
  useEffect(() => { if (window.location.pathname === loc.pathname) setF({ q: dq }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [dq]);
  const q = useQuery({ queryKey: [...K.candidates, f, limit], queryFn: () => api.searchCandidates({ ...f, limit }), placeholderData: keepPreviousData });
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
        <div className="right row wrap"><DashButton />{q.data && q.data.total > 0 && <button className={`btn ${sel.on ? 'primary' : ''}`} onClick={() => (sel.on ? sel.exit() : sel.setOn(true))} aria-pressed={sel.on}><Icon n="check" size={15} /> {sel.on ? 'Selecting' : 'Select'}</button>}<button className="btn primary" onClick={() => fileRef.current?.click()} disabled={reading}><Icon n="upload" size={15} /> Upload CVs</button><button className="btn" onClick={() => setCreating('quick')}><Icon n="spark" size={15} /> Describe a candidate</button><button className="btn primary" onClick={() => setCreating('form')}><Icon n="plus" size={15} /> New candidate</button></div></div>
      <input ref={fileRef} type="file" hidden aria-label="Upload a CV" multiple accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => onFiles(e.target.files)} />
      <div className={`cv-drop ${over ? 'over' : ''}`} role="region" aria-label="Add a candidate from a CV" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); onFiles(e.dataTransfer.files); }}>
        <div className="cv-ic"><Icon n="file" size={20} /></div>
        <div className="cv-txt"><b>{reading ? 'Reading the CV…' : 'Add a candidate from a CV — or many at once'}</b><span className="small muted">Drop a PDF or Word file here, or press Upload CV. The name, phone, email, company, designation and location are read for you to check — nothing is saved until you confirm. The CV is read on your device and is not sent anywhere until you save.</span></div>
        <button className="btn" onClick={() => fileRef.current?.click()} disabled={reading}>{reading ? <><span className="spinner" /> Reading…</> : <><Icon n="upload" size={15} /> Choose a CV</>}</button>
      </div>
      <div className="search-hero"><div className="grow"><TextInput autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Search by name, company, designation, mandate, location…" aria-label="Search candidates" /></div>
        {(text || activeFilters) && <button className="btn" onClick={() => { setText(''); setSp(new URLSearchParams(), { replace: true }); }}>Clear</button>}</div>
      <div className="filters">
        <Select aria-label="Mandate" value={f.mandate} onChange={(e) => setF({ mandate: e.target.value })} options={(mandates.data ?? []).map((m) => ({ value: m.id, label: `${m.title} — ${m.company_name ?? ''}` }))} placeholder="Mandate: any" />
        <Select aria-label="Status" value={f.status} onChange={(e) => setF({ status: e.target.value })} options={[{ value: 'active', label: 'In process' }, { value: 'selected', label: 'Selected' }, { value: 'offered', label: 'Offered' }, { value: 'joined', label: 'Joined' }, { value: 'rejected', label: 'Rejected' }, { value: 'dropped', label: 'Dropped' }, { value: 'on_hold', label: 'On hold' }]} placeholder="Status: any" />
        <Select aria-label="Stage" value={f.stage} onChange={(e) => setF({ stage: e.target.value })} options={cfg.allStages.map((s) => ({ value: s.key, label: s.label }))} placeholder="Stage: any" />
        <Select aria-label="Source" value={f.source} onChange={(e) => setF({ source: e.target.value })} options={cfg.labels('source')} placeholder="Source: any" />
        <Select aria-label="Location" value={f.location} onChange={(e) => setF({ location: e.target.value })} options={locations.length ? locations : f.location ? [f.location] : []} placeholder="Location: any" />
      </div>
      {q.isLoading && <Loading />}{q.error && <ErrorBox error={q.error} retry={() => q.refetch()} />}
      {sel.on && q.data && <BulkBar sel={sel} noun="candidate" shown={q.data.rows.length} total={q.data.total} onAll={selectAll} onDelete={bulkDelete} working={acting} />}
      {q.data && (q.data.rows.length === 0
        ? <Empty title={text || activeFilters ? 'No candidates match' : 'No candidates yet'}>{text || activeFilters ? 'Try fewer words or clear a filter.' : 'Add your first candidate — or describe them in a sentence.'}</Empty>
        : <><div className="grid auto" style={{ opacity: q.isPlaceholderData ? .6 : 1 }}>{q.data.rows.map((c) => <Pick key={c.id} sel={sel} id={c.id} label={c.name}><CandidateCard c={c} mask={settings.maskSensitive} stageLabel={stageLabel} /></Pick>)}</div>
          {q.data.rows.length < q.data.total && <div className="center"><button className="btn" onClick={() => setLimit(limit + PAGE)}>Show more ({q.data.total - q.data.rows.length} remaining)</button></div>}</>)}
      {creating && <CandidateForm startInQuick={creating === 'quick'} onClose={() => setCreating(null)} onSaved={(id) => { setCreating(null); nav(`/talent/${id}`); }} />}
      {del && <DeleteDialog spec={del} onClose={() => setDel(null)} onDone={() => { setDel(null); sel.exit(); }} />}
      {batch && <BulkCv files={batch} onClose={() => setBatch(null)} />}
      {cv && <CandidateForm cv={cv} onClose={() => setCv(null)} onSaved={(id) => { setCv(null); nav(`/talent/${id}`); }} />}
    </div>
  );
}
