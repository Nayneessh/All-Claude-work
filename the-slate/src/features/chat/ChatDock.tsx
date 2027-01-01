import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Icon } from '../../ui/kit';
import { useToast } from '../../ui/Toast';
import type { PendingAction } from '../../domain/chat/exec';
import type { ChatSection, ToolResult } from '../../domain/chat/tools';
import { DIFFICULTIES } from '../../domain/types';
import { dayName, dow, fmtDateShort, fmtTime } from '../../lib/time';
import { aiHealth } from '../ai/aiClient';
import { useAuth } from '../auth/AuthProvider';
import { readAiChoice, saveAiChoice } from '../ai/consent';
import { ASK_EVENT } from './bus';
import { MAX_INPUT, useChat, type ChatAction, type ChatItem } from './useChat';

const readChoice = readAiChoice; const saveChoice = saveAiChoice;
const STARTERS = ['Show the dashboard', 'My tasks today', 'Critical mandates', 'Who is joining soon?'];
const MORE = ['“keywords for <mandate>”', '“prep me for my call with <candidate>”', '“add a note on <candidate>: …”', '“move <candidate> to Round 1”'];

/** A floating assistant, bottom right, on every page. Plain requests are answered from your live data at once; the AI (when switched on) takes the rest. Every change is shown first and saved only when you confirm. */
export function ChatDock() {
  const { isMember } = useAuth(); const [open, setOpen] = useState(false); const [aiUp, setAiUp] = useState<boolean | null>(null); const [choice, setChoice] = useState<'on' | 'off' | null>(readChoice); const [allow, setAllow] = useState<{ used: number; limit: number } | null>(null); const [queued, setQueued] = useState<string | null>(null);
  const loc = useLocation(); const focus = useMemo(() => ({ candidateId: loc.pathname.match(/^\/talent\/([^/]+)/)?.[1], mandateId: loc.pathname.match(/^\/mandates\/([^/]+)/)?.[1] }), [loc.pathname]);
  const ai = aiUp === true && choice === 'on'; const chat = useChat({ ai, focus });
  const [text, setText] = useState(''); const input = useRef<HTMLTextAreaElement>(null); const log = useRef<HTMLDivElement>(null); const btn = useRef<HTMLButtonElement>(null);

  useEffect(() => { if (open && aiUp === null) { let on = true; aiHealth().then((h) => { if (on) { setAiUp(h.ai); setAllow(h.allowance ?? null); } }); return () => { on = false; }; } }, [open, aiUp]);
  // a page shortcut (the AI strip) asks the assistant for the recruiter: open, wait for the one-time choice and the health check, then send it like a typed message
  useEffect(() => { const on = (e: Event) => { const q = (e as CustomEvent<unknown>).detail; if (typeof q === 'string' && q.trim()) { setOpen(true); setQueued(q.trim()); } }; window.addEventListener(ASK_EVENT, on); return () => window.removeEventListener(ASK_EVENT, on); }, []);
  const needsChoice = aiUp === true && choice === null; const { busy, send } = chat;
  useEffect(() => { if (queued && open && aiUp !== null && !needsChoice && !busy) { const q = queued; setQueued(null); void send(q); } }, [queued, open, aiUp, needsChoice, busy, send]);
  // the day's free requests, counted again after each AI answer
  const lastVia = chat.items[chat.items.length - 1]?.via; useEffect(() => { if (!busy && lastVia === 'ai') { let on = true; aiHealth().then((h) => { if (on) setAllow(h.allowance ?? null); }); return () => { on = false; }; } }, [busy, lastVia, chat.items.length]);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [chat.items, chat.busy, open]);
  const ask = (q: string) => { const v = q.trim(); if (!v || chat.busy) return; setText(''); void chat.send(v); };
  const pick = (v: 'on' | 'off') => { saveChoice(v); setChoice(v); };
  const onPage = focus.candidateId ? 'this candidate' : focus.mandateId ? 'this mandate' : '';

  return (
    <>
      {!open && <button ref={btn} type="button" className="chat-fab" aria-label="Open chat: ask about your work and your data" aria-expanded={false} aria-controls="slate-chat" onClick={() => setOpen(true)}><Icon n="spark" size={22} /><span className="chat-fab-t">Ask AI</span></button>}
      {open && (
        <section id="slate-chat" className="chat-panel" role="dialog" aria-label="Ask THE SLATE" aria-modal="false" onKeyDown={(e) => { if (e.key === 'Escape') { setOpen(false); setTimeout(() => btn.current?.focus(), 0); } }}>
          <header className="chat-head">
            <div className="grow"><b>THE SLATE assistant</b><div className="tiny muted">{ai ? 'AI on · answers, plans, writes and prepares changes for you to confirm' : 'Quick answers · from your live data'}{onPage ? ` · ${onPage} is open` : ''}{ai && allow && !isMember ? ` · AI requests left today: ${Math.max(0, allow.limit - allow.used)} of ${allow.limit}` : ''}</div></div>
            {aiUp && choice !== null && <button type="button" className={`chat-ai ${ai ? 'on' : ''}`} aria-pressed={ai} title={ai ? 'Free-form messages are sent to an external AI service. Click to switch off.' : 'The AI is off. Click to switch on.'} onClick={() => pick(ai ? 'off' : 'on')}><Icon n="spark" size={13} /> AI {ai ? 'on' : 'off'}</button>}
            {chat.items.length > 0 && <button type="button" className="icon-btn chat-x" aria-label="Clear the conversation" title="Clear" onClick={chat.clear}><Icon n="refresh" size={16} /></button>}
            <button type="button" className="icon-btn chat-x" aria-label="Close chat" onClick={() => { setOpen(false); setTimeout(() => btn.current?.focus(), 0); }}><span aria-hidden="true" style={{ fontSize: 20, lineHeight: 1 }}>×</span></button>
          </header>
          <div className="chat-log" ref={log} role="log" aria-live="polite" aria-label="Conversation">
            {needsChoice && (
              <div className="chat-note" role="group" aria-label="Use the AI?">
                <b>Let the AI answer free-form messages?</b>
                <p>Your message, the last few exchanges and a short summary of the page you are on — the names, titles, companies, stages, scores and dates you can see — go to an external AI service so it can answer, write or plan. Never phone numbers, e-mail addresses, CVs or notes. The service may keep what it is sent. Data questions are answered here, on your screen, from your own data; nothing is saved until you confirm it.</p>
                <div className="row gap-s"><button type="button" className="btn sm primary" onClick={() => pick('on')}>Use the AI</button><button type="button" className="btn sm" onClick={() => pick('off')}>Quick answers only</button></div>
              </div>)}
            {aiUp === false && <div className="chat-note small" role="note">Quick answers work now. The AI is not switched on yet — it needs a one-time setup (a key added on the server); after that, free-form questions and recruiting advice work too.</div>}
            {chat.items.length === 0 && (
              <div className="chat-empty"><p>Ask in plain words, or add tasks like <b>Call Rahul - 4pm - easy - Calls</b> (one per line).</p>
                <div className="chat-chips">{STARTERS.map((s) => <button key={s} type="button" className="chip chat-chip" onClick={() => ask(s)} disabled={chat.busy}>{s}</button>)}</div>
                <p className="tiny muted">Also: {MORE.join(', ')}.{ai ? ' Or ask anything about recruiting — search strategy, screening, negotiation.' : ''}</p></div>)}
            {chat.items.map((it) => <Bubble key={it.id} it={it} onGo={() => { if (window.matchMedia('(max-width: 640px)').matches) setOpen(false); }} onConfirm={(i) => void chat.confirm(it.id, i)} onCancel={(i) => chat.cancel(it.id, i)} />)}
            {chat.busy && <div className="chat-msg a"><div className="chat-bub chat-wait" role="status"><span className="spinner" /> {ai ? 'Working on it… (the AI can take up to a minute)' : 'Looking it up…'}</div></div>}
          </div>
          <form className="chat-form" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
            <textarea ref={input} className="chat-input" rows={1} value={text} maxLength={MAX_INPUT} aria-label="Ask a question" placeholder="Ask, or add tasks…" onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(e.currentTarget.value); } }} /> {/* read from the box itself, not from a render that may be a moment old */}
            <button type="submit" className="btn primary chat-send" disabled={chat.busy || !text.trim()} aria-label="Send">Send</button>
          </form>
        </section>)}
    </>
  );
}

