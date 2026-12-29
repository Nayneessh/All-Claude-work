import { useQuery } from '@tanstack/react-query';
import { Section } from '../../ui/kit';
import { aiHealth } from './aiClient';

/** Settings → Preferences: is the AI on, which service answers, and how many of the day's free requests are left. Reads the same health call as the page strips; costs no AI request. */
export function AiStatus() {
  const h = useQuery({ queryKey: ['ai', 'health'], queryFn: aiHealth, staleTime: 30_000, retry: false }); const d = h.data; const a = d?.allowance;
  return (
    <Section title="AI assistant" actions={<button type="button" className="btn sm" onClick={() => void h.refetch()} disabled={h.isFetching}>{h.isFetching ? 'Checking…' : 'Check again'}</button>}>
      <div className="stack-s" role="status">
        {h.isLoading ? <p className="small muted" style={{ margin: 0 }}>Checking…</p> : d?.ai
          ? <p className="small" style={{ margin: 0 }}><b>AI is on.</b> {d.provider === 'openrouter' ? 'Free models through OpenRouter — the best free model that is up is chosen automatically.' : 'Claude.'}{a ? <> <b>{Math.max(0, a.limit - a.used)} of {a.limit}</b> free requests are left today (a free account gets 50 a day; buying $10 of credit once raises it to 1,000).</> : null}</p>
          : <p className="small" style={{ margin: 0 }}><b>AI is not switched on.</b> It needs an OpenRouter key on the server (Supabase → Edge Functions → Secrets → <code>OPENROUTER_API_KEY</code>). Everything else works without it.</p>}
        <p className="small muted" style={{ margin: 0 }}>Where it is used: the gold <b>AI strip</b> on every page and the <b>Ask AI</b> button (answers, writes, plans, prepares changes you confirm), the job-description reading and AI search keywords on a mandate, the CV deep read and call guide on a candidate. A plain look-up costs no request; the rest cost one each.</p>
      </div>
    </Section>
  );
}
