import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../data/api';
import { useAction } from '../../data/hooks';
import { Icon, Section, TextInput } from '../../ui/kit';

const KIND: Record<string, string> = { preference: 'How you like it', fact: 'How your firm works', correction: 'A correction' };

/**
 * WHAT THE ASSISTANT HAS LEARNED ABOUT YOU. A short list of plain sentences — "always write offers as 75/25", "keep messages under 60 words" — that the assistant is handed with every question so it
 * follows them. Added by telling the chat to remember something (you confirm it first) or here; you can read and delete every one. This is a memory, not retraining: the model itself never changes,
 * it is simply reminded, and only ever of what you said.
 */
export function AiMemory() {
  const notes = useQuery({ queryKey: ['memory'], queryFn: api.memory, staleTime: 15_000 });
  const { run, busy } = useAction(); const [text, setText] = useState('');
  const add = async () => { const t = text.trim(); if (t.length < 3) return; await run(async () => { await api.addMemory(t); setText(''); }, { success: 'Remembered', invalidate: [['memory'], ['chat']] }); };
  const forget = (id: string) => run(() => api.forgetMemory(id), { success: 'Forgotten', invalidate: [['memory'], ['chat']] });
  const list = notes.data ?? [];
  return (
    <Section title="What the assistant has learned about you">
      <p className="small muted" style={{ marginTop: 0 }}>Short notes the assistant follows from now on — your style, your firm's rules, corrections. Tell the chat “remember that…” or add one here. Only you can see them, and you can delete any of them. It is a memory of what you said, not a retrained model.</p>
      <div className="row gap-s wrap" style={{ marginBottom: 8 }}>
        <div className="grow" style={{ minWidth: 220 }}><TextInput aria-label="Something for the assistant to remember" placeholder="e.g. Always write offers as 75% fixed and 25% variable" value={text} maxLength={600} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void add(); } }} /></div>
        <button type="button" className="btn primary" onClick={() => void add()} disabled={busy || text.trim().length < 3}>Remember</button>
      </div>
      {notes.isLoading ? null : list.length === 0 ? <div className="small muted" data-testid="memory-empty">Nothing yet. The assistant will start to follow your preferences once it is told them.</div> : (
        <ul className="ai-memory" data-testid="memory-list">{list.map((n) => (
          <li key={n.id}><Icon n="bulb" size={14} /><span className="grow"><span className="tiny muted">{KIND[n.kind] ?? n.kind}</span><br />{n.text}</span>
            <button type="button" className="btn sm ghost" onClick={() => void forget(n.id)} disabled={busy} aria-label={`Forget: ${n.text.slice(0, 40)}`}>Forget</button></li>))}</ul>)}
    </Section>
  );
}