function Bubble({ it, onGo, onConfirm, onCancel }: { it: ChatItem; onGo: () => void; onConfirm: (i: number) => void; onCancel: (i: number) => void }) {
  const toast = useToast(); const copyText = async (t: string) => { try { await navigator.clipboard.writeText(t); toast.ok('Copied'); } catch { toast.error('Could not copy — select the text and press Ctrl+C'); } };
  if (it.role === 'user') return <div className="chat-msg u"><div className="chat-bub chat-text">{it.text}</div></div>;
  return (
    <div className="chat-msg a">
      <div className={`chat-bub ${it.failed ? 'bad' : ''}`}>
        {it.note && <div className="tiny muted" style={{ marginBottom: 4 }}>{it.note}</div>}
        <div className="chat-text">{it.text}</div>
        {it.results.map((r, i) => <Result key={i} r={r} onGo={onGo} said={it.text} />)}
        {it.actions?.map((a, i) => <ActionCard key={i} a={a} onConfirm={() => onConfirm(i)} onCancel={() => onCancel(i)} />)}
        {it.via && <div className="tiny muted chat-via">{it.via === 'ai' ? 'AI-planned · figures come from your live data' : it.via === 'calc' ? 'Worked out by the app from the figures you gave — no AI, nothing sent anywhere' : 'Quick answer from your live data'}{it.via === 'ai' && it.text.trim().length > 30 && <button type="button" className="btn sm chat-copy" onClick={() => void copyText(it.text)} title="Copy this reply, ready to paste" aria-label="Copy this reply">Copy</button>}</div>}
      </div>
    </div>
  );
}

