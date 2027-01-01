import { useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../data/api';
import { ALL_RECRUITMENT_KEYS, K, useSettings, useToday } from '../../data/hooks';
import { withClocks } from '../../domain/analytics';
import { wantsAnalysis } from '../../domain/chat/analysis';
import { confidentialNames, gatherFacts } from '../../domain/chat/facts';
import { execCall, type ChatData, type ExecEnv, type Focus, type Outcome, type PendingAction } from '../../domain/chat/exec';
import { recordOf } from '../../domain/callFacts';
import { routeIntent } from '../../domain/chat/intents';
import { routeQuestion } from '../../domain/chat/router';
import { offerResult } from '../../domain/chat/offerCard';
import { readTaskBatch } from '../../domain/chat/taskBatch';
import { readTaskLines } from '../../domain/chat/taskLines';
import { asksForOffer, readOfferBrief } from '../../domain/offer';
import { digestOf, runTool, type ToolCtx, type ToolResult } from '../../domain/chat/tools';
import { DIFFICULTIES, type ConfigOption } from '../../domain/types';
import { AiError, runAi } from '../ai/aiClient';
import { makeChatData } from './loaders';
import type { ChatPlan } from '../../../supabase/functions/slate-ai/chat';

export type ActionState = 'pending' | 'saving' | 'done' | 'cancelled' | 'failed';
export interface ChatAction { action: PendingAction; state: ActionState; note?: string }
export interface ChatItem { id: number; role: 'user' | 'assistant'; text: string; results: ToolResult[]; actions?: ChatAction[]; via?: 'quick' | 'ai' | 'calc'; note?: string; failed?: boolean }
export const HELP = 'I can look things up and prepare changes for you to confirm. Try: “show the dashboard”, “list all open mandates”, “keywords for <mandate>”, “prep me for my call with <candidate>”, “my tasks today”, or add tasks like “Call Rahul - 4pm - easy - Calls”.';
export const MAX_INPUT = 200_000; const KEEP_TURNS = 8;
const pointsOf = (d: string | null) => DIFFICULTIES.find((x) => x.value === (d ?? 'moderate'))?.points ?? 10;

export function useChat(opts: { ai: boolean; focus: Focus }) {
  const qc = useQueryClient(); const { settings } = useSettings(); const today = useToday();
  const [items, setItems] = useState<ChatItem[]>([]); const [busy, setBusy] = useState(false);
  const history = useRef<{ role: 'user' | 'assistant'; content: string }[]>([]); const seq = useRef(0);
  const live = useRef({ settings, today, ai: opts.ai, focus: opts.focus }); live.current = { settings, today, ai: opts.ai, focus: opts.focus };
  const data = useRef<ChatData | null>(null); if (!data.current) data.current = makeChatData(qc);

  const loadEnv = useCallback(async (): Promise<ExecEnv> => {
    const { settings: s, today: t, focus } = live.current;
    const [m, p, cfg] = await Promise.all([qc.fetchQuery({ queryKey: K.mandates, queryFn: api.mandates, staleTime: 20_000 }), qc.fetchQuery({ queryKey: K.pipeline, queryFn: api.pipeline, staleTime: 20_000 }), qc.fetchQuery({ queryKey: K.config, queryFn: api.config, staleTime: 60_000 })]);
    const all = cfg as ConfigOption[]; const stages = all.filter((o) => o.kind === 'pipeline_stage').sort((a, b) => a.sort_order - b.sort_order);
    const ctx: ToolCtx = { mandates: withClocks(m, { today: t, tz: s.timezone, inactivityDays: s.inactivityDays, nearCloseDays: s.nearCloseDays }), pipeline: p, today: t, stageLabel: (k) => stages.find((x) => x.key === k)?.label ?? k };
    return { ctx, focus, today: t, stages, categories: all.filter((o) => o.kind === 'task_category' && o.active).map((o) => o.label), data: data.current! };
  }, [qc]);

  const add = (it: Omit<ChatItem, 'id'>) => setItems((xs) => [...xs, { ...it, id: ++seq.current }]);
  const remember = (q: string, answer: string, results: ToolResult[], actions: PendingAction[] = []) => {
    const shown = results.length ? `\n[Shown to the user]\n${results.map(digestOf).join('\n')}` : '';
    const prepared = actions.length ? `\n[Prepared for the user to confirm: ${actions.map(describe).join('; ')}]` : '';
    history.current = [...history.current, { role: 'user' as const, content: q }, { role: 'assistant' as const, content: `${answer}${shown}${prepared}`.slice(0, 6000) }].slice(-KEEP_TURNS);
  };
  const show = (q: string, out: Outcome[], via: ChatItem['via'], text = '', note?: string) => {
    const results = out.flatMap((o) => (o.kind === 'result' ? [o.result] : [])); const actions = out.flatMap((o) => (o.kind === 'action' ? [o.action] : []));
    const said = text || (actions.length && !results.length ? describeAll(actions) : results.find((r) => !r.ok)?.summary ?? results[0]?.summary ?? HELP);
    // a card is shown once, however many times the question looked it up; an answer that failed is said in words
    const seen = new Set<string>(); const cards = results.filter((r) => { const k = `${r.table?.title ?? r.factsTitle ?? ''}|${r.summary}`; if (seen.has(k)) return false; seen.add(k); return !!(r.table || r.facts || r.tiles || r.sections || r.links || r.bars); });
    add({ role: 'assistant', text: said, results: cards, actions: actions.map((a) => ({ action: a, state: 'pending' as const })), via, note }); remember(q, said, cards, actions);
  };

  const send = useCallback(async (raw: string) => {
    const q = raw.trim().slice(0, MAX_INPUT); if (!q || busy) return; setBusy(true); add({ role: 'user', text: q, results: [] });
    try {
      let env: ExecEnv; try { env = await loadEnv(); } catch { add({ role: 'assistant', text: 'I could not load your data just now. Check your connection and try again.', results: [], failed: true }); return; }
      // 1. tasks typed as "Task name - Time - Effort - Category": read by rules, shown as a preview
      const lines = readTaskLines(q, env.today, env.categories);
      if (lines) {
        if (!lines.tasks.length) { show(q, [], 'quick', 'I could not find a task in that. Write them one per line as “Task name - Time - Effort - Category”, for example “Call Rahul - 4pm - easy - Calls”.'); return; }
        show(q, [{ kind: 'action', action: { kind: 'add_tasks', tasks: lines.tasks, skipped: lines.skipped } }], 'quick'); return;
      }
      // 1a. a list of tasks to lay out in a time window ("from 11 AM until 7:30 PM, 30 mins each"): placed one after another by code, shown as a preview
      const batch = readTaskBatch(q, env.today);
      if (batch) { show(q, [{ kind: 'action', action: { kind: 'add_tasks', tasks: batch.tasks, skipped: batch.skipped, notes: batch.notes } }], 'quick'); return; }
      // 1b. an offer to work out: the arithmetic is done by code (never by the AI, which cannot be trusted to add), and the figures — the candidate's pay — stay on this screen
      if (asksForOffer(q)) {
        const result = offerResult(readOfferBrief(q), await offerWho(env)); add({ role: 'assistant', text: result.summary, results: [result], via: 'calc' });
        history.current = [...history.current, { role: 'user' as const, content: '(asked for an offer proposal; the figures stay on this screen)' }, { role: 'assistant' as const, content: '(an offer proposal was worked out on screen; its figures are not shared)' }].slice(-KEEP_TURNS); return;
      }
      // 2. things the chat understands without any AI
      const intent = routeIntent(q, env.ctx, env.focus); const routed = routeQuestion(q, env.ctx);
      const direct = async (note?: string) => {
        if (intent) { show(q, [await execCall(intent.name, intent.args, env)], 'quick', '', note); return true; }
        if (routed) { const r = runTool(routed.name, routed.input, env.ctx); show(q, [{ kind: 'result', result: r }], 'quick', '', note); return true; }
        return false;
      };
      // the instant readers are made for short phrases ("my tasks today", "keywords for CFO"): a long or multi-line message is understood by the AI, which reads the whole of it — a keyword inside a longer request must not decide what it means
      const simple = q.length <= 160 && !/\n/.test(q.trim()) && !/\b(and also|and then|also|then|plus|as well as|after that)\b|[.?!]\s+\S/i.test(q);
      if ((simple && (intent?.exact || (!intent && routed?.exact))) || !live.current.ai) { if (await direct()) return; show(q, [], 'quick', HELP); return; }

      // 3. everything else goes to the AI: one request that plans what to look up or prepare
      try {
        const plan = await askPlan(q, history.current, env, live.current.focus);
        const outs: Outcome[] = []; for (const t of plan.tools) outs.push(await execCall(t.name, t.args, env));
        // a question that asks for a view ("who might drop out?") needs the results thought over: one more request, with the results as facts
        const found = outs.flatMap((o) => (o.kind === 'result' && o.result.ok ? [o.result] : []));
        let said = plan.reply; let note: string | undefined;
        const web = found.find((r) => (r.data as { web?: boolean } | null)?.web); // a web answer is the answer: the planner's own line ("let me look that up") is dropped
        if (web) { const d = web.data as { answer: string; searched: boolean }; said = `${d.answer}${d.searched ? '' : '\n\n(No live search was possible just now, so this is from general knowledge and may be out of date.)'}`; }
        if (found.length && wantsAnalysis(q)) {
          try { said = (await askAnswer(q, history.current, env, live.current.focus, found.map(digestOf).join('\n\n').slice(0, 20_000))).reply || plan.reply; }
          catch (e) { note = `${e instanceof AiError ? e.message : 'The AI did not answer the second step.'} The look-ups are shown without the analysis.`; }
        }
        show(q, outs, 'ai', said, note); return;
      } catch (e) {
        const why = e instanceof AiError ? e.message : 'The AI did not answer.'; // the plain readers answer when they can, so a busy free model never leaves the recruiter with nothing
        if (await direct(`${why} Here is the quick answer.`)) return;
        add({ role: 'assistant', text: `${why} ${HELP}`, results: [], failed: true });
      }
    } finally { setBusy(false); }
  }, [busy, loadEnv]);

  const patch = (id: number, i: number, p: Partial<ChatAction>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, actions: x.actions?.map((a, k) => (k === i ? { ...a, ...p } : a)) } : x)));
  const confirm = useCallback(async (id: number, i: number) => {
    const target = items.find((x) => x.id === id)?.actions?.[i]; if (!target || target.state !== 'pending') return; patch(id, i, { state: 'saving' });
    try {
      const note = await save(target.action, live.current.settings.defaultFollowupMinutes); await Promise.all([...ALL_RECRUITMENT_KEYS, ['slate'], K.tasks, ['ai'], ['findings'], ['chat'], K.assignments, ['memory']].map((key) => qc.invalidateQueries({ queryKey: key })));
      patch(id, i, { state: 'done', note }); history.current = [...history.current, { role: 'user' as const, content: '(confirmed the prepared change)' }, { role: 'assistant' as const, content: `Saved: ${describe(target.action)}` }].slice(-KEEP_TURNS);
    } catch (e) { patch(id, i, { state: 'failed', note: e instanceof Error && e.message ? e.message.slice(0, 160) : 'It could not be saved — nothing was changed. Try again.' }); }
  }, [items, qc]);
  const cancel = useCallback((id: number, i: number) => patch(id, i, { state: 'cancelled' }), []);
  const clear = useCallback(() => { setItems([]); history.current = []; }, []);
  return { items, busy, send, clear, confirm, cancel };
}

