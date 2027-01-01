import { useMemo, useRef, useState } from 'react';
import { DashButton } from '../shell/DashDock';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../data/api';
import { ALL_RECRUITMENT_KEYS, K, useAction, useAgencies, useConfig, useMandate, useMandateAgencies, usePipeline, useSettings, useToday } from '../../data/hooks';
import { BAND_META, computeBand, computeClock } from '../../domain/mandateClock';
import type { PipelineRow, Step } from '../../domain/types';
import { fmtDate, fmtDateTime, fmtDateShort, fmtTime } from '../../lib/time';
import { validateDocument } from '../../lib/storage';
import { Chip, Empty, ErrorBox, Field, Icon, Loading, Progress, Ring, Section, Select, Tabs, TextArea, TextInput } from '../../ui/kit';
import { FunnelChart } from '../../ui/charts';
import { funnelSteps } from '../../domain/analytics';
import { Modal } from '../../ui/Modal';
import { DeleteDialog, type DeleteSpec } from '../../ui/DeleteDialog';
import { useConfirm } from '../../ui/Confirm';
import { useToast } from '../../ui/Toast';
import { FitBadge, FitDrawer } from '../fit/FitReport';
import { fitState, inputsKey, scoreMany } from '../fit/scoring';
import { CriteriaDialog, importanceLabel } from './CriteriaDialog';
import { KeywordCard } from './KeywordCard';
import { standingOf } from '../../domain/rankOrder';
import { CAND_SORTS, FIT_BANDS, NO_CAND_FILTER, STATUS_WORD, candFilterOn, filterCands, sortCands, textMatches, type CandFilter, type CandSortKey, type SortState } from '../../domain/listSort';
import { ListBar, SortTh } from '../../ui/ListControls';
import { useAuth } from '../auth/AuthProvider';
import { AiBulkBar, AiJdCard, AiKeywordsCard, AiScoreChip } from '../ai/AiCards';
import { AiStrip } from '../ai/AiStrip';
import { CandidateForm } from '../talent/CandidateForm';
import { StageDialog } from '../talent/StageDialog';
import { useCvIntake } from '../talent/CvIntake';
import { MandateForm } from './MandateForm';
import { bandStyle, stateChip } from './MandateCard';
import { PriorityPicker } from './PriorityPicker';
import { RecruiterPicker } from './RecruiterPicker';
import { MandateSignalCard } from '../signals/SignalCards';
import { AiTidy } from '../ai/AiTidy';

type Tab = 'candidates' | 'workflow' | 'activity' | 'comments';

/** "5–10 years", "8+ years", "up to 10 years" — or a dash when none was set. */
const expText = (lo: number | null | undefined, hi: number | null | undefined): string => (lo != null && hi != null ? (lo === hi ? `${lo} years` : `${lo}–${hi} years`) : lo != null ? `${lo}+ years` : hi != null ? `up to ${hi} years` : '—');

