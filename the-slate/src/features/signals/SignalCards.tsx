import { useState } from 'react';
import { Link } from 'react-router-dom';
import { dayLoad, type JoiningSignal, type Level, type MandateSignal, type Reason } from '../../domain/signals';
import { fmtDateShort } from '../../lib/time';
import { Chip, Icon } from '../../ui/kit';
import { askAssistant } from '../chat/bus';
import { useSignals } from './useSignals';

/**
 * SIGNALS ON SCREEN. What the app has worked out, by arithmetic on your own records, about the search or the person in front of you — with the reasons in plain words and one suggested move.
 * The "Ask AI" button hands the same signals to the assistant, which explains, advises and counsels from them; it is not allowed to invent a probability of its own.
 */
const tone = (l: Level) => (l === 'high' ? 'red' : l === 'medium' ? 'amber' : 'green') as 'red' | 'amber' | 'green';
const word = (l: Level) => (l === 'high' ? 'High risk' : l === 'medium' ? 'Some risk' : 'Low risk');
const dot = (t: Reason['tone']) => (t === 'bad' ? 'sig-bad' : t === 'warn' ? 'sig-warn' : 'sig-good');
const PACE: Record<MandateSignal['pace'], string> = { done: 'Finished', ahead: 'Ahead of target', on_track: 'On track', behind: 'Behind target', unknown: 'Cannot forecast yet' };

function Reasons({ reasons }: { reasons: Reason[] }) {
  return reasons.length ? <ul className="sig-reasons">{reasons.map((r, i) => <li key={i} className={dot(r.tone)}>{r.text}</li>)}</ul> : null;
}

export function MandateSignalCard({ id }: { id: string }) {
  const { radar: r } = useSignals(); const s = r?.mandates.find((x) => x.id === id); if (!s || s.pace === 'done') return null;
  return (
    <section className="sig-card" aria-label="Forecast for this search">
      <div className="sig-head"><span className="sig-title"><Icon n="spark" size={14} /> Forecast</span><Chip tone={tone(s.risk)}>{word(s.risk)}</Chip><Chip tone={s.pace === 'behind' ? 'red' : s.pace === 'unknown' ? 'grey' : 'green'}>{PACE[s.pace]}</Chip>
        {s.expectedBy && <span className="small">Likely to fill around <b>{fmtDateShort(s.expectedBy)}</b></span>}
        <button type="button" className="ai-chip right" onClick={() => askAssistant('Predict this search: will it close on time, what is the risk, and what should I do first?')}><Icon n="spark" size={13} /> Ask AI to advise</button></div>
      <Reasons reasons={s.reasons} />
      <div className="small"><b>Next:</b> {s.next}</div>
      <div className="tiny muted">{s.basis}</div>
    </section>
  );
}

export function JoiningOutlook({ candidateId }: { candidateId: string }) {
  const { radar: r } = useSignals(); const js = r?.joiners.filter((x) => x.candidateId === candidateId) ?? []; if (!js.length) return null;
  return (
    <section className="sig-card" aria-label="Joining outlook">
      {js.map((j) => <div key={j.associationId} className="stack-s">
        <div className="sig-head"><span className="sig-title"><Icon n="spark" size={14} /> Joining outlook</span><Chip tone={tone(j.risk)}>{j.risk === 'high' ? 'Likely to slip' : j.risk === 'medium' ? 'Watch closely' : 'Looks safe'}</Chip><span className="small muted">{j.mandate}</span>
          <button type="button" className="ai-chip right" onClick={() => askAssistant('Counsel me: will this person actually join, and how do I hold the offer?')}><Icon n="spark" size={13} /> Ask AI to counsel</button></div>
        <Reasons reasons={j.reasons} /><div className="small"><b>Next:</b> {j.next}</div></div>)}
      <div className="tiny muted">Rules of thumb on what is recorded (notice period, offer age, joining date, pay against expectation). No figure leaves your device.</div>
    </section>
  );
}

function Row({ to, title, sub, level, why }: { to: string; title: string; sub?: string | null; level: Level; why: string }) {
  return <li><Link to={to} className="sig-row"><Chip tone={tone(level)}>{level === 'high' ? 'High' : 'Some'}</Chip><span className="sig-row-t"><b>{title}</b>{sub ? <span className="muted"> · {sub}</span> : null}</span><span className="small muted sig-row-w">{why}</span></Link></li>;
}