/** The second step: the same question again, now with what the look-ups found, so the AI can answer from it. */
async function askAnswer(q: string, hist: { role: 'user' | 'assistant'; content: string }[], env: ExecEnv, focus: Focus, results: string): Promise<ChatPlan> {
  const where = focus.candidateId ? 'a candidate\'s page (“this candidate” means them)' : focus.mandateId ? 'a mandate\'s page (“this mandate” means it)' : '';
  const base = await gatherFacts(q, env).catch(() => ''); // the same records and signals as in the first step, so a prediction or a counsel answer keeps its basis
  const facts = `${base ? `${base}\n\n` : ''}## WHAT THE LOOK-UPS FOUND (shown to the recruiter under your answer)\n${results}`;
  const { result } = await runAi<ChatPlan>('chat', { question: q, history: hist.slice(-4), stages: env.stages.filter((s) => s.active).map((s) => s.label), categories: env.categories, focus: where, today: env.today, facts, mask: confidentialNames(env) });
  return result;
}

/** Who an offer is for: the first name and the one live role of the candidate whose page is open (both optional — the draft then shows [Name] and [role]). */
async function offerWho(env: ExecEnv): Promise<{ first: string | null; role: string | null }> {
  const id = env.focus.candidateId; if (!id) return { first: null, role: null };
  const rows = env.ctx.pipeline.filter((p) => p.candidate_id === id); const name = rows[0]?.name ?? (await env.data.candidateBasic?.(id).catch(() => null))?.name ?? null;
  const live = rows.filter((r) => r.status === 'active' || r.status === 'on_hold' || r.status === 'selected' || r.status === 'offered');
  const row = env.focus.mandateId ? rows.find((r) => r.mandate_id === env.focus.mandateId) : live.length === 1 ? live[0] : rows.length === 1 ? rows[0] : null;
  return { first: name ? name.split(/\s+/)[0] : null, role: row?.mandate_title ?? null };
}