const toneOf = (v: string): string => (/^critical$/i.test(v) || /overdue|rejected|dropped/i.test(v) ? 'red' : /^high$/i.test(v) || /idle/i.test(v) ? 'amber' : /^medium$/i.test(v) || /hold/i.test(v) ? 'info' : /on track|offered|selected|joined/i.test(v) ? 'green' : '');

function Result({ r, onGo, said }: { r: ToolResult; onGo: () => void; /** the sentence above this card — a card header that only repeats it is left out */ said: string }) {
  const nav = useNavigate(); const toast = useToast(); const go = (href?: string) => { if (href) { nav(href); onGo(); } };
  const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); toast.ok('Copied'); } catch { toast.error('Could not copy — select the text and press Ctrl+C'); } };
  const t = r.table; const cols = (role: string) => (t?.columns ?? []).filter((c, i) => (c.role ?? (i === 0 ? 'title' : 'meta')) === role);
  return (
    <>
      {r.tiles && <div className="chat-card"><div className="chat-tiles">{r.tiles.map((x) => <div key={x.label} className={`chat-tile ${x.tone ?? ''}`}><b>{x.value}</b><span>{x.label}</span></div>)}</div></div>}
      {r.bars?.filter((b) => b.rows.length).map((b) => { const max = Math.max(1, ...b.rows.map((x) => x.value)); return (
        <div key={b.title} className="chat-card"><div className="chat-card-h">{b.title}</div>
          <ul className="chat-bars" aria-label={b.title}>{b.rows.map((x) => <li key={x.label}><span className="chat-bar-l">{x.label}</span><span className="chat-bar-t"><i style={{ width: `${Math.max(4, (100 * x.value) / max)}%`, background: x.color || 'var(--gold-2)' }} /></span><b>{x.value}</b></li>)}</ul></div>); })}
      {r.facts && <div className="chat-card">{!said.startsWith(r.factsTitle ?? '\u0000') && <div className="chat-card-h">{r.factsTitle}</div>}<dl className="chat-facts">{r.facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl></div>}
      {r.sections?.map((s, i) => <Section key={i} s={s} onGo={go} onCopy={copy} />)}
      {t && (
        <div className="chat-card">
          {!said.startsWith(t.title) && <div className="chat-card-h">{t.title}</div>}
          <ul className="chat-rows" aria-label={t.title}>{t.rows.map((row, i) => {
            const val = (c: { key: string }) => String(row.cells[c.key] ?? ''); const shown = (c: { key: string }) => val(c) !== '' && val(c) !== '—';
            const body = (<>
              <span className="chat-row-t">{cols('title').map(val).join(' ')}</span>
              {cols('sub').some(shown) && <span className="chat-row-s">{cols('sub').filter(shown).map(val).join(' · ')}</span>}
              <span className="chat-row-m">{cols('badge').filter(shown).map((c) => <span key={c.key} className={`chip ${toneOf(val(c))}`}>{val(c)}</span>)}
                {cols('meta').filter(shown).map((c) => <span key={c.key} className="chat-meta">{[c.prefix, val(c), c.suffix].filter(Boolean).join(' ')}</span>)}</span></>);
            return <li key={i}>{row.href ? <button type="button" className="chat-row click" onClick={() => go(row.href)}>{body}</button> : <div className="chat-row">{body}</div>}</li>;
          })}</ul>
          {t.total > t.rows.length && <div className="tiny muted" style={{ marginTop: 6 }}>Showing the first {t.rows.length} of {t.total}. Ask more narrowly to see the rest.</div>}
        </div>)}
      {r.links && r.links.length > 0 && <div className="chat-links">{r.links.map((l) => (l.external ? <a key={l.href + l.label} className="btn sm" href={l.href} target="_blank" rel="noopener noreferrer">{l.label} ↗</a> : <button key={l.href + l.label} type="button" className="btn sm" onClick={() => go(l.href)}>{l.label} →</button>))}</div>}
    </>
  );
}

