import { STANCE } from './gut';
import { useMemo, useState, type ReactNode } from 'react';
import type { CallGuide, FitReading } from '../../../supabase/functions/slate-ai/logic';
import { Chip, Icon } from '../../ui/kit';

/**
 * THE AI READ, AS A PICTURE FIRST. A score ring, the mix of verdicts, a bar for every criterion, what stands out for and against the person and what to settle on the call — then the text for whoever
 * wants to read it (opened on demand). Everything drawn here comes from the checked read: nothing is estimated on this screen.
 */
export type Verdict = FitReading['criteria'][number]['verdict'];
export const VERDICT_META: Record<Verdict, { label: string; color: string; weight: number }> = {
  meets: { label: 'Meets', color: 'var(--viz-3, #1FA463)', weight: 1 }, partly: { label: 'Partly', color: 'var(--amber, #E8A93A)', weight: 0.5 },
  unclear: { label: 'Unclear', color: 'var(--text-3, #8FB39B)', weight: 0.25 }, missing: { label: 'Missing', color: 'var(--red, #E5604F)', weight: 0 },
};
const BAND_COLOR: Record<string, string> = { strong: 'var(--viz-3, #1FA463)', good: 'var(--info, #6FA8FF)', partial: 'var(--amber, #E8A93A)', weak: 'var(--red, #E5604F)' };
const BAND_WORD: Record<string, string> = { strong: 'Strong fit', good: 'Good fit', partial: 'Partial fit', weak: 'Weak fit' };
const IMP_WORD = { must: 'Must-have', important: 'Important', nice: 'Nice to have' } as const;
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';

/** The person, as a round monogram: the only "photo" a record has. */
export const Avatar = ({ name, size = 44 }: { name: string; size?: number }) => <span className="ai-avatar" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden="true">{initials(name)}</span>;

