import { useQuery } from '@tanstack/react-query';
import { api } from '../../data/api';
import { useAction, useSettings } from '../../data/hooks';
import { screeningSheet } from '../../domain/scoring';
import type { FitScoreFull } from '../../domain/types';
import { downloadText } from '../../lib/download';
import { fmtDateTime } from '../../lib/time';
import { Empty, ErrorBox, Icon, Loading } from '../../ui/kit';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';
import { scoreCandidate, type FitState } from './scoring';

/** The percentage as a small coloured pill: green strong, gold good, amber possible, red weak. */
export function FitBadge({ score, band, state, onClick, label }: { score?: number; band?: string; state?: FitState; onClick?: () => void; label?: string }) {
  if (state === 'no_cv') return <span className="fit none" title="No CV on file, so there is nothing to score">No CV</span>;
  if (score === undefined || !band) return <span className="fit none" title="Not scored yet">—</span>;
  const inner = <>{score}%{state === 'stale' && <span title="Out of date — the CV, the JD or the candidate's details changed" aria-hidden="true">*</span>}</>;
  const title = `${label ?? 'Fit'}: ${score}% — ${({ strong: 'strong fit', good: 'good fit', possible: 'possible fit', weak: 'weak fit' } as Record<string, string>)[band]}${state === 'stale' ? ' (out of date)' : ''}. Click for the reasons.`;
  return onClick
    ? <button type="button" className={`fit ${band}`} onClick={(e) => { e.stopPropagation(); onClick(); }} title={title} aria-label={title}>{inner}</button>
    : <span className={`fit ${band}`} title={title}>{inner}</span>;
}

const TONE_ICON = { plus: '＋', minus: '−', note: '•' } as const;