export default function MandateDetail() {
  const { id } = useParams(); const nav = useNavigate(); const qc = useQueryClient();
  const { settings } = useSettings(); const today = useToday(); const { isMember, dataUid } = useAuth(); const confirm = useConfirm();
  const q = useMandate(id); const pipe = usePipeline(); const agencies = useAgencies(); const links = useMandateAgencies(); const cfg = useConfig();
  const { run, busy } = useAction();
  const [del, setDel] = useState<DeleteSpec | null>(null);
  const [tab, setTab] = useState<Tab>('candidates'); const [edit, setEdit] = useState(false); const [addCand, setAddCand] = useState(false); const [statusDlg, setStatusDlg] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const m = q.data;
  const clock = useMemo(() => (m ? computeClock(m, { today, tz: settings.timezone, inactivityDays: settings.inactivityDays, nearCloseDays: settings.nearCloseDays }) : null), [m, today, settings]);
  const docs = useQuery({ queryKey: ['mandate-detail', 'docs', id], queryFn: () => api.documents(id!), enabled: !!id });
  const steps = useQuery({ queryKey: ['mandate-detail', 'steps', id], queryFn: () => api.steps({ mandateId: id }), enabled: !!id && tab === 'workflow' });
  const acts = useQuery({ queryKey: ['mandate-detail', 'acts', id], queryFn: () => api.activities(id!), enabled: !!id && tab === 'activity' });
  const comments = useQuery({ queryKey: ['mandate-detail', 'comments', id], queryFn: () => api.comments({ mandateId: id }), enabled: !!id && tab === 'comments' });
  const funnel = useQuery({ queryKey: ['funnel', id], queryFn: () => api.funnel(id), enabled: !!id && tab === 'candidates' });
  const [comment, setComment] = useState('');
  const refresh = [...ALL_RECRUITMENT_KEYS, ['mandate-detail'], K.mandateAgencies, ['scores'], ['fit'], ['cv-ids'], ['criteria'], ['mandate-findings'], ['findings']];
  // fit scores: who has a CV, what each is scored at, and whether that score still matches the CV and JD
  const toast = useToast();
  const candIds = (pipe.data ?? []).filter((p) => p.mandate_id === id).map((p) => p.candidate_id);
  const scores = useQuery({ queryKey: ['scores', id], queryFn: () => api.mandateScores(id!), enabled: !!id });
  const criteria = useQuery({ queryKey: ['criteria', id], queryFn: () => api.criteria(id!), enabled: !!id });
  const allFindings = useQuery({ queryKey: ['mandate-findings', id], queryFn: () => api.mandateFindings(id!), enabled: !!id });
  const aiFits = useQuery({ queryKey: ['ai', 'fits', id], queryFn: () => api.aiFits(id!), enabled: !!id }); const aiMap = new Map((aiFits.data ?? []).map((x) => [x.candidate_id, x]));
  const [critOpen, setCritOpen] = useState(false);
  const cvIds = useQuery({ queryKey: ['cv-ids', id, candIds.join(',')], queryFn: () => api.cvIds(candIds), enabled: !!id && candIds.length > 0 });
  const [stageRow, setStageRow] = useState<PipelineRow | null>(null); // "Update status" without leaving the mandate
  const added = async (cid: string) => { void cid; await Promise.all(refresh.map((k) => qc.invalidateQueries({ queryKey: k }))); toast.ok('Candidate added to this mandate'); };
  const intake = useCvIntake({ presetMandateId: id, onSaved: added, afterBatch: () => { void Promise.all(refresh.map((k) => qc.invalidateQueries({ queryKey: k }))); } });
  const [fitOpen, setFitOpen] = useState<{ candidateId: string; who: string; stale: boolean } | null>(null); const [scoring, setScoring] = useState<{ done: number; total: number } | null>(null); const [aq, setAq] = useState(''); const [akind, setAkind] = useState(''); const [aold, setAold] = useState(false); const [cq, setCq] = useState(''); // search and order for the activity and comments tabs
  const [cf, setCf] = useState<CandFilter>(NO_CAND_FILTER); const [csort, setCsort] = useState<SortState<CandSortKey> | null>(null); // the candidate list: what to show, and in which order (null = the page's own: best fit first once anyone is scored)

  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} retry={() => q.refetch()} />;
  if (!m || !clock) return <Empty title="Mandate not found"><Link to="/mandates">Back to mandates</Link></Empty>;
  const band = computeBand(m, clock);
  const cands = (pipe.data ?? []).filter((p) => p.mandate_id === m.id);
  const myLinks = (links.data ?? []).filter((l) => l.mandate_id === m.id);
  const agName = (aid: string) => (agencies.data ?? []).find((a) => a.id === aid)?.name ?? '—';
  const current = (docs.data ?? []).find((d) => d.is_current && d.kind === 'jd');
  const older = (docs.data ?? []).filter((d) => !d.is_current);
  const stageLabel = (k: string) => cfg.allStages.find((s) => s.key === k)?.label ?? k;
  const scoreMap = new Map((scores.data ?? []).map((s) => [s.candidate_id, s]));
  const findingsBy = new Map<string, NonNullable<typeof allFindings.data>>(); for (const f of allFindings.data ?? []) findingsBy.set(f.candidate_id, [...(findingsBy.get(f.candidate_id) ?? []), f]);
  const fitReady = !!scores.data && !!docs.data && !!criteria.data && !!allFindings.data && (cands.length === 0 || !!cvIds.data); // until all three are in, show nothing about fit rather than a wrong flash
  const fitRows = cands.map((c) => ({ c, ai: aiMap.get(c.candidate_id)?.score ?? null, aiBand: aiMap.get(c.candidate_id)?.band ?? null, score: scoreMap.get(c.candidate_id), state: fitState(scoreMap.get(c.candidate_id), cvIds.data?.get(c.candidate_id), current?.id, inputsKey(c, m, { criteria: criteria.data ?? [], findings: findingsBy.get(c.candidate_id) ?? [] })) }));
  const todo = fitReady ? fitRows.filter((r) => r.state === 'unscored' || r.state === 'stale') : []; const staleN = todo.filter((r) => r.state === 'stale').length; const noCvN = fitReady ? fitRows.filter((r) => r.state === 'no_cv').length : 0;
  const anyAi = fitRows.some((r) => r.ai != null); const aiTodo = fitReady ? cands.filter((c) => cvIds.data?.has(c.candidate_id) && !aiMap.has(c.candidate_id)).map((c) => ({ id: c.candidate_id, name: c.name })) : []; const anyScore = fitRows.some((r) => r.score); const sortKey: CandSortKey = csort?.key ?? (anyScore ? 'ranked' : 'default'); const sortDef = CAND_SORTS.find((x) => x.value === sortKey)!; const sortDir = csort?.dir ?? sortDef.firstDir;
  const ranked = sortKey === 'ranked' && anyScore; const filtered = filterCands(fitRows, cf); const shown = sortCands(filtered, sortKey, sortDir, cfg.allStages.map((x) => x.key)); // "best fit first": still in the process first, then those who left on their own, then those turned down — each by fit
  /** Scores the given candidates against the current JD, one after another, on this device. */
  async function scoreAll(rows: typeof fitRows) {
    if (!rows.length) return; setScoring({ done: 0, total: rows.length });
    try {
      const s = await scoreMany(m!.id, rows.map((r) => r.c.candidate_id), (done, total) => setScoring({ done, total }));
      await Promise.all(refresh.map((k) => qc.invalidateQueries({ queryKey: k })));
      if (s.noJd) toast.warn('This mandate has no job description to score against.');
      else if (s.scored) toast.ok(`Scored ${s.scored} candidate${s.scored === 1 ? '' : 's'}${s.unreadable ? ` · ${s.unreadable} CV${s.unreadable === 1 ? '' : 's'} had no readable text` : ''}`);
      else toast.warn(s.unreadable ? 'The CVs have no readable text (scans?), so they could not be scored.' : 'Nothing could be scored — check the job description has readable text.');
    } finally { setScoring(null); }
  }

  async function upload(file: File | undefined) {
    if (!file) return; const bad = validateDocument(file);
    if (bad) { await run(async () => { throw new Error(bad); }); return; }
    if (current && !(await confirm({ title: 'Replace the job description?', body: `“${current.file_name}” will be kept in history and “${file.name}” becomes the current JD.`, confirm: 'Replace' }))) return;
    const { readText } = await import('../../lib/cvImport'); const t = await readText(file); // read on this device, so candidates can be scored against it
    const ok = await run(() => api.uploadJd(m!.id, dataUid!, file, t.ok ? t.text : null), { success: current ? 'JD replaced' : 'JD uploaded', invalidate: refresh });
    if (fileRef.current) fileRef.current.value = '';
    if (ok && !t.ok) toast.warn(`${t.message} Candidates cannot be scored against it until a readable version is uploaded.`);
    else if (ok) { const have = await api.cvIds(candIds); const withCv = fitRows.filter((r) => have.has(r.c.candidate_id)); if (withCv.length) await scoreAll(withCv); } // re-score everyone who has a CV against the new JD
  }
  /** Delete this mandate: what goes, what stays, and the choice about its candidates — all from the real numbers. */
  async function openDelete() {
    const p = await run(() => api.deletePreview('mandate', m!.id)); if (!p) return; const n = (k: string) => Number(p[k] ?? 0); const plural = (x: number, w: string) => `${x} ${w}${x === 1 ? '' : 's'}`;
    const goes = [`The mandate “${m!.title}”${m!.company_name ? ` (${m!.company_name})` : ''} and its history`, n('documents') ? `${plural(n('documents'), 'job-description file')}` : '', n('steps') ? `${plural(n('steps'), 'checklist step')} and their reminders` : '', n('agencies') ? `The link to ${plural(n('agencies'), 'consultant/agency')}` : '', n('comments') ? `${plural(n('comments'), 'comment')} on the mandate` : '', n('candidates') ? `Each candidate’s link to this mandate and their status history here` : ''].filter(Boolean);
    const stays = n('candidates') ? [`${plural(n('candidates'), 'candidate')} stay in your Talent Pool, with their CVs and notes (unless you tick the box below)`] : [];
    setDel({ title: `Delete the mandate “${m!.title}”?`, goes, stays, typed: true,
      option: n('exclusive_candidates') ? { label: `Also delete the ${plural(n('exclusive_candidates'), 'candidate')} who ${n('exclusive_candidates') === 1 ? 'is' : 'are'} only on this mandate`, detail: 'with their CVs, notes and history' } : undefined,
      copy: { fileName: `mandate-${(m!.title || 'mandate').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`, get: () => api.exportRecord('mandate', m!.id) },
      run: async (withPeople) => { const r = await api.deleteMandate(m!.id, withPeople); await Promise.all(refresh.map((k) => qc.invalidateQueries({ queryKey: k }))); return { message: `Deleted “${r.name}”${r.candidates ? ` and ${plural(r.candidates, 'candidate')}` : ''}`, warning: r.filesLeft ? `${plural(r.filesLeft, 'stored file')} could not be removed — they are no longer linked to anything.` : undefined }; } });
  }
  async function removeJd(d: { id: string; file_name: string; is_current: boolean }) {
    if (!(await confirm({ title: `Delete “${d.file_name}”?`, body: d.is_current ? 'This is the current job description. If an earlier version exists it becomes the current one. The file is removed for good.' : 'This earlier version is removed for good.', confirm: 'Delete file', danger: true }))) return;
    await run(() => api.deleteDocument('jd', d.id), { success: 'File deleted', invalidate: refresh });
  }
  async function removeCandidate(e: React.MouseEvent, c: { candidate_id: string; name: string }) {
    e.stopPropagation();
    if (!(await confirm({ title: `Remove ${c.name} from this mandate?`, body: `${c.name} stays in your Talent Pool and on any other mandate. Only the link to this mandate (and their checklist steps here) is removed.`, confirm: 'Remove from mandate', danger: true }))) return;
    await run(() => api.unlinkCandidate(c.candidate_id, m!.id), { success: `${c.name} removed from this mandate`, invalidate: refresh });
  }
  async function removeComment(id: string) { if (await confirm({ title: 'Delete this comment?', body: 'It is removed for good.', confirm: 'Delete', danger: true })) await run(() => api.deleteComment(id), { success: 'Comment deleted', invalidate: refresh }); }
  async function openDoc(path: string, name: string, download: boolean) {
    await run(async () => { const url = await api.documentUrl(path, download ? name : undefined); window.open(url, '_blank', 'noopener'); });
  }

  return (
    <div className="stack">
      <div className="row"><button className="btn sm" onClick={() => nav('/mandates')}><Icon n="back" size={15} /> Mandates</button>
        <div className="right row wrap"><DashButton />
          <button className="btn" onClick={() => setAddCand(true)}><Icon n="plus" size={15} /> Add candidate</button>
          <button className="btn" onClick={intake.choose} disabled={intake.reading} title="Upload one CV (the form is filled in for you) or several at once — they are added to this mandate"><Icon n="upload" size={15} /> {intake.reading ? 'Reading…' : 'Upload CVs'}</button>
          {!isMember && <><button className="btn" onClick={() => setStatusDlg(true)}>Change status</button>
          <button className="btn danger-ghost" onClick={openDelete} disabled={busy}><Icon n="trash" size={15} /> Delete</button>
          <button className="btn primary" onClick={() => setEdit(true)}><Icon n="edit" size={15} /> Edit</button></>}</div></div>
      <AiStrip page="mandate" />
      <MandateSignalCard id={m.id} />

      <div className="card" style={{ overflow: 'hidden' }}>
        <div className="band" style={{ ...bandStyle(band.primary), padding: '16px 20px' }}>
          <div className="grow"><div style={{ fontSize: 22, fontWeight: 750 }}>{m.title}</div><div style={{ opacity: .9 }}>{m.company_name} {m.confidential && '· 🔒 Confidential'}</div></div>
          <span className="tag">{BAND_META[band.primary].label}</span>
        </div>
        {band.secondary.length > 0 && <div className="band-sub">{band.secondary.map((s) => <i key={s} style={{ ['--c' as string]: `var(${BAND_META[s].colorVar})` }} title={BAND_META[s].hint} />)}</div>}
        <div className="row wrap" style={{ padding: '10px 20px', gap: 8 }}>{stateChip(clock, m)}{band.secondary.map((s) => <Chip key={s}>{BAND_META[s].label}</Chip>)}{m.waiting_on && <Chip tone="amber">Waiting on {m.waiting_on}</Chip>}{m.status_note && <span className="small muted">“{m.status_note}”</span>}</div>
        <div style={{ padding: '0 20px 12px' }} className="stack-s"><PriorityPicker id={m.id} value={m.urgency} readOnly={isMember} /><RecruiterPicker id={m.id} readOnly={isMember} /></div>
      </div>

      {clock.state !== 'closed' && clock.alerts.length > 0 && (
        <div className="stack-s" role="alert">{clock.alerts.map((a) => <div key={a.kind} className={`alert-line ${a.level}`} style={{ padding: '10px 14px', fontSize: 13.5 }}><Icon n="alert" size={16} /><b>{a.level === 'critical' ? 'ACTION NEEDED' : a.level === 'high' ? 'ATTENTION' : 'NOTE'}</b><span>{a.message}</span></div>)}</div>
      )}

      <div className="split">
        <div className="stack">
          <div className="grid g2">
            <Section title="30-day clock" sub={clock.clockStarted ? `started ${fmtDate(m.started_on)}` : 'not started'}>
              <div className="row gap-l"><Ring pct={clock.clockProgress * 100} label={clock.clockDay ? `D${clock.clockDay}` : '—'} color={clock.clockExpired ? 'var(--red)' : 'var(--gold)'} />
                <div className="stack-s small"><div><b>{clock.daysOpen}</b> <span className="muted">days open</span></div><div><b className={clock.idleDays >= settings.inactivityDays && m.status === 'active' ? 'red' : ''}>{clock.idleDays}</b> <span className="muted">days since meaningful activity</span></div>
                  <div className="muted tiny">Last: {m.last_activity_at ? fmtDateTime(m.last_activity_at, settings.timezone) : 'none yet'}</div></div></div>
              {!clock.clockStarted && <div className="banner warn small" style={{ marginTop: 10 }}>{isMember ? 'The 30-day clock has not been started yet.' : <>Add a Work start date to start the 30-day clock. <button className="btn xs" onClick={() => setEdit(true)}>Set date</button></>}</div>}
            </Section>
            <Section title="Mandate details">
              <dl className="kv"><dt>Location</dt><dd>{m.location ?? '—'}</dd><dt>Work mode</dt><dd>{m.work_mode ?? '—'}</dd><dt>Positions</dt><dd>{m.positions} · {m.joined_count} joined</dd><dt>Experience</dt><dd>{expText(m.exp_min, m.exp_max)}</dd>{m.level && <><dt>Level</dt><dd>{m.level}</dd></>}
                <dt>Reporting to</dt><dd>{m.reporting_to ?? '—'}</dd><dt>Span</dt><dd>{m.span ?? '—'}</dd><dt>Budget</dt><dd>{m.budget ?? '—'}</dd><dt>Hiring manager</dt><dd>{m.stakeholder ?? '—'}</dd>
                <dt>Received</dt><dd>{fmtDate(m.received_on)}</dd><dt>Target close</dt><dd>{fmtDate(m.target_close)}{clock.daysToClose !== null && clock.state !== 'closed' && <span className={clock.daysToClose < 0 ? 'red' : 'muted'}> ({clock.daysToClose < 0 ? `${-clock.daysToClose}d late` : `${clock.daysToClose}d left`})</span>}</dd>
                <dt>Advertising</dt><dd>{m.confidential ? 'Confidential' : 'Open for advertisement'}</dd>{m.notes && <><dt>Notes</dt><dd>{m.notes}</dd></>}</dl>
            </Section>
          </div>

          <div className="card pad"><Tabs value={tab} onChange={setTab} tabs={[{ value: 'candidates', label: `Candidates (${cands.length})` }, { value: 'workflow', label: `Workflow ${m.open_steps ? `(${m.open_steps} open)` : ''}` }, { value: 'activity', label: 'Activity' }, { value: 'comments', label: 'Comments' }]} />
            {tab === 'candidates' && (
              <div className="stack">
                {funnel.data && funnel.data.length > 0 && cands.length > 0 && <FunnelChart steps={funnelSteps(funnel.data)} />}
                {cands.length > 0 && fitReady && (scoring
                  ? <div className="fit-banner small" role="status"><span className="spinner" /> Scoring CVs against the job description… {scoring.done} of {scoring.total}</div>
                  : !current ? <div className="fit-banner small"><Icon n="spark" size={16} /><span className="grow">Upload the job description to rank these candidates by how well their CVs fit it.</span><button className="btn sm" onClick={() => fileRef.current?.click()}>Upload JD</button></div>
                  : todo.length > 0 ? <div className="fit-banner small"><Icon n="spark" size={16} /><span className="grow"><b>{todo.length}</b> candidate{todo.length === 1 ? '' : 's'} {staleN === todo.length ? 'have a fit score that is out of date' : 'have a CV that is not scored against the job description yet'}. The score is calculated on your device.</span><button className="btn sm primary" onClick={() => scoreAll(todo)}>Score now</button></div>
                  : <div className="row wrap small muted"><span className="grow">{anyScore ? (ranked ? `Ranked by fit with “${current.file_name}” — people still in the process first, then those who left on their own, then those turned down${noCvN ? ` · ${noCvN} without a CV` : ''}.` : `Fit is measured against “${current.file_name}”${noCvN ? ` · ${noCvN} without a CV` : ''}.`) : noCvN ? `${noCvN} candidate${noCvN === 1 ? ' has' : 's have'} no CV, so cannot be scored.` : ''}</span></div>)}
                {cands.length > 0 && <AiBulkBar mandate={m} jdDoc={current} criteria={(criteria.data ?? []).map((c) => ({ text: c.text, importance: c.importance }))} todo={aiTodo} done={cands.filter((c) => aiMap.has(c.candidate_id)).length} total={cands.filter((c) => cvIds.data?.has(c.candidate_id)).length} />}
                {cands.length > 1 && <ListBar
                  search={{ value: cf.q, onChange: (v) => setCf({ ...cf, q: v }), placeholder: 'Search name or company…', label: 'Search these candidates' }}
                  filters={[
                    { key: 'stage', label: 'Stage', value: cf.stage, onChange: (v) => setCf({ ...cf, stage: v }), placeholder: 'Stage: any', options: cfg.allStages.filter((x) => cands.some((c) => c.stage === x.key)).map((x) => ({ value: x.key, label: x.label })) },
                    { key: 'status', label: 'Status', value: cf.status, onChange: (v) => setCf({ ...cf, status: v }), placeholder: 'Status: any', options: [{ value: 'live', label: 'Still in the process' }, ...(['offered', 'selected', 'active', 'on_hold', 'joined', 'rejected', 'dropped'] as const).filter((st) => cands.some((c) => c.status === st)).map((st) => ({ value: st, label: STATUS_WORD[st] }))] },
                    { key: 'source', label: 'Source', value: cf.source, onChange: (v) => setCf({ ...cf, source: v }), placeholder: 'Source: any', options: [...new Set(cands.map((c) => c.source).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b)) },
                    ...(anyScore ? [{ key: 'fit', label: 'Fit', value: cf.fit, onChange: (v: string) => setCf({ ...cf, fit: v }), placeholder: 'Fit: any', options: FIT_BANDS }] : []),
                  ]}
                  sort={{ value: sortKey, onChange: (v) => setCsort({ key: v as CandSortKey, dir: CAND_SORTS.find((x) => x.value === v)!.firstDir }), options: CAND_SORTS.filter((x) => (anyScore || (x.value !== 'ranked' && x.value !== 'fit')) && (anyAi || x.value !== 'ai')).map((x) => ({ value: x.value, label: x.label })),
                    dir: sortDir, onDir: sortKey === 'ranked' || sortKey === 'default' ? undefined : (d) => setCsort({ key: sortKey, dir: d }) }}
                  count={{ shown: shown.length, total: cands.length, noun: 'candidate' }} onClear={candFilterOn(cf) ? () => setCf(NO_CAND_FILTER) : undefined} />}
                {cands.length === 0 ? <Empty title="No candidates yet"><div className="row wrap" style={{ justifyContent: 'center' }}><button className="btn primary" onClick={() => setAddCand(true)}>Add the first candidate</button><button className="btn" onClick={intake.choose}><Icon n="upload" size={15} /> Upload CVs</button></div></Empty> :
                  shown.length === 0 ? <Empty title="No candidates match these filters"><button className="btn sm" onClick={() => setCf(NO_CAND_FILTER)}>Clear filters</button></Empty> : <div className="scroll-x"><table className="t"><thead><tr><SortTh label="Candidate" k="name" sort={csort} onSort={setCsort} /><SortTh label="Fit" k="fit" sort={csort} onSort={setCsort} firstDir="desc" title="Sort by fit — how well the CV fits the job description" />{anyAi && <SortTh label="AI" k="ai" sort={csort} onSort={setCsort} firstDir="desc" title="Sort by the AI deep-read score" />}<SortTh label="Current role" k="company" sort={csort} onSort={setCsort} className="hide-sm" title="Sort by current company" /><SortTh label="Stage" k="stage" sort={csort} onSort={setCsort} /><SortTh label="Status" k="status" sort={csort} onSort={setCsort} /><SortTh label="Source" k="source" sort={csort} onSort={setCsort} className="hide-sm" /><SortTh label="Updated" k="updated" sort={csort} onSort={setCsort} firstDir="desc" className="hide-sm" /><th><span className="sr-only">Remove</span></th></tr></thead>
                    <tbody>{shown.map(({ c, score, state, ai, aiBand }, i) => (
                      <tr key={c.association_id} className="click" onClick={() => nav(`/talent/${c.candidate_id}`)}>
                        <td><b>{ranked && score ? <span className="muted tiny">#{i + 1} </span> : null}{c.name}</b></td>
                        <td><FitBadge score={score?.score} band={score?.band} state={fitReady ? state : undefined} onClick={score ? () => setFitOpen({ candidateId: c.candidate_id, who: c.name, stale: state === 'stale' }) : undefined} /></td>{anyAi && <td><AiScoreChip score={ai} band={aiBand} /></td>}<td className="small dim hide-sm">{[c.designation, c.current_company].filter(Boolean).join(' · ') || '—'}</td><td>{stageLabel(c.stage)}</td>
                        <td><Chip tone={c.status === 'joined' ? 'gold' : c.status === 'offered' || c.status === 'selected' ? 'green' : c.status === 'rejected' || c.status === 'dropped' ? 'red' : undefined}>{c.status.replace('_', ' ')}</Chip>{(c.status === 'rejected' || c.status === 'dropped') && c.closed_reason && <div className="tiny muted" style={{ marginTop: 2, maxWidth: 190 }}>{c.closed_reason.replace(/^Other:\s*/, '')}{standingOf(c.status, c.closed_reason) === 'left' ? ' — still a fit on paper' : ''}</div>} <button className="btn xs" onClick={(e) => { e.stopPropagation(); setStageRow(c); }} aria-label={`Update status of ${c.name}`} title="Change this candidate's stage or status here — no need to open the profile">Update status</button></td>
                        <td className="small hide-sm">{c.source ?? '—'}</td><td className="small muted hide-sm">{fmtDateShort(c.stage_updated_at.slice(0, 10))}</td>
                        <td>{!isMember && <button className="btn xs danger-ghost" onClick={(e) => removeCandidate(e, c)} aria-label={`Remove ${c.name} from this mandate`} title="Remove from this mandate (they stay in the Talent Pool)"><Icon n="trash" size={12} /></button>}</td></tr>))}</tbody></table></div>}
              </div>)}
            {tab === 'workflow' && <Workflow readOnly={isMember} steps={steps.data} loading={steps.isLoading} error={steps.error} onChange={() => qc.invalidateQueries({ queryKey: ['mandate-detail'] }).then(() => qc.invalidateQueries({ queryKey: K.mandates }))} />}
            {tab === 'activity' && (acts.isLoading ? <Loading /> : (acts.data ?? []).length === 0 ? <Empty title="No activity recorded yet" /> :
              <div className="stack">{acts.data!.length > 4 && <ListBar search={{ value: aq, onChange: setAq, placeholder: 'Search the activity…', label: 'Search the activity' }}
                filters={[{ key: 'kind', label: 'Kind of activity', value: akind, onChange: setAkind, placeholder: 'Kind: any', options: [...new Set(acts.data!.map((a) => a.kind))].sort().map((k) => ({ value: k, label: k.replace(/_/g, ' ') })) }]}
                sort={{ value: aold ? 'old' : 'new', onChange: (v) => setAold(v === 'old'), label: 'Order of the activity', options: [{ value: 'new', label: 'Newest first' }, { value: 'old', label: 'Oldest first' }] }}
                count={{ shown: acts.data!.filter((a) => (!akind || a.kind === akind) && textMatches([a.summary, a.kind.replace(/_/g, ' ')], aq)).length, total: acts.data!.length, noun: 'event' }} onClear={aq.trim() || akind ? () => { setAq(''); setAkind(''); } : undefined} />}
              <div className="timeline">{[...acts.data!].filter((a) => (!akind || a.kind === akind) && textMatches([a.summary, a.kind.replace(/_/g, ' ')], aq)).sort((x, y) => (aold ? 1 : -1) * x.occurred_at.localeCompare(y.occurred_at)).map((a) => <div key={a.id} className="tl-item"><div className="small"><b>{a.summary ?? a.kind}</b></div><div className="tiny muted">{fmtDateTime(a.occurred_at, settings.timezone)} · {a.kind.replace(/_/g, ' ')}</div></div>)}</div></div>)}
            {tab === 'comments' && (
              <div className="stack">
                {!isMember && <div className="row" style={{ alignItems: 'flex-start' }}><div className="grow"><TextArea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Add a comment (counts as meaningful activity)…" /><AiTidy value={comment} onApply={setComment} /></div>
                  <button className="btn primary" disabled={busy || !comment.trim()} onClick={async () => { await run(() => api.addComment({ mandateId: m.id, body: comment }), { success: 'Comment added', invalidate: refresh }); setComment(''); }}>Add</button></div>}
                {(comments.data ?? []).length > 3 && <ListBar search={{ value: cq, onChange: setCq, placeholder: 'Search the comments…', label: 'Search the comments' }} count={{ shown: (comments.data ?? []).filter((c) => textMatches([c.body], cq)).length, total: (comments.data ?? []).length, noun: 'comment' }} />}
                {(comments.data ?? []).filter((c) => textMatches([c.body], cq)).map((c) => <div key={c.id} className="card pad small"><div style={{ whiteSpace: 'pre-wrap' }}>{c.body}</div><div className="tiny muted" style={{ marginTop: 4 }}>{fmtDateTime(c.created_at, settings.timezone)}{c.candidate_id && ' · on a candidate'}</div><button className="btn xs danger-ghost" style={{ marginTop: 6 }} onClick={() => removeComment(c.id)} aria-label="Delete this comment"><Icon n="trash" size={12} /> Delete</button></div>)}
                {comments.data?.length === 0 && <Empty title="No comments yet" />}
              </div>)}
          </div>
        </div>

        <div className="stack">
          <Section title="Job description" actions={<><input ref={fileRef} type="file" hidden aria-label="Upload the job description" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => upload(e.target.files?.[0])} />{!isMember && <button className="btn sm" disabled={busy} onClick={() => fileRef.current?.click()}><Icon n="upload" size={14} /> {current ? 'Replace' : 'Upload'}</button>}</>}>
            {current ? (
              <div className="stack-s"><div className="row"><Icon n="file" /><div className="grow"><div className="bold trunc">{current.file_name}</div><div className="tiny muted">{((current.size ?? 0) / 1024).toFixed(0)} KB · uploaded {fmtDateTime(current.created_at, settings.timezone)}</div></div></div>
                <div className="row wrap"><button className="btn sm" onClick={() => openDoc(current.path, current.file_name, false)}>View</button><button className="btn sm" onClick={() => openDoc(current.path, current.file_name, true)}><Icon n="download" size={14} /> Download</button>{!isMember && <button className="btn sm danger-ghost" onClick={() => removeJd(current)} aria-label={`Delete ${current.file_name}`}><Icon n="trash" size={14} /> Delete</button>}</div>
                {older.length > 0 && <details><summary className="small muted" style={{ cursor: 'pointer' }}>{older.length} earlier version{older.length > 1 ? 's' : ''}</summary>{older.map((d) => <div key={d.id} className="row small" style={{ marginTop: 6 }}><span className="grow trunc">{d.file_name}</span><span className="muted tiny">{fmtDateShort(d.created_at.slice(0, 10))}</span><button className="btn xs" onClick={() => openDoc(d.path, d.file_name, true)}>Download</button><button className="btn xs danger-ghost" onClick={() => removeJd(d)} aria-label={`Delete ${d.file_name}`}><Icon n="trash" size={12} /></button></div>)}</details>}
              </div>) : <Empty title="No JD uploaded">PDF or Word, up to 10 MB. Stored privately.</Empty>}
          </Section>
          <AiJdCard mandate={m} jdDoc={current} criteria={(criteria.data ?? []).map((c) => ({ text: c.text, importance: c.importance }))} />
          <Section title="What else to look for" sub="beyond the JD" actions={isMember ? undefined : <button className="btn sm" onClick={() => setCritOpen(true)}><Icon n="edit" size={14} /> {(criteria.data ?? []).length ? 'Edit' : 'Add'}</button>}>
            {(criteria.data ?? []).length === 0 ? <div className="small muted">Nothing beyond the job description yet. After you speak to the hiring manager, add what else they want — it counts in every candidate’s fit score.</div>
              : <div className="crit-chips">{criteria.data!.map((c) => <Chip key={c.id} tone={c.importance === 'must' ? 'gold' : c.importance === 'nice' ? undefined : 'info'} title={importanceLabel(c.importance)}>{c.importance === 'must' ? '★ ' : ''}{c.text}</Chip>)}</div>}
          </Section>
          <KeywordCard mandateId={m.id} title={m.title} location={m.location} company={m.company_name ?? null} jdDoc={current} criteria={(criteria.data ?? []).map((c) => ({ text: c.text, importance: c.importance }))} />
          <AiKeywordsCard mandate={m} jdDoc={current} criteria={(criteria.data ?? []).map((c) => ({ text: c.text, importance: c.importance }))} />
          <Section title="Consultants & agencies" actions={isMember ? undefined : <AddConsultant mandateId={m.id} refresh={refresh} />}>
            {myLinks.length === 0 ? <div className="muted small">Not shared with any external consultant.</div> : <div className="stack-s">{myLinks.map((l) => (
              <div key={l.id} className="row"><Chip tone="purple">{agName(l.agency_id)}</Chip><span className="small muted grow">{l.shared_at ? `shared ${fmtDateShort(l.shared_at.slice(0, 10))}` : 'assigned, not yet shared'}</span>
                {!isMember && <button className="btn xs" onClick={() => run(() => api.setShared(l.id, !l.shared_at), { invalidate: refresh })}>{l.shared_at ? 'Unshare' : 'Mark shared'}</button>}
                {!isMember && <button className="btn xs danger" onClick={async () => { if (await confirm({ title: 'Remove consultant?', body: `${agName(l.agency_id)} will be unassigned from this mandate.`, confirm: 'Remove', danger: true })) run(() => api.removeMandateAgency(l.id), { invalidate: refresh }); }} aria-label="Remove">✕</button>}</div>))}</div>}
          </Section>
          <Section title="Checklist progress"><div className="stack-s"><Progress pct={m.open_steps + m.done_steps ? (m.done_steps / (m.open_steps + m.done_steps)) * 100 : 0} /><div className="small muted">{m.done_steps} done · {m.open_steps} open{m.overdue_steps > 0 && <span className="red"> · {m.overdue_steps} overdue</span>}</div></div></Section>
        </div>
      </div>

      {!isMember && edit && <MandateForm mandate={m} onClose={() => setEdit(false)} onSaved={() => setEdit(false)} />}
      {addCand && <CandidateForm presetMandateId={m.id} onClose={() => setAddCand(false)} onSaved={(cid) => { setAddCand(false); void added(cid); }} />}
      {!isMember && critOpen && <CriteriaDialog mandateId={m.id} current={criteria.data ?? []} hasCandidates={cands.length > 0} onClose={() => setCritOpen(false)} onSaved={async () => { setCritOpen(false); await Promise.all(refresh.map((k) => qc.invalidateQueries({ queryKey: k }))); const have = await api.cvIds(candIds); const rows = fitRows.filter((r) => have.has(r.c.candidate_id)); if (current && rows.length) await scoreAll(rows); }} />}
      {stageRow && <StageDialog row={stageRow} intent="update" onClose={() => setStageRow(null)} />}
      {intake.input}{intake.dialogs}
      {!isMember && statusDlg && <StatusDialog m={m} onClose={() => setStatusDlg(false)} />}
      {fitOpen && <FitDrawer candidateId={fitOpen.candidateId} mandateId={m.id} who={fitOpen.who} mandate={m.title} stale={fitOpen.stale} onClose={() => setFitOpen(null)} onChanged={() => Promise.all(refresh.map((k) => qc.invalidateQueries({ queryKey: k })))} />}
      {fmtTime('00:00') && null}
      {!isMember && del && <DeleteDialog spec={del} onClose={() => setDel(null)} onDone={() => { setDel(null); nav('/mandates'); }} />}
    </div>
  );
}

