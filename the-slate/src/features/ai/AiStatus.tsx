import { useQuery } from '@tanstack/react-query';
import { Section } from '../../ui/kit';
import { aiHealth } from './aiClient';

/** Settings → Preferences: is the AI on, and how many of the day's AI requests are left. Reads the same health call as the page strips; costs no AI request. */
export function AiStatus() {
  const h = useQuery({ queryKey: ['ai', 'health'], queryFn: aiHealth, staleTime: 30_000, retry: false }); const d = h.data; const a = d?.allowance;
  return (
    <Section title="AI assistant" actions={<button type="button" className="btn sm" onClick={() => void h.refetch()} disabled={h.isFetching}>{h.isFetching ? 'Checking…' : 'Check again'}</button>}>
      <div className="stack-s" role="status">
        {h.isLoading ? <p className="small muted" style={{ margin: 0 }}>Checking…</p> : d?.ai
          ? <p className="small" style={{ margin: 0 }}><b>AI is on.</b>{a ? <> <b>{Math.max(0, a.limit - a.used)} of {a.limit}</b> AI requests are left today; the allowance renews every day.</> : null}</p>
          : <p className="small" style={{ margin: 0 }}><b>AI is not switched on.</b> It needs an AI key added on the server (see the handover note). Everything else works without it.</p>}
        <p className="small muted" style={{ margin: 0 }}>Where it is used: the gold <b>AI strip</b> on every page and the <b>Ask AI</b> button (answers, writes, plans, prepares changes you confirm), the job-description reading and AI search keywords on a mandate, the CV deep read and call guide on a candidate. A plain look-up costs no request; the rest cost one each.</p>
      </div>
    </Section>
  );
}