/** The whole explanation of one score: why, the breakdown, the approach, the questions, and what to probe. */
export function FitReport({ fit, who, mandate, stale, onRescore, busy }: { fit: FitScoreFull; who: string; mandate: string; stale?: boolean; onRescore?: () => void; busy?: boolean }) {
  const { settings } = useSettings(); const toast = useToast(); const r = fit.result;
  async function copy(text: string, what: string) {
    try { await navigator.clipboard.writeText(text); toast.ok(`${what} copied`); } catch { downloadText(`${who.replace(/\s+/g, '-').toLowerCase()}-screening.txt`, text); toast.ok('Saved as a text file'); }
  }
  const sheet = () => screeningSheet(r, { name: who, mandate });
  return (
    <div className="stack fit-report">
      <div className="fit-hero">
        <div className={`fit-num ${r.band}`} aria-label={`Fit ${r.score} percent`}>{r.score}<span>%</span></div>
        <div className="grow"><b className="fit-label">{r.label}</b> <span className="muted small">for {mandate}</span>
          <div className="fit-track" role="img" aria-label={`${r.score} out of 100`}><i className={r.band} style={{ width: `${r.score}%` }} /></div>
          <div className="tiny muted">Calculated {fmtDateTime(fit.computed_at, settings.timezone)} on this device from the CV and the job description</div></div>
      </div>
      {stale && <div className="banner warn" role="status"><div><b>Out of date.</b> The CV, the job description or the candidate’s details have changed since this was calculated.</div>{onRescore && <button className="btn sm" onClick={onRescore} disabled={busy}>{busy ? <span className="spinner" /> : 'Re-score now'}</button>}</div>}
      {r.confidence.level !== 'high' && <div className="banner warn" role="status"><div><b>{r.confidence.level === 'low' ? 'Low confidence.' : 'Treat with some care.'}</b> {r.confidence.notes.join(' ')}</div></div>}

      <section className="fit-sec" aria-label="Top reasons"><h3>Why this score — the top {r.reasons.length} reasons</h3>
        <ol className="fit-reasons">{r.reasons.map((x, i) => <li key={i} className={x.tone}><span className="fit-ic" aria-hidden="true">{TONE_ICON[x.tone]}</span><div><b>{x.title}</b><div className="small dim">{x.detail}</div></div><span className="fit-imp tiny" title="Points of the 100 this accounts for">{x.tone === 'minus' ? '−' : x.tone === 'plus' ? '+' : ''}{x.impact}</span></li>)}</ol></section>

      <section className="fit-sec" aria-label="Score breakdown"><h3>How the {r.score} was made up</h3>
        <div className="fit-bars">{r.components.map((c) => (
          <div key={c.key} className={`fit-bar ${c.ratio === null ? 'na' : ''}`}><div className="row"><span className="grow small">{c.label}</span><span className="small tabular">{c.ratio === null ? 'not assessed' : `${c.points} / ${c.weight}`}</span></div>
            <div className="fit-track thin"><i style={{ width: `${c.ratio === null ? 0 : Math.round(c.ratio * 100)}%` }} /></div><div className="tiny muted">{c.detail}</div></div>))}</div></section>

      <section className="fit-sec" aria-label="Suggested approach"><h3>Suggested approach</h3><ul className="fit-list">{r.approach.map((a, i) => <li key={i}>{a}</li>)}</ul></section>

      <section className="fit-sec" aria-label="Screening questions"><div className="row"><h3 className="grow">Questions to ask when you speak to {who.split(' ')[0] || 'them'}</h3>
        <button className="btn xs" onClick={() => copy(r.questions.map((q, i) => `${i + 1}. ${q.q}`).join('\n'), 'Questions')}><Icon n="copy" size={12} /> Copy</button></div>
        <ol className="fit-q">{r.questions.map((q, i) => <li key={i}><div>{q.q}</div><div className="tiny muted">Why: {q.why}</div></li>)}</ol></section>

      <section className="fit-sec" aria-label="Things to probe"><h3>Probe — missing or unclear in the CV</h3>
        {r.probes.length === 0 ? <div className="small muted">Nothing stands out as missing.</div> : <ul className="fit-list">{r.probes.map((p, i) => <li key={i}><b>{p.topic}.</b> {p.detail}</li>)}</ul>}</section>

      <div className="row wrap"><button className="btn" onClick={() => copy(sheet(), 'Screening sheet')}><Icon n="copy" size={14} /> Copy the whole screening sheet</button>
        {onRescore && !stale && <button className="btn" onClick={onRescore} disabled={busy}>{busy ? <span className="spinner" /> : <><Icon n="refresh" size={14} /> Re-score</>}</button>}</div>
      <p className="tiny muted fit-note">How this works: fixed, readable rules compare the words in the CV with the words in the job description (skills, years, title and level, industry, qualifications, location). It runs on your device — the CV and the JD are not sent to any AI service. It can only see what the CV says, so a missing skill may simply be unwritten: use it to rank and to prepare the call, not to decide.</p>
    </div>
  );
}

/** One candidate's score for one mandate, fetched on open — as a side panel. Can re-score. */
export function FitDrawer({ candidateId, mandateId, who, mandate, onClose, stale, onChanged }: { candidateId: string; mandateId: string; who: string; mandate: string; onClose: () => void; stale?: boolean; onChanged?: () => void }) {
  const q = useQuery({ queryKey: ['fit', candidateId, mandateId], queryFn: () => api.fit(candidateId, mandateId) });
  const { run, busy } = useAction();
  async function rescore() {
    const r = await run(async () => { const o = await scoreCandidate(candidateId, mandateId); if (!o.ok) throw new Error(o.message); return o; }, { success: 'Score updated' });
    if (r) { await q.refetch(); onChanged?.(); }
  }
  return (
    <Modal drawer wide onClose={onClose} title={`Fit — ${who}`}>
      {q.isLoading ? <Loading /> : q.error ? <ErrorBox error={q.error} retry={() => q.refetch()} /> : !q.data ? <Empty title="Not scored yet"><button className="btn primary" onClick={rescore} disabled={busy}>{busy ? <span className="spinner" /> : 'Score now'}</button></Empty>
        : <FitReport fit={q.data} who={who} mandate={mandate} stale={stale} onRescore={rescore} busy={busy} />}
    </Modal>
  );
}