function AddConsultant({ mandateId, refresh }: { mandateId: string; refresh: import('@tanstack/react-query').QueryKey[] }) {
  const [open, setOpen] = useState(false); const [name, setName] = useState(''); const { run, busy } = useAction(); const ag = useAgencies();
  if (!open) return <button className="btn sm" onClick={() => setOpen(true)}><Icon n="plus" size={14} /> Add</button>;
  return (
    <Modal title="Assign a consultant / agency" onClose={() => setOpen(false)} footer={<><button className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn primary" disabled={busy || !name.trim()} onClick={async () => { await run(() => api.addMandateAgency(mandateId, name), { success: 'Consultant assigned', invalidate: refresh }); setOpen(false); setName(''); }}>Assign</button></>}>
      <Field label="Name" hint="Choose an existing one or type a new name"><TextInput list="agl" value={name} onChange={(e) => setName(e.target.value)} autoFocus /><datalist id="agl">{(ag.data ?? []).map((a) => <option key={a.id} value={a.name} />)}</datalist></Field>
    </Modal>
  );
}

function StatusDialog({ m, onClose }: { m: import('../../domain/types').MandateRow; onClose: () => void }) {
  const [status, setStatus] = useState<'active' | 'on_hold' | 'closed' | 'cancelled'>(m.status); const [note, setNote] = useState('');
  const { run, busy } = useAction(); const needsNote = status !== 'active';
  return (
    <Modal title="Change mandate status" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button>
      <button className={`btn ${status === 'cancelled' ? 'danger' : 'primary'}`} disabled={busy || status === m.status || (needsNote && !note.trim())} onClick={async () => { await run(() => api.setMandateStatus(m.id, status, note.trim() || null), { success: 'Status updated', invalidate: [...ALL_RECRUITMENT_KEYS] }); onClose(); }}>Update status</button></>}>
      <div className="stack">
        <Field label="New status"><Select value={status} onChange={(e) => setStatus(e.target.value as never)} options={[{ value: 'active', label: 'Active' }, { value: 'on_hold', label: 'On hold' }, { value: 'closed', label: 'Closed — position(s) filled' }, { value: 'cancelled', label: 'Closed — cancelled' }]} /></Field>
        {needsNote && <Field label={status === 'on_hold' ? 'Why is it on hold?' : 'Closing note'} required><TextArea rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>}
        {status === 'closed' && m.joined_count < m.positions && <div className="banner warn small">Only {m.joined_count} of {m.positions} position(s) show as joined.</div>}
      </div>
    </Modal>
  );
}

