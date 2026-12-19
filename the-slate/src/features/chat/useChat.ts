import { useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../data/api';
import { K, useSettings, useToday } from '../../data/hooks';
import { withClocks } from '../../domain/analytics';
import { digestOf, runTool, type ToolCtx, type ToolResult } from '../../domain/chat/tools';
import { routeQuestion } from '../../domain/chat/router';
import type { ConfigOption } from '../../domain/types';
import { askModel, ChatError, type Block } from './chatClient';

export interface ChatItem { id: number; role: 'user' | 'assistant'; text: string; results: ToolResult[]; via?: 'quick' | 'claude'; note?: string; failed?: boolean }
export const HELP = 'I can look up your mandates, candidates and joiners — for example “list all open mandates”, “critical mandates in Mumbai”, “status of <mandate name>”, “selected candidates”, “who is joining soon?”.';
const MAX_LOOPS = 5; const MAX_RESULT_CHARS = 14_000; const KEEP_MESSAGES = 12;

/** What the AI gets back from a look-up: the facts only (never the table's click targets), cut to a safe size. */
const forModel = (r: ToolResult): string => { const s = JSON.stringify({ ok: r.ok, summary: r.summary, ...(r.data && typeof r.data === 'object' ? (r.data as object) : { data: r.data }) }); return s.length > MAX_RESULT_CHARS ? `${s.slice(0, MAX_RESULT_CHARS)}…(cut)` : s; };
const textOf = (blocks: Block[]) => blocks.filter((b) => b.type === 'text').map((b) => String(b.text ?? '')).join('\n').trim();

export function useChat(opts: { claude: boolean }) {
  const qc = useQueryClient(); const { settings } = useSettings(); const today = useToday();
  const [items, setItems] = useState<ChatItem[]>([]); const [busy, setBusy] = useState(false);
  const history = useRef<{ role: 'user' | 'assistant'; content: string }[]>([]); const seq = useRef(0); const live = useRef({ settings, today, claude: opts.claude });
  live.current = { settings, today, claude: opts.claude };

  const loadCtx = useCallback(async (): Promise<ToolCtx> => {
    const { settings: s, today: t } = live.current;
    const [m, p, cfg] = await Promise.all([qc.fetchQuery({ queryKey: K.mandates, queryFn: api.mandates, staleTime: 20_000 }), qc.fetchQuery({ queryKey: K.pipeline, queryFn: api.pipeline, staleTime: 20_000 }), qc.fetchQuery({ queryKey: K.config, queryFn: api.config, staleTime: 60_000 })]);
    const stages = (cfg as ConfigOption[]).filter((o) => o.kind === 'pipeline_stage');
    return { mandates: withClocks(m, { today: t, tz: s.timezone, inactivityDays: s.inactivityDays, nearCloseDays: s.nearCloseDays }), pipeline: p, today: t, stageLabel: (k) => stages.find((x) => x.key === k)?.label ?? k };
  }, [qc]);

  const add = (it: Omit<ChatItem, 'id'>) => setItems((xs) => [...xs, { ...it, id: ++seq.current }]);
  const remember = (q: string, answer: string, results: ToolResult[]) => {
    const shown = results.length ? `\n[Shown to the user]\n${results.map(digestOf).join('\n')}` : '';
    history.current = [...history.current, { role: 'user' as const, content: q }, { role: 'assistant' as const, content: `${answer}${shown}`.slice(0, 5000) }].slice(-KEEP_MESSAGES);
  };

  const send = useCallback(async (raw: string) => {
    const q = raw.trim().slice(0, 600); if (!q || busy) return; setBusy(true); add({ role: 'user', text: q, results: [] });
    try {
      let ctx: ToolCtx; try { ctx = await loadCtx(); } catch { add({ role: 'assistant', text: 'I could not load your data just now. Check your connection and try again.', results: [], failed: true }); return; }
      const routed = routeQuestion(q, ctx);
      const quick = (note?: string) => {
        if (!routed) { add({ role: 'assistant', text: HELP, results: [], via: 'quick', note }); remember(q, HELP, []); return; }
        const r = runTool(routed.name, routed.input, ctx); add({ role: 'assistant', text: r.summary, results: [r], via: 'quick', note }); remember(q, r.summary, [r]);
      };
      // plain questions are answered straight from the data — instant, free and exactly what the screens show; Claude takes the rest
      if (!live.current.claude || routed?.exact) { quick(); return; }

      const messages: unknown[] = [...history.current, { role: 'user', content: q }]; const results: ToolResult[] = []; let text = ''; let stop: string | null = null;
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 120_000);
      try {
        for (let i = 0; i < MAX_LOOPS; i++) {
          const r = await askModel(messages, live.current.today, ctl.signal); stop = r.stop_reason;
          messages.push({ role: 'assistant', content: r.content }); // the model's own blocks go back exactly as they came (its thinking included)
          if (r.stop_reason !== 'tool_use') { text = textOf(r.content); break; }
          const calls = r.content.filter((b) => b.type === 'tool_use');
          const out = calls.map((c) => { const res = runTool(String(c.name), c.input, ctx); results.push(res); return { type: 'tool_result', tool_use_id: String(c.id), content: forModel(res), ...(res.ok ? {} : { is_error: true }) }; });
          messages.push({ role: 'user', content: out });
          if (i === MAX_LOOPS - 1) text = 'That needed more look-ups than I allow for one question — try asking it more narrowly.';
        }
      } finally { clearTimeout(timer); }
      if (stop === 'refusal') text = 'Claude declined to answer that.';
      else if (stop === 'max_tokens' && !text) text = 'The answer was cut short — try a narrower question.';
      if (!text) text = results.length ? results[results.length - 1].summary : 'I did not get an answer — try rephrasing.';
      // each table or card is shown once, however many times the question looked it up
      const seen = new Set<string>(); const shown = results.filter((r) => { const k = `${r.table?.title ?? r.factsTitle ?? ''}|${r.summary}`; if (seen.has(k) || (!r.table && !r.facts)) return false; seen.add(k); return true; });
      add({ role: 'assistant', text, results: shown, via: 'claude' }); remember(q, text, shown);
    } catch (e) {
      // Claude is the extra, never the only way: when it cannot answer, the quick reading answers if it can
      const why = e instanceof ChatError ? e.message : 'Claude did not answer.';
      try { const ctx = await loadCtx(); const routed = routeQuestion(q, ctx);
        if (routed) { const r = runTool(routed.name, routed.input, ctx); add({ role: 'assistant', text: r.summary, results: [r], via: 'quick', note: `${why} Here is the quick answer.` }); remember(q, r.summary, [r]); return; } } catch { /* fall through */ }
      add({ role: 'assistant', text: `${why} ${HELP}`, results: [], failed: true });
    } finally { setBusy(false); }
  }, [busy, loadCtx]);

  const clear = useCallback(() => { setItems([]); history.current = []; }, []);
  return { items, busy, send, clear };
}
