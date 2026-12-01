import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { api } from '../../data/api';
import { K, useConfig, useMandates, useSettings } from '../../data/hooks';
import { distinct } from '../../domain/mandateFilters';
import { Empty, ErrorBox, Icon, Loading, Select, TextInput, useDebounced } from '../../ui/kit';
import { CandidateCard } from './CandidateCard';
import { CandidateForm, type CvImport } from './CandidateForm';
import { useToast } from '../../ui/Toast';

const PAGE = 24;
export default function TalentPage() {
  const nav = useNavigate(); const loc = useLocation(); const [sp, setSp] = useSearchParams(); const cfg = useConfig(); const mandates = useMandates(); const { settings } = useSettings();
  const [text, setText] = useState(sp.get('q') ?? ''); const dq = useDebounced(text, 250);
  const [limit, setLimit] = useState(PAGE); const [creating, setCreating] = useState<null | 'quick' | 'form'>(null);
  const toast = useToast(); const fileRef = useRef<HTMLInputElement>(null); const [cv, setCv] = useState<CvImport | null>(null); const [reading, setReading] = useState(false); const [over, setOver] = useState(false);
  /** Read the CV on this device, then open the new-candidate form pre-filled from it (or empty, with the file attached, if it can't be read). */
  async function onCv(file: File | undefined | null) {
    if (!file || reading) return; setReading(true);
    const { readCv } = await import('../../lib/cvImport'); // the CV reader (and the PDF engine behind it) loads only when a CV is chosen
    const r = await readCv(file); setReading(false); if (fileRef.current) fileRef.current.value = '';
    if (r.ok) setCv({ file, result: r.result, note: Object.keys(r.result.fields).length === 0 ? 'No details could be read from this CV — please fill the form in. The file will still be saved with the candidate.' : undefined });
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

  return (
    <div className="stack">
      <div className="row wrap"><h1>Talent Pool</h1><span className="muted">{q.data ? `${q.data.total} candidate${q.data.total === 1 ? '' : 's'}` : ''}</span>
        <div className="right row wrap"><button className="btn primary" onClick={() => fileRef.current?.click()} disabled={reading}><Icon n="upload" size={15} /> Upload CV</button><button className="btn" onClick={() => setCreating('quick')}><Icon n="spark" size={15} /> Describe a candidate</button><button className="btn primary" onClick={() => setCreating('form')}><Icon n="plus" size={15} /> New candidate</button></div></div>
      <input ref={fileRef} type="file" hidden aria-label="Upload a CV" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => onCv(e.target.files?.[0])} />
      <div className={`cv-drop ${over ? 'over' : ''}`} role="region" aria-label="Add a candidate from a CV" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); onCv(e.dataTransfer.files?.[0]); }}>
        <div className="cv-ic"><Icon n="file" size={20} /></div>
        <div className="cv-txt"><b>{reading ? 'Reading the CV…' : 'Add a candidate from a CV'}</b><span className="small muted">Drop a PDF or Word file here, or press Upload CV. The name, phone, email, company, designation and location are read for you to check — nothing is saved until you confirm. The CV is read on your device and is not sent anywhere until you save.</span></div>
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
      {q.data && (q.data.rows.length === 0
        ? <Empty title={text || activeFilters ? 'No candidates match' : 'No candidates yet'}>{text || activeFilters ? 'Try fewer words or clear a filter.' : 'Add your first candidate — or describe them in a sentence.'}</Empty>
        : <><div className="grid auto" style={{ opacity: q.isPlaceholderData ? .6 : 1 }}>{q.data.rows.map((c) => <CandidateCard key={c.id} c={c} mask={settings.maskSensitive} stageLabel={stageLabel} />)}</div>
          {q.data.rows.length < q.data.total && <div className="center"><button className="btn" onClick={() => setLimit(limit + PAGE)}>Show more ({q.data.total - q.data.rows.length} remaining)</button></div>}</>)}
      {creating && <CandidateForm startInQuick={creating === 'quick'} onClose={() => setCreating(null)} onSaved={(id) => { setCreating(null); nav(`/talent/${id}`); }} />}
      {cv && <CandidateForm cv={cv} onClose={() => setCv(null)} onSaved={(id) => { setCv(null); nav(`/talent/${id}`); }} />}
    </div>
  );
}
