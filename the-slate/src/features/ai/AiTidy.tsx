import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ChatPlan } from '../../../supabase/functions/slate-ai/chat';
import { useToday } from '../../data/hooks';
import { Icon } from '../../ui/kit';
import { aiHealth, runAi } from './aiClient';
import { readAiChoice } from './consent';
import { MAX_TIDY, protectDetails, restoreDetails, tidyQuestion } from './tidy';

/**
 * A "Tidy with AI" button for a note box: it proposes a cleaner version of what you typed and shows it next to yours. Nothing changes until you press "Use this".
 * Shown only when the AI is on for this workspace and you have chosen to use it in the assistant. Phone numbers, e-mail addresses and links never leave the device.
 */
export function AiTidy({ value, onApply }: { value: string; onApply: (text: string) => void }) {
  const h = useQuery({ queryKey: ['ai', 'health'], queryFn: aiHealth, staleTime: 60_000, retry: false }); const today = useToday();
  const [busy, setBusy] = useState(false); const [out, setOut] = useState<string | null>(null); const [err, setErr] = useState('');
  if (!h.data?.ai || readAiChoice() !== 'on') return null;
  const text = value.trim(); const tooLong = text.length > MAX_TIDY;
  async function tidy() {
    setBusy(true); setErr(''); setOut(null);
    try {
      const { safe, tokens } = protectDetails(text);
      const { result } = await runAi<ChatPlan>('chat', { question: tidyQuestion(safe), history: [], stages: [], categories: [], focus: 'tidying a note', today });
      const back = restoreDetails(result.reply.trim(), tokens);
      if (!back) setErr('The AI changed a phone number, address or link, so nothing was changed. Try again.'); else if (!back.trim()) setErr('The AI sent nothing back. Try again.'); else setOut(back);
    } catch (e) { setErr(e instanceof Error && e.message ? e.message : 'The AI did not answer. Try again.'); } finally { setBusy(false); }
  }
  return (
    <div className="stack-s">
      <div className="row wrap"><button type="button" className="ai-chip" onClick={tidy} disabled={busy || text.length < 20 || tooLong} title={tooLong ? 'Too long to tidy in one go' : 'Proposes a cleaner version. Nothing changes until you press “Use this”.'}>{busy ? <span className="spinner" /> : <Icon n="spark" size={13} />} Tidy with AI</button>
        {err && <span className="small" role="alert" style={{ color: 'var(--red)' }}>{err}</span>}</div>
      {out && <div className="sig-card" role="region" aria-label="Tidied note"><div className="tiny sig-h">The AI's version — check it, then choose</div><div className="small" style={{ whiteSpace: 'pre-wrap' }}>{out}</div>
        <div className="row wrap"><button type="button" className="btn primary sm" onClick={() => { onApply(out); setOut(null); }}>Use this</button><button type="button" className="btn sm" onClick={() => setOut(null)}>Keep mine</button></div></div>}
    </div>
  );
}
