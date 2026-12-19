import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../../ui/kit';
import type { ToolResult } from '../../domain/chat/tools';
import { claudeAvailable } from './chatClient';
import { useChat, type ChatItem } from './useChat';

const KEY = 'slate-chat-claude'; // this device's choice about sending questions to Claude: 'on' | 'off' (a convenience, not data)
const readChoice = (): 'on' | 'off' | null => { try { const v = localStorage.getItem(KEY); return v === 'on' || v === 'off' ? v : null; } catch { return null; } };
const saveChoice = (v: 'on' | 'off') => { try { localStorage.setItem(KEY, v); } catch { /* the choice just is not remembered */ } };
const STARTERS = ['List all open mandates', 'Critical mandates', 'Which mandates are idle?', 'Who is joining soon?'];

/** A floating chat box, bottom right, on every page. Plain questions are answered from your live data at once; Claude (when switched on) answers the rest. Read-only. */
export function ChatDock() {
  const [open, setOpen] = useState(false); const [claudeUp, setClaudeUp] = useState<boolean | null>(null); const [choice, setChoice] = useState<'on' | 'off' | null>(readChoice);
  const claude = claudeUp === true && choice === 'on'; const chat = useChat({ claude });
  const [text, setText] = useState(''); const input = useRef<HTMLTextAreaElement>(null); const log = useRef<HTMLDivElement>(null); const btn = useRef<HTMLButtonElement>(null);

  useEffect(() => { if (open && claudeUp === null) { let on = true; claudeAvailable().then((v) => { if (on) setClaudeUp(v); }); return () => { on = false; }; } }, [open, claudeUp]);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [chat.items.length, chat.busy, open]);
  const ask = (q: string) => { const v = q.trim(); if (!v || chat.busy) return; setText(''); void chat.send(v); };
  const pick = (v: 'on' | 'off') => { saveChoice(v); setChoice(v); };
  const needsChoice = claudeUp === true && choice === null;

  return (
    <>
      {!open && <button ref={btn} type="button" className="chat-fab" aria-label="Open chat: ask about your mandates" aria-expanded={false} aria-controls="slate-chat" onClick={() => setOpen(true)}><Icon n="spark" size={22} /><span className="chat-fab-t">Ask</span></button>}
      {open && (
        <section id="slate-chat" className="chat-panel" role="dialog" aria-label="Ask THE SLATE" aria-modal="false" onKeyDown={(e) => { if (e.key === 'Escape') { setOpen(false); setTimeout(() => btn.current?.focus(), 0); } }}>
          <header className="chat-head">
            <div className="grow"><b>Ask THE SLATE</b><div className="tiny muted">{claude ? 'Claude · reads your live data, read-only' : 'Quick answers · from your live data, read-only'}</div></div>
            {claudeUp && choice !== null && <button type="button" className={`chat-ai ${claude ? 'on' : ''}`} aria-pressed={claude} title={claude ? 'Questions are sent to Claude when needed. Click to switch off.' : 'Claude is off. Click to switch on.'} onClick={() => pick(claude ? 'off' : 'on')}><Icon n="spark" size={13} /> Claude {claude ? 'on' : 'off'}</button>}
            {chat.items.length > 0 && <button type="button" className="icon-btn chat-x" aria-label="Clear the conversation" title="Clear" onClick={chat.clear}><Icon n="refresh" size={16} /></button>}
            <button type="button" className="icon-btn chat-x" aria-label="Close chat" onClick={() => { setOpen(false); setTimeout(() => btn.current?.focus(), 0); }}><span aria-hidden="true" style={{ fontSize: 20, lineHeight: 1 }}>×</span></button>
          </header>
          <div className="chat-log" ref={log} role="log" aria-live="polite" aria-label="Conversation">
            {needsChoice && (
              <div className="chat-note" role="group" aria-label="Use Claude?">
                <b>Let Claude understand free-form questions?</b>
                <p>Your question and the records it needs — names, titles, companies, statuses, dates; never phone numbers, e-mail addresses, CVs or notes — are sent to Claude (Anthropic) to answer. Plain questions are always answered here, without Claude.</p>
                <div className="row gap-s"><button type="button" className="btn sm primary" onClick={() => pick('on')}>Use Claude</button><button type="button" className="btn sm" onClick={() => pick('off')}>Quick answers only</button></div>
              </div>)}
            {claudeUp === false && <div className="chat-note small" role="note">Quick answers work now. Claude is not switched on yet — it needs a one-time setup (an API key added on the server); after that, free-form questions work too.</div>}
            {chat.items.length === 0 && (
              <div className="chat-empty"><p>Ask in plain words. For example:</p>
                <div className="chat-chips">{STARTERS.map((s) => <button key={s} type="button" className="chip chat-chip" onClick={() => ask(s)} disabled={chat.busy}>{s}</button>)}</div>
                <p className="tiny muted">Or: “status of &lt;mandate name&gt;”, “selected candidates”, “mandates in Mumbai”.</p></div>)}
            {chat.items.map((it) => <Bubble key={it.id} it={it} onGo={() => { if (window.matchMedia('(max-width: 640px)').matches) setOpen(false); }} />)}
            {chat.busy && <div className="chat-msg a"><div className="chat-bub chat-wait" role="status"><span className="spinner" /> Looking it up…</div></div>}
          </div>
          <form className="chat-form" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
            <textarea ref={input} className="chat-input" rows={1} value={text} maxLength={600} aria-label="Ask a question" placeholder="Ask about your mandates…" onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(e.currentTarget.value); } }} /> {/* read from the box itself, not from a render that may be a moment old while another page is still drawing */}
            <button type="submit" className="btn primary chat-send" disabled={chat.busy || !text.trim()} aria-label="Send">Send</button>
          </form>
        </section>)}
    </>
  );
}

function Bubble({ it, onGo }: { it: ChatItem; onGo: () => void }) {
  if (it.role === 'user') return <div className="chat-msg u"><div className="chat-bub">{it.text}</div></div>;
  return (
    <div className="chat-msg a">
      <div className={`chat-bub ${it.failed ? 'bad' : ''}`}>
        {it.note && <div className="tiny muted" style={{ marginBottom: 4 }}>{it.note}</div>}
        <div className="chat-text">{it.text}</div>
        {it.results.map((r, i) => <Result key={i} r={r} onGo={onGo} said={it.text} />)}
        {it.via && <div className="tiny muted chat-via">{it.via === 'claude' ? 'Answered by Claude from your live data' : 'Quick answer from your live data'}</div>}
      </div>
    </div>
  );
}

const toneOf = (v: string): string => (/^critical$/i.test(v) || /overdue|rejected|dropped/i.test(v) ? 'red' : /^high$/i.test(v) || /idle/i.test(v) ? 'amber' : /^medium$/i.test(v) || /hold/i.test(v) ? 'info' : /on track|offered|selected|joined/i.test(v) ? 'green' : '');
function Result({ r, onGo, said }: { r: ToolResult; onGo: () => void; /** the sentence above this card — a card header that only repeats it is left out */ said: string }) {
  const nav = useNavigate();
  if (r.facts) return (<div className="chat-card">{!said.startsWith(r.factsTitle ?? '\u0000') && <div className="chat-card-h">{r.factsTitle}</div>}<dl className="chat-facts">{r.facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl></div>);
  if (!r.table) return null;
  const t = r.table; const go = (href?: string) => { if (href) { nav(href); onGo(); } };
  const cols = (role: string) => t.columns.filter((c, i) => (c.role ?? (i === 0 ? 'title' : 'meta')) === role);
  return (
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
    </div>
  );
}
