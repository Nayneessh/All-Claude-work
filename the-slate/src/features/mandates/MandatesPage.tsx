import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ErrorBox, Icon, Loading, Empty, Select, TextInput, Seg } from '../../ui/kit';
import { Kpi } from '../../ui/charts';
import { TipBody, TipRow } from '../../ui/viz';
import { useDebounced } from '../../ui/kit';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../data/api';
import { ALL_RECRUITMENT_KEYS, useAssignments, useMandates, useSettings, useToday } from '../../data/hooks';
import { mandateKpis, withClocks } from '../../domain/analytics';
import { applyMandateFilters, DEFAULT_FILTERS, distinct, type MandateFilters, type MandateSort, type MandateView } from '../../domain/mandateFilters';
import { URGENCIES } from '../../domain/types';
import { BandLegend, MandateCard } from './MandateCard';
import { MandateForm } from './MandateForm';
import { DashButton } from '../shell/DashDock';
import { useAuth } from '../auth/AuthProvider';
import { DeleteDialog, type DeleteSpec } from '../../ui/DeleteDialog';
import { BulkBar, Pick, useSelection } from '../../ui/Selection';
import { AiStrip } from '../ai/AiStrip';

const VIEWS: { v: MandateView; label: string }[] = [{ v: 'open', label: 'All open' }, { v: 'active', label: 'Active' }, { v: 'on_track', label: 'On track' }, { v: 'inactive', label: 'Idle' }, { v: 'overdue', label: 'Overdue' }, { v: 'on_hold', label: 'On hold' }, { v: 'waiting', label: 'Waiting on someone' }, { v: 'near_close', label: 'Nearing close' }, { v: 'closed', label: 'Closed' }, { v: 'all', label: 'Everything' }];
const SORTS: { value: MandateSort; label: string }[] = [{ value: 'priority', label: 'Priority' }, { value: 'idle', label: 'Most idle' }, { value: 'target', label: 'Target close' }, { value: 'days_open', label: 'Days open' }, { value: 'candidates', label: 'Candidates' }, { value: 'newest', label: 'Newest' }, { value: 'oldest', label: 'Oldest' }, { value: 'title', label: 'Title A–Z' }, { value: 'company', label: 'Company A–Z' }, { value: 'location', label: 'Location A–Z' }];