/** A ring gauge, 0–100, with the number in the middle. */
export function ScoreRing({ score, band, size = 132 }: { score: number | null; band: string | null; size?: number }) {
  const R = size / 2 - 9; const C = 2 * Math.PI * R; const pct = Math.max(0, Math.min(100, score ?? 0)); const color = BAND_COLOR[band ?? ''] ?? 'var(--gold)';
  return (
    <div className="ai-ring" style={{ width: size, height: size }} role="img" aria-label={score == null ? 'No score' : `AI score ${score} out of 100${band ? `, ${BAND_WORD[band] ?? band}` : ''}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}><circle cx={size / 2} cy={size / 2} r={R} fill="none" stroke="var(--line)" strokeWidth="10" /><circle cx={size / 2} cy={size / 2} r={R} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(C * pct) / 100} ${C}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} /></svg>
      <div className="ai-ring-n"><b>{score ?? '—'}</b><span>{band ? BAND_WORD[band] ?? band : 'AI score'}</span></div>
    </div>
  );
}

/** How many criteria are met, partly met, unclear or missing: a donut with its legend. */
export function VerdictMix({ criteria }: { criteria: FitReading['criteria'] }) {
  const counts = (Object.keys(VERDICT_META) as Verdict[]).map((v) => ({ v, n: criteria.filter((c) => c.verdict === v).length })); const total = criteria.length || 1; const size = 104; const R = 38; const C = 2 * Math.PI * R; let off = 0;
  return (
    <div className="ai-mix" role="img" aria-label={`Criteria: ${counts.map((c) => `${c.n} ${VERDICT_META[c.v].label.toLowerCase()}`).join(', ')}`}>
      <svg width={size} height={size} viewBox="0 0 104 104"><circle cx="52" cy="52" r={R} fill="none" stroke="var(--line)" strokeWidth="14" />
        {counts.filter((c) => c.n > 0).map((c) => { const len = (C * c.n) / total; const el = <circle key={c.v} cx="52" cy="52" r={R} fill="none" stroke={VERDICT_META[c.v].color} strokeWidth="14" strokeDasharray={`${Math.max(0, len - 1.5)} ${C}`} strokeDashoffset={-off} transform="rotate(-90 52 52)" />; off += len; return el; })}
        <text x="52" y="50" textAnchor="middle" className="ai-mix-n">{criteria.length}</text><text x="52" y="65" textAnchor="middle" className="ai-mix-l">criteria</text></svg>
      <ul className="ai-legend">{counts.map((c) => <li key={c.v}><i style={{ background: VERDICT_META[c.v].color }} />{VERDICT_META[c.v].label} <b>{c.n}</b></li>)}</ul>
    </div>
  );
}

/** One bar per criterion, longest for "meets"; click a bar to see the reason and the quote that settled it. */
export function CriteriaBars({ criteria, quote }: { criteria: FitReading['criteria']; quote: (c: FitReading['criteria'][number]) => ReactNode }) {
  const [open, setOpen] = useState<number | null>(null);
  const order = useMemo(() => criteria.map((c, i) => ({ c, i })).sort((a, b) => ({ must: 0, important: 1, nice: 2 }[a.c.importance] - { must: 0, important: 1, nice: 2 }[b.c.importance]) || VERDICT_META[b.c.verdict].weight - VERDICT_META[a.c.verdict].weight), [criteria]);
  return (
    <div className="ai-bars" role="list" aria-label="Every criterion, with how well the CV meets it">
      {order.map(({ c, i }) => { const m = VERDICT_META[c.verdict]; const on = open === i;
        return (
          <div key={i} role="listitem" className={`ai-bar-row ${on ? 'on' : ''}`}>
            <button type="button" className="ai-bar-btn" aria-expanded={on} onClick={() => setOpen(on ? null : i)}>
              <span className="ai-bar-name"><span className={`ai-imp ${c.importance}`} title={IMP_WORD[c.importance]} />{c.criterion}</span>
              <span className="ai-bar-track" aria-hidden="true"><i style={{ width: `${Math.max(4, m.weight * 100)}%`, background: m.color }} /></span>
              <span className="ai-bar-v" style={{ color: m.color }}>{m.label}</span>
            </button>
            {on && <div className="ai-bar-more small">{c.note && <div>{c.note}</div>}{c.claimed_verdict !== c.verdict && <div className="tiny muted">The AI said “{c.claimed_verdict}” but gave no quote that is in the CV or your call notes.</div>}{quote(c)}</div>}
          </div>); })}
      <div className="ai-bar-key tiny muted"><span><i className="ai-imp must" /> must-have</span><span><i className="ai-imp important" /> important</span><span><i className="ai-imp nice" /> nice to have</span></div>
    </div>
  );
}

const SEV_ORDER = { high: 0, medium: 1, low: 2 } as const; const SEV_COLOR = { high: 'var(--red, #E5604F)', medium: 'var(--amber, #E8A93A)', low: 'var(--text-3, #8FB39B)' } as const;
/** What stands out, in three columns with an icon each: for the person, against, and still to be settled. */
export function Standouts({ r, quote }: { r: FitReading; quote: (q: { evidence: string; found: boolean; source?: 'cv' | 'call' | null }) => ReactNode }) {
  const proven = r.criteria.filter((c) => c.importance === 'must' && c.verdict === 'meets').slice(0, 3).map((c) => ({ text: c.criterion, sub: c.evidence ? quote({ evidence: c.evidence, found: c.found, source: c.source }) : null }));
  const hidden = r.hidden_strengths.slice(0, 3).map((h) => ({ text: h.point, sub: h.evidence ? quote({ evidence: h.evidence, found: h.found, source: h.source }) : null }));
  const risks = [...r.risks].sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity]).slice(0, 4);
  const Col = ({ icon, title, tone, children, empty }: { icon: string; title: string; tone: string; children: ReactNode; empty?: string }) => <div className={`ai-stand ${tone}`}><div className="ai-stand-h"><Icon n={icon} size={16} /> <b>{title}</b></div>{children ?? <div className="small muted">{empty}</div>}</div>;
  return (
    <div className="ai-stands">
      <Col icon="star" title="In their favour" tone="good" empty="Nothing proven beyond doubt yet.">{proven.length + hidden.length ? <ul className="ai-stand-l">{[...proven.map((p) => ({ ...p, tag: 'Proven' })), ...hidden.map((p) => ({ ...p, tag: 'Hidden' }))].slice(0, 5).map((p, i) => <li key={i}><Chip tone={p.tag === 'Proven' ? 'green' : 'gold'}>{p.tag}</Chip> {p.text}{p.sub}</li>)}</ul> : null}</Col>
      <Col icon="flag" title="Against" tone="bad" empty="No risk stands out.">{risks.length ? <ul className="ai-stand-l">{risks.map((k, i) => <li key={i}><span className="ai-sev" style={{ background: SEV_COLOR[k.severity] }} title={`${k.severity} risk`} /> <b>{k.risk}</b>{k.how_to_test ? <div className="tiny muted">Test: {k.how_to_test}</div> : null}</li>)}</ul> : null}</Col>
      <Col icon="help" title="Settle on the call" tone="ask" empty="The CV answers everything that matters.">{r.gaps_not_in_cv.length ? <ul className="ai-stand-l">{r.gaps_not_in_cv.slice(0, 5).map((g, i) => <li key={i}>{g}</li>)}</ul> : null}</Col>
    </div>
  );
}

/** Small numbers that matter, each with a picture. */
function Fact({ icon, value, label, tone }: { icon: string; value: ReactNode; label: string; tone?: 'good' | 'warn' | 'bad' }) {
  return <div className={`ai-fact ${tone ?? ''}`}><span className="ai-fact-i"><Icon n={icon} size={18} /></span><span><b>{value}</b><em>{label}</em></span></div>;
}

export function FitReadingView({ r, who, quote }: { r: FitReading; who: string; quote: (q: { evidence: string; found: boolean; source?: 'cv' | 'call' | null }) => ReactNode }) {
  const musts = r.criteria.filter((c) => c.importance === 'must'); const mustMet = musts.filter((c) => c.verdict === 'meets').length; const mustMissing = musts.filter((c) => c.verdict === 'missing').length;
  const met = r.criteria.filter((c) => c.verdict === 'meets').length; const highRisks = r.risks.filter((k) => k.severity === 'high').length; const [more, setMore] = useState(false);
  return (
    <div className="stack-s ai-read" data-testid="ai-read">
      <div className="ai-hero">
        <Avatar name={who} /><ScoreRing score={r.rubric_score} band={r.band} />
        <div className="ai-hero-facts">
          <Fact icon="target" value={musts.length ? `${mustMet} of ${musts.length}` : '—'} label="must-haves met" tone={mustMissing ? 'bad' : musts.length && mustMet === musts.length ? 'good' : 'warn'} />
          <Fact icon="check" value={`${met} of ${r.criteria.length}`} label="criteria met" />
          <Fact icon="shield" value={<span data-testid="ai-confidence">{r.confidence}</span>} label="confidence in this read" tone={r.confidence === 'high' ? 'good' : r.confidence === 'low' ? 'warn' : undefined} />
          <Fact icon="alert" value={r.risks.length} label={highRisks ? `risks · ${highRisks} high` : 'risks'} tone={highRisks ? 'bad' : undefined} />
          {(r.from_call ?? 0) > 0 && <Fact icon="phone" value={r.from_call} label={`settled by your call${r.from_call === 1 ? '' : 's'}`} tone="good" />}
        </div>
      </div>
      {r.capped && <div className="banner warn small">Held down: {r.capped}.</div>}
      {r.disagreement && <div className="banner warn small">The AI’s overall impression ({r.holistic_score}) and its checked rubric ({r.rubric_score}) are far apart — read the criteria before relying on either.</div>}
      <p className="ai-summary">{r.summary}</p>
      {r.gut && <div className={`ai-gut ${STANCE[r.gut.stance].tone}`} data-testid="ai-gut" role="group" aria-label="The partner's read">
        <div className="ai-gut-h"><span className="ai-gut-i"><Icon n={STANCE[r.gut.stance].icon} size={18} /></span><span><b data-testid="ai-gut-stance">{STANCE[r.gut.stance].word}</b><em>{STANCE[r.gut.stance].means}</em></span><span className="tiny muted ai-gut-note">the partner's read — a judgement, not part of the score</span></div>
        <div className="ai-gut-line">{r.gut.line}</div>
        {(r.gut.client_view || r.gut.change_my_mind) && <div className="ai-gut-two">{r.gut.client_view && <div><span className="tiny muted"><Icon n="eye" size={12} /> How the client will see them</span><div className="small">{r.gut.client_view}</div></div>}{r.gut.change_my_mind && <div><span className="tiny muted"><Icon n="bulb" size={12} /> What would change my mind</span><div className="small">{r.gut.change_my_mind}</div></div>}</div>}
      </div>}
      <div className="ai-grid2">
        <section className="ai-panel"><div className="ai-panel-h"><Icon n="list" size={15} /> <b>Verdicts</b></div><VerdictMix criteria={r.criteria} />
          <div className="tiny muted ai-conf" data-testid="ai-confidence-note">{r.confidence_note ?? 'Confidence is how well the evidence supports this read — not how good the candidate is.'}</div></section>
        <section className="ai-panel"><div className="ai-panel-h"><Icon n="trend" size={15} /> <b>Criterion by criterion</b><span className="tiny muted"> · tap a bar</span></div><CriteriaBars criteria={r.criteria} quote={(c) => quote({ evidence: c.evidence, found: c.found, source: c.source })} /></section>
      </div>
      <Standouts r={r} quote={quote} />
      <button type="button" className="btn sm" aria-expanded={more} onClick={() => setMore((x) => !x)}>{more ? 'Hide the career pattern' : 'Career pattern and why they might move'}</button>
      {more && <div className="ai-grid2">
        <section className="ai-panel"><div className="ai-panel-h"><Icon n="steps" size={15} /> <b>Career pattern</b></div><ul className="ai-list small">{[r.career_pattern.tenure && `Tenure: ${r.career_pattern.tenure}`, r.career_pattern.progression && `Progression: ${r.career_pattern.progression}`, r.career_pattern.scope && `Scope: ${r.career_pattern.scope}`].filter(Boolean).map((t, i) => <li key={i}>{t}</li>)}</ul></section>
        <section className="ai-panel"><div className="ai-panel-h"><Icon n="bulb" size={15} /> <b>Why they might move</b></div>{r.motivation_hypotheses.length ? <ul className="ai-list small">{r.motivation_hypotheses.map((t, i) => <li key={i}>{t}</li>)}</ul> : <div className="small muted">Nothing suggested.</div>}</section>
      </div>}
    </div>
  );
}

// ---------------------------------------------------------------- the call plan: short, in order, with things to do
export function callActions(g: CallGuide): string[] {
  if (g.actions?.length) return g.actions.slice(0, 5);
  return [...g.verify_facts.slice(0, 2).map((v) => `Confirm: ${v}`), ...g.commercials.ask_about.slice(0, 2).map((v) => `Ask: ${v}`)].slice(0, 5); // older saved plans have no action list: the first facts to confirm and the pay questions stand in
}
export function CallPlanView({ g, copy }: { g: CallGuide; copy: ReactNode }) {
  const [all, setAll] = useState(false); const [open, setOpen] = useState<number | null>(null); const acts = callActions(g); const qs = all ? g.questions : g.questions.slice(0, 5); const [done, setDone] = useState<Set<number>>(new Set());
  return (
    <div className="stack-s ai-plan" data-testid="call-plan">
      {g.opening && <div className="ai-plan-open"><Icon n="phone" size={16} /><span className="small">{g.opening.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ')}</span><span className="right">{copy}</span></div>}
      {acts.length > 0 && <section className="ai-panel"><div className="ai-panel-h"><Icon n="bolt" size={15} /> <b>Do these</b></div>
        <ul className="ai-todo">{acts.map((a, i) => <li key={i}><label className={done.has(i) ? 'done' : ''}><input type="checkbox" checked={done.has(i)} onChange={() => setDone((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; })} /> <span>{a}</span></label></li>)}</ul></section>}
      <section className="ai-panel"><div className="ai-panel-h"><Icon n="help" size={15} /> <b>Ask, in this order</b></div>
        <ol className="ai-qs">{qs.map((q, i) => <li key={i}><button type="button" className="ai-q-btn" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}><span className="ai-q-n">{i + 1}</span><span className="ai-q-t">{q.question}</span><Icon n="down" size={14} /></button>
          {open === i && <div className="ai-q-more small"><div><Chip tone="green">good</Chip> {q.listen_for}</div><div><Chip tone="red">worrying</Chip> {q.red_flag_answer}</div><div className="tiny muted">Tests: {q.why_ask}</div></div>}</li>)}</ol>
        {g.questions.length > 5 && <button type="button" className="btn xs" onClick={() => setAll((x) => !x)}>{all ? 'Show fewer' : `Show the other ${g.questions.length - 5}`}</button>}</section>
      {(g.commercials.ask_about.length > 0 || g.commercials.watch_outs.length > 0) && <section className="ai-panel"><div className="ai-panel-h"><Icon n="brief" size={15} /> <b>Pay, notice, offers</b></div>
        <div className="row wrap" style={{ gap: 6 }}>{g.commercials.ask_about.slice(0, 4).map((x, i) => <Chip key={`a${i}`} tone="info">{x}</Chip>)}{g.commercials.watch_outs.slice(0, 3).map((x, i) => <Chip key={`w${i}`} tone="amber">{x}</Chip>)}</div></section>}
      {g.likely_objections.length > 0 && <details className="ai-panel"><summary className="ai-panel-h"><Icon n="chat" size={15} /> <b>If they push back</b><span className="tiny muted"> · {g.likely_objections.length}</span></summary>
        <ul className="ai-list small">{g.likely_objections.slice(0, 4).map((o, i) => <li key={i}><b>{o.objection}</b> — {o.response}</li>)}</ul>{g.close && <div className="small"><b>Close:</b> {g.close}</div>}</details>}
    </div>
  );
}