// ------------------------------------------------------------------------------------------------ the AI planner
async function askPlan(q: string, hist: { role: 'user' | 'assistant'; content: string }[], env: ExecEnv, focus: Focus): Promise<ChatPlan> {
  const where = focus.candidateId ? 'a candidate\'s page (“this candidate” means them)' : focus.mandateId ? 'a mandate\'s page (“this mandate” means it)' : '';
  const facts = await gatherFacts(q, env); // the page that is open, shortened: names, titles, stages, statuses, scores, task titles — never contact details, pay, notes or CVs
  const { result } = await runAi<ChatPlan>('chat', { question: q, history: hist.slice(-6), stages: env.stages.filter((s) => s.active).map((s) => s.label), categories: env.categories, focus: where, today: env.today, ...(facts ? { facts } : {}), mask: confidentialNames(env) });
  return result;
}

// ------------------------------------------------------------------------------------------------ saving a confirmed change
export const describe = (a: PendingAction): string => {
  switch (a.kind) {
    case 'add_tasks': return `add ${a.tasks.length} task${a.tasks.length === 1 ? '' : 's'}`;
    case 'add_note': return `add a note on ${a.candidateName}`;
    case 'move_stage': return `move ${a.candidateName} to ${a.toLabel} (${a.mandateTitle})`;
    case 'set_priority': return `make ${a.mandateTitle} ${a.to} priority`;
    case 'assign_mandate': return a.memberName ? `give ${a.mandateTitle} to ${a.memberName}` : `take ${a.mandateTitle} back to you`;
    case 'update_candidate': return `update ${a.candidateName}: ${a.changes.map((c) => c.label.toLowerCase()).join(', ')}`;
    case 'remember': return `remember “${a.text.slice(0, 60)}”`;
  }
};
const describeAll = (xs: PendingAction[]) => `I have prepared this for you — check it, then confirm: ${xs.map(describe).join('; ')}.`;
async function save(a: PendingAction, followup: number): Promise<string> {
  if (a.kind === 'add_tasks') {
    const n = await api.saveTasks(a.tasks.map((t) => ({ title: t.title, start_date: t.start_date, due_time: t.due_time, repeat: t.repeat, rec_days: t.rec_days, est_minutes: t.est_minutes ?? 30, reminder_time: t.reminder_time, difficulty: t.difficulty ?? 'moderate', xp: pointsOf(t.difficulty), category: t.category, notes: t.notes, followup_minutes: t.reminder_time ? followup : null })));
    return `${n} task${n === 1 ? '' : 's'} added to The Slate.`;
  }
  if (a.kind === 'add_note') { await api.addComment({ mandateId: a.mandateId, candidateId: a.candidateId, body: a.text }); return 'Note saved.'; }
  if (a.kind === 'set_priority') { await api.setMandateUrgency(a.mandateId, a.to); return `${a.mandateTitle} is now ${a.to} priority.`; }
  if (a.kind === 'assign_mandate') { await api.assignMandate(a.mandateId, a.memberId); return a.memberName ? `${a.mandateTitle} now sits with ${a.memberName}.` : `${a.mandateTitle} is back with you.`; }
  if (a.kind === 'remember') { await api.addMemory(a.text); return 'Remembered. You can see or delete it in Settings.'; }
  if (a.kind === 'update_candidate') {
    const cand = await api.candidate(a.candidateId); if (!cand) throw new Error('That candidate could not be found.');
    const patch: Record<string, unknown> = {}; for (const c of a.changes) patch[c.key] = c.to; // the whole record is sent, with only the stated facts changed
    await api.saveCandidate(recordOf(cand, patch)); return `${a.candidateName}: ${a.changes.map((c) => c.label.toLowerCase()).join(', ')} updated.`;
  }
  await api.setStage({ candidate: a.candidateId, mandate: a.mandateId, stage: a.toKey }); return `Moved to ${a.toLabel}.`;
}