function Workflow({ steps, loading, error, onChange, readOnly }: { steps?: Step[]; loading: boolean; error: unknown; onChange: () => void; readOnly?: boolean }) {
  const { run } = useAction();
  const groups = useMemo(() => { const g = new Map<string, Step[]>(); for (const s of steps ?? []) g.set(s.phase ?? 'Other', [...(g.get(s.phase ?? 'Other') ?? []), s]); return [...g.entries()]; }, [steps]);
  if (loading) return <Loading />; if (error) return <ErrorBox error={error} />;
  if (!steps?.length) return <Empty title="No workflow steps for this mandate" />;
  const set = (s: Step, status: Step['status']) => run(async () => { await api.setStep(s.id, { status }); onChange(); });
  return (
    <div className="stack">{groups.map(([phase, list]) => { const d = list.filter((s) => s.status === 'done').length; return (
      <details key={phase} open={d < list.length}><summary className="row" style={{ cursor: 'pointer', padding: '6px 0' }}><b>{phase}</b><span className="muted small">{d}/{list.length}</span><div className="grow" style={{ maxWidth: 160 }}><Progress pct={(d / list.length) * 100} /></div></summary>
        <div className="stack-s" style={{ paddingLeft: 6 }}>{list.map((s) => (
          <div key={s.id} className="row" style={{ alignItems: 'flex-start' }}>
            <input type="checkbox" className="cb" disabled={readOnly} checked={s.status === 'done'} onChange={(e) => set(s, e.target.checked ? 'done' : 'todo')} aria-label={`Mark “${s.title}” done`} />
            <div className="grow"><div style={{ textDecoration: s.status === 'done' ? 'line-through' : 'none', opacity: s.status === 'done' ? .6 : 1 }}>{s.title}</div>{s.hint && <div className="tiny muted">{s.hint}</div>}
              {s.due_date && s.status !== 'done' && <span className="tiny muted">due {fmtDateShort(s.due_date)}</span>}</div>
            {!readOnly && s.status !== 'done' && <button className={`btn xs ${s.status === 'waiting' ? 'primary' : ''}`} onClick={() => set(s, s.status === 'waiting' ? 'todo' : 'waiting')}>{s.status === 'waiting' ? 'Waiting ✓' : 'Waiting?'}</button>}
          </div>))}</div></details>); })}</div>
  );
}