/** The dashboard's radar: the few searches and people that most need you today. One line until you open it, so the dashboard keeps its layout. */
export function DeskRadar() {
  const { radar: r } = useSignals(); const [open, setOpen] = useState(false); if (!r) return null;
  const ms = r.mandates.filter((x) => x.risk !== 'low').slice(0, 3); const js = r.joiners.filter((x: JoiningSignal) => x.risk !== 'low').slice(0, 3);
  if (!ms.length && !js.length) return <section className="sig-card sig-slim" aria-label="Radar"><div className="sig-head"><span className="sig-title"><Icon n="spark" size={14} /> Radar</span><Chip tone="green">Nothing at risk</Chip><span className="small muted">No open search or pending joiner shows a warning sign.</span></div></section>;
  const first = (xs: Reason[]) => xs.find((q) => q.tone === 'bad')?.text ?? xs.find((q) => q.tone === 'warn')?.text ?? '';
  const nM = r.mandates.filter((x) => x.risk !== 'low').length; const nJ = r.joiners.filter((x) => x.risk !== 'low').length;
  return (
    <section className="sig-card sig-slim" aria-label="Radar">
      <div className="sig-head"><span className="sig-title"><Icon n="spark" size={14} /> Radar</span>
        {nM > 0 && <Chip tone={ms.some((x) => x.risk === 'high') ? 'red' : 'amber'}>{nM} search{nM === 1 ? '' : 'es'} at risk</Chip>}{nJ > 0 && <Chip tone={js.some((x) => x.risk === 'high') ? 'red' : 'amber'}>{nJ} may not join</Chip>}
        <button type="button" className="btn xs" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? 'Hide details' : 'Show details'}</button>
        <button type="button" className="ai-chip right" onClick={() => askAssistant('Look at my radar and tell me what to do first today, and why. Be direct.')}><Icon n="spark" size={13} /> Ask AI what to do first</button></div>
      {open && <>
        <div className="sig-cols">
          {ms.length > 0 && <div><div className="tiny sig-h">Searches at risk</div><ul className="sig-list">{ms.map((x) => <Row key={x.id} to={`/mandates/${x.id}`} title={x.title} sub={x.company} level={x.risk} why={first(x.reasons)} />)}</ul></div>}
          {js.length > 0 && <div><div className="tiny sig-h">People who may not join</div><ul className="sig-list">{js.map((x) => <Row key={x.associationId} to={`/talent/${x.candidateId}`} title={x.name} sub={x.mandate} level={x.risk} why={first(x.reasons)} />)}</ul></div>}
        </div>
        <div className="tiny muted">{r.history.n >= 3 ? `Learned from your ${r.history.n} filled searches (median ${r.history.medianDays} days).` : 'Too few filled searches to learn from yet: forecasts use rules of thumb.'}</div></>}
    </section>
  );
}

/** The Slate's day-load line. */
export function DayLoadNote({ plannedMin, overdue }: { plannedMin: number; overdue: number }) {
  if (plannedMin <= 0 && overdue === 0) return null; const d = dayLoad(plannedMin, overdue);
  return (
    <section className="sig-card" aria-label="Load of today">
      <div className="sig-head"><span className="sig-title"><Icon n="spark" size={14} /> Today's load</span><Chip tone={d.level === 'overloaded' ? 'red' : d.level === 'heavy' ? 'amber' : 'green'}>{d.level === 'overloaded' ? 'Overloaded' : d.level === 'heavy' ? 'Full' : d.level === 'light' ? 'Light' : 'Balanced'}</Chip><span className="small">{d.text}</span>
        <button type="button" className="ai-chip right" onClick={() => askAssistant(d.level === 'overloaded' || d.level === 'heavy' ? 'My day is too full. What should I move or drop, and what must stay?' : 'Plan my day: put my tasks for today in a sensible order with times.')}><Icon n="spark" size={13} /> {d.level === 'overloaded' || d.level === 'heavy' ? 'Ask AI to rebalance' : 'Ask AI to plan it'}</button></div>
    </section>
  );
}