function Section({ s, onGo, onCopy }: { s: ChatSection; onGo: (h?: string) => void; onCopy: (t: string) => void }) {
  return (
    <div className="chat-card chat-sec">
      <div className="chat-card-h row"><span className="grow">{s.title}</span>{s.copy && <button type="button" className="btn sm" onClick={() => onCopy(s.copy!)} title="Copy the whole answer as text">Copy all</button>}</div>
      {s.hint && <div className="tiny muted" style={{ marginBottom: 4 }}>{s.hint}</div>}
      <ol className="chat-list">{s.items.map((x, i) => <li key={i}>{x.href ? <button type="button" className="chat-link" onClick={() => onGo(x.href)}>{x.text}</button> : <span>{x.text}</span>}{x.sub && <div className="tiny muted">{x.sub}</div>}</li>)}</ol>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ a change waiting for confirmation
const effortLabel = (d: string | null) => DIFFICULTIES.find((x) => x.value === (d ?? 'moderate'))?.label ?? 'Moderate';
function ActionCard({ a, onConfirm, onCancel }: { a: ChatAction; onConfirm: () => void; onCancel: () => void }) {
  const p: PendingAction = a.action; const open = a.state === 'pending' || a.state === 'saving' || a.state === 'failed';
  const title = p.kind === 'add_tasks' ? `Add ${p.tasks.length} task${p.tasks.length === 1 ? '' : 's'} to The Slate` : p.kind === 'add_note' ? `Add a note on ${p.candidateName}` : p.kind === 'move_stage' ? `Move ${p.candidateName} to ${p.toLabel}`
    : p.kind === 'set_priority' ? `Make ${p.mandateTitle} ${p.to} priority` : p.kind === 'assign_mandate' ? (p.memberName ? `Give ${p.mandateTitle} to ${p.memberName}` : `Take ${p.mandateTitle} back to you`) : p.kind === 'update_candidate' ? `Update ${p.candidateName}'s record` : 'Remember this about you';
  return (
    <div className={`chat-card chat-action ${a.state}`} data-testid="chat-action" role="group" aria-label={title}>
      <div className="chat-card-h">{title}</div>
      {p.kind === 'add_tasks' && <>
        <ul className="chat-tasks">{p.tasks.map((t, i) => (
          <li key={i}><span className="chat-row-t">{t.title}</span>
            <span className="chat-row-m"><span className="chip gold">{t.start_date ? `${dayName(dow(t.start_date)).slice(0, 3)} ${fmtDateShort(t.start_date)}` : ''}{t.due_time ? ` · ${fmtTime(t.due_time)}` : ' · any time'}</span>
              <span className="chip">{effortLabel(t.difficulty)}{t.difficulty ? '' : ' (default)'}</span>{t.est_minutes ? <span className="chat-meta">{t.est_minutes} min</span> : null}
              {t.category ? <span className={`chip ${t.newCategory ? 'amber' : 'green'}`} title={t.newCategory ? 'Not one of your categories — it will be saved as typed' : undefined}>{t.category}{t.newCategory ? ' (new)' : ''}</span> : <span className="chat-meta">no category</span>}
              {t.repeat !== 'once' && <span className="chip green">repeats</span>}</span>
            {t.notes && <span className="chat-row-s">Note: {t.notes}</span>}</li>))}</ul>
        {p.notes?.map((n, i) => <div key={i} className="small chat-note-line">{n}</div>)}
        {p.skipped.length > 0 && <div className="tiny muted">Skipped: {p.skipped.slice(0, 3).map((s) => `“${s.line.slice(0, 40)}” (${s.why})`).join(' · ')}</div>}</>}
      {p.kind === 'add_note' && <div className="chat-quote">“{p.text}”<div className="tiny muted">{p.mandateTitle ? `On ${p.mandateTitle}.` : 'On the candidate, for every mandate they are on.'} It counts as a call note for the AI read.</div></div>}
      {p.kind === 'move_stage' && <div className="small">{p.mandateTitle}: <b>{p.fromLabel}</b> → <b>{p.toLabel}</b></div>}
      {p.kind === 'set_priority' && <div className="small">Priority: <b>{p.from || 'not set'}</b> → <b>{p.to}</b></div>}
      {p.kind === 'assign_mandate' && <div className="small">Recruiter: <b>{p.fromName ?? 'you'}</b> → <b>{p.memberName ?? 'you'}</b></div>}
      {p.kind === 'update_candidate' && <ul className="chat-tasks">{p.changes.map((c) => <li key={c.key}><span className="chat-row-t">{c.label}</span><span className="chat-row-m"><span className="chip">{c.from || 'empty'}</span> → <span className="chip green">{typeof c.to === 'boolean' ? (c.to ? 'yes' : 'no') : c.to}</span></span></li>)}</ul>}
      {p.kind === 'remember' && <div className="chat-quote">“{p.text}”<div className="tiny muted">Kept just for you, and followed from now on. You can read and delete every note in Settings.</div></div>}
      {open ? (
        <div className="row gap-s" style={{ marginTop: 8 }}>
          <button type="button" className="btn sm primary" onClick={onConfirm} disabled={a.state === 'saving'}>{a.state === 'saving' ? <span className="spinner" /> : a.state === 'failed' ? 'Try again' : 'Confirm'}</button>
          <button type="button" className="btn sm" onClick={onCancel} disabled={a.state === 'saving'}>Cancel</button>
          <span className="tiny muted">Nothing is saved until you confirm.</span>
        </div>) : <div className={`tiny ${a.state === 'done' ? 'chat-ok' : 'muted'}`} role="status" style={{ marginTop: 6 }}>{a.state === 'done' ? `✓ ${a.note ?? 'Saved.'}` : 'Cancelled — nothing was saved.'}</div>}
      {a.state === 'failed' && a.note && <div className="tiny chat-err" role="alert">{a.note}</div>}
    </div>
  );
}