export default function MandatesPage() {
  const { isMember } = useAuth();
  const nav = useNavigate(); const loc = useLocation(); const [sp, setSp] = useSearchParams();
  const { settings } = useSettings(); const today = useToday(); const q = useMandates(); const asg = useAssignments(); const recruiterOf = useMemo(() => new Map((asg.data ?? []).map((a) => [a.mandate_id, a.member_name])), [asg.data]); const recruiter = sp.get('recruiter') ?? '';
  const [creating, setCreating] = useState<null | 'quick' | 'form'>(null);
  const sel = useSelection(); const qc = useQueryClient(); const [del, setDel] = useState<DeleteSpec | null>(null);
  const f: MandateFilters = { ...DEFAULT_FILTERS, q: sp.get('q') ?? '', view: ((sp.get('view') === 'idle' ? 'inactive' : sp.get('view')) as MandateView) ?? 'open', urgency: sp.get('urgency') ?? '', company: sp.get('company') ?? '', location: sp.get('location') ?? '',
    level: sp.get('level') ?? '', consultant: sp.get('consultant') ?? '', status: sp.get('status') ?? '', sort: (sp.get('sort') as MandateSort) ?? 'priority' };
  const set = (patch: Partial<MandateFilters>) => { const n = new URLSearchParams(sp); for (const [k, v] of Object.entries(patch)) { if (v && v !== (DEFAULT_FILTERS as never as Record<string, string>)[k]) n.set(k, String(v)); else n.delete(k); } setSp(n, { replace: true }); };
  const [text, setText] = useState(f.q); const dq = useDebounced(text, 200);
  // Mirror the debounced search text into the URL from an effect. Skip it once the browser has already moved to another page:
  // a card click navigates at once, but the next page (a lazy chunk) can take a while to appear, and this timer must not drag the user back.
  useEffect(() => { if (window.location.pathname === loc.pathname && dq !== (sp.get('q') ?? '')) set({ q: dq }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [dq]);

  const rows = useMemo(() => withClocks(q.data ?? [], { today, tz: settings.timezone, inactivityDays: settings.inactivityDays, nearCloseDays: settings.nearCloseDays }), [q.data, today, settings]);
  const k = useMemo(() => mandateKpis(rows), [rows]);
  /** Same tooltip shape on every tile: what it counts, the number, and its share of all mandates. */
  const tip = (title: string, def: string, n: number) => <TipBody title={title} def={def}><TipRow value={n} label="mandates" sub={k.total ? `${Math.round((n / k.total) * 100)}% of ${k.total}` : undefined} /></TipBody>;
  const base = useMemo(() => applyMandateFilters(rows, f), [rows, f.q, f.view, f.urgency, f.company, f.location, f.level, f.consultant, f.status, f.sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => (recruiter ? base.filter((x) => (recruiter === '__none' ? !recruiterOf.has(x.m.id) : recruiterOf.get(x.m.id) === recruiter)) : base), [base, recruiter, recruiterOf]);
  const facets = useMemo(() => ({ company: distinct(rows.map((r) => r.m.company_name)), location: distinct(rows.map((r) => r.m.location)), level: distinct(rows.map((r) => r.m.level)), consultant: distinct(rows.flatMap((r) => r.m.consultants)) }), [rows]);
  function bulkDelete() {
    const ids = [...sel.ids]; const n = ids.length; const what = `${n} mandate${n === 1 ? '' : 's'}`;
    setDel({ title: `Delete ${what} permanently?`, typed: true,
      goes: [`${what} and their history`, 'Their job-description files, checklist steps and reminders, comments, and consultant links', 'Each candidate’s link to these mandates and their status history there'],
      stays: ['Candidates stay in your Talent Pool, with their CVs and notes (unless you tick the box below)', 'Every mandate you did not tick'],
      option: { label: 'Also delete candidates who are only on these mandates', detail: 'with their CVs, notes and history; anyone also on another mandate stays' },
      run: async (withPeople, progress) => {
        let done = 0; let failed = 0; let people = 0; let filesLeft = 0;
        for (const id of ids) { try { const r = await api.deleteMandate(id, withPeople); people += r.candidates; filesLeft += r.filesLeft; done++; } catch { failed++; } progress(done + failed, n); }
        await Promise.all([...ALL_RECRUITMENT_KEYS, ['cand-detail'], ['candidate']].map((k) => qc.invalidateQueries({ queryKey: k })));
        if (done === 0 && failed > 0) throw new Error(`None of the ${n} mandates could be deleted. Nothing was changed.`);
        return { message: `Deleted ${done} mandate${done === 1 ? '' : 's'}${people ? ` and ${people} candidate${people === 1 ? '' : 's'}` : ''}`, warning: failed || filesLeft ? [failed ? `${failed} could not be deleted — try them again.` : '', filesLeft ? `${filesLeft} stored file${filesLeft === 1 ? '' : 's'} could not be removed (no longer linked to anything).` : ''].filter(Boolean).join(' ') : undefined };
      } });
  }
  const active = f.urgency || f.company || f.location || f.level || f.consultant || f.status || f.q || recruiter;

  return (
    <div className="stack">
      <div className="row wrap"><h1>Mandates</h1><span className="muted">{q.data ? `${list.length} shown of ${k.total}` : ''}</span>
        <div className="right row wrap"><DashButton />{!isMember && q.data && k.total > 0 && <button className={`btn ${sel.on ? 'primary' : ''}`} onClick={() => (sel.on ? sel.exit() : sel.setOn(true))} aria-pressed={sel.on}><Icon n="check" size={15} /> {sel.on ? 'Selecting' : 'Select'}</button>}{!isMember && <><button className="btn" onClick={() => setCreating('quick')}><Icon n="spark" size={15} /> Describe a mandate</button><button className="btn primary" onClick={() => setCreating('form')}><Icon n="plus" size={15} /> New mandate</button></>}</div></div>
      <AiStrip page="mandates" />
      {q.isLoading && <Loading />}{q.error && <ErrorBox error={q.error} retry={() => q.refetch()} />}
      {q.data && <>
        <div className="kpis" aria-label="Mandate summary">
          <Kpi n={k.total} label="Total" sub={`${k.active} active · ${k.onHold} on hold · ${k.closed} closed`} tip={tip('Total mandates', 'Every mandate you have created: Active + On hold + Closed.', k.total)} onClick={() => set({ view: 'all' })} />
          <Kpi n={k.active} label="Active" sub="on track + idle + overdue" tip={tip('Active', 'Mandates whose status is Active, whatever their health: On track + Idle + Overdue. On hold and Closed are not counted.', k.active)} tone="green" onClick={() => set({ view: 'active' })} />
          <Kpi n={k.onTrack} label="On track" tip={tip('On track', `Active, with activity in the last ${settings.inactivityDays} days and not past the target close date.`, k.onTrack)} tone="green" onClick={() => set({ view: 'on_track' })} />
          <Kpi n={k.idle} label="Idle" tip={tip('Idle', `Active, not yet overdue, but no activity for ${settings.inactivityDays}+ days (change in Settings).`, k.idle)} tone="amber" onClick={() => set({ view: 'inactive' })} sub={`no activity ${settings.inactivityDays}+ days`} />
          <Kpi n={k.overdue} label="Overdue" tip={tip('Overdue', 'Active, and past the target close date.', k.overdue)} tone="red" onClick={() => set({ view: 'overdue' })} />
          <Kpi n={k.onHold} label="On hold" tip={tip('On hold', 'Mandates you have paused.', k.onHold)} tone="info" onClick={() => set({ view: 'on_hold' })} />
          <Kpi n={k.closed} label="Closed" tip={tip('Closed', 'Filled or cancelled mandates.', k.closed)} tone="grey" onClick={() => set({ view: 'closed' })} />
          <Kpi n={k.critical} label="Critical" tip={tip('Critical', 'Open mandates (active or on hold) with Critical priority.', k.critical)} tone="red" onClick={() => set({ view: 'critical' })} />
          <Kpi n={k.nearClose} label="Nearing close" tip={tip('Nearing close', 'Open mandates whose target close date is within the warning window (see Settings).', k.nearClose)} tone="amber" onClick={() => set({ view: 'near_close' })} sub={`within ${settings.nearCloseDays} days`} />
        </div>
        <div className="card pad stack">
          <div className="row wrap">
            <div className="grow" style={{ minWidth: 220 }}><TextInput value={text} onChange={(e) => setText(e.target.value)} placeholder="Search title, company, location, consultant…" aria-label="Search mandates" /></div>
            <Seg value={f.view} onChange={(v) => set({ view: v })} options={VIEWS.map((x) => ({ value: x.v, label: x.label }))} />
          </div>
          <div className="filters">
            <Select aria-label="Priority" value={f.urgency} onChange={(e) => set({ urgency: e.target.value })} options={URGENCIES} placeholder="Priority: any" />
            <Select aria-label="Company" value={f.company} onChange={(e) => set({ company: e.target.value })} options={facets.company} placeholder="Company: any" />
            <Select aria-label="Location" value={f.location} onChange={(e) => set({ location: e.target.value })} options={facets.location} placeholder="Location: any" />
            {f.level && <span className="fchip">Level: {f.level}<button type="button" aria-label="Remove the level filter" onClick={() => set({ level: '' })}>×</button></span>}
            <Select aria-label="Consultant" value={f.consultant} onChange={(e) => set({ consultant: e.target.value })} options={facets.consultant} placeholder="Consultant: any" />
            {(asg.data?.length ?? 0) > 0 && <Select aria-label="Recruiter" value={recruiter} onChange={(e) => set({ recruiter: e.target.value } as never)} options={[{ value: '__none', label: 'With me (not handed over)' }, ...distinct((asg.data ?? []).map((a) => a.member_name)).map((n) => ({ value: n, label: n }))]} placeholder="Recruiter: any" />}
            <Select aria-label="Status" value={f.status} onChange={(e) => set({ status: e.target.value })} options={[{ value: 'active', label: 'Active' }, { value: 'on_hold', label: 'On hold' }, { value: 'closed', label: 'Closed (filled)' }, { value: 'cancelled', label: 'Cancelled' }]} placeholder="Status: any" />
            <Select aria-label="Sort" value={f.sort} onChange={(e) => set({ sort: e.target.value as MandateSort })} options={SORTS} />
            {(active || f.view !== 'open') && <button className="btn sm" onClick={() => { setText(''); setSp(new URLSearchParams(), { replace: true }); }}>Clear filters</button>}
          </div>
          <BandLegend />
        </div>
        {sel.on && <BulkBar sel={sel} noun="mandate" shown={list.length} total={list.length} onAll={() => sel.add(list.map((x) => x.m.id))} onDelete={bulkDelete} />}
        {list.length === 0
          ? <Empty title={k.total === 0 ? 'No mandates yet' : 'No mandates match these filters'}>{k.total === 0 ? 'Create your first mandate — or just describe it in a sentence.' : 'Try clearing a filter.'}</Empty>
          : <div className="grid auto">{list.map(({ m, clock }) => <Pick key={m.id} sel={sel} id={m.id} label={m.title}><MandateCard m={m} clock={clock} today={today} recruiter={recruiterOf.get(m.id)} onOpen={() => nav(`/mandates/${m.id}`)} /></Pick>)}</div>}
      </>}
      {del && <DeleteDialog spec={del} onClose={() => setDel(null)} onDone={() => { setDel(null); sel.exit(); }} />}
      {creating && <MandateForm startInQuick={creating === 'quick'} onClose={() => setCreating(null)} onSaved={(id) => { setCreating(null); nav(`/mandates/${id}`); }} />}
    </div>
  );
}
