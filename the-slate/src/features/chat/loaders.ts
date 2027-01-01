import type { QueryClient } from '@tanstack/react-query';
import { api } from '../../data/api';
import { runAi } from '../ai/aiClient';
import { K } from '../../data/hooks';
import type { CallGuide, FitReading, JdReading } from '../../../supabase/functions/slate-ai/logic';
import type { ChatData } from '../../domain/chat/exec';
import { suggestKeywords } from '../../domain/keywords';
import { expandOccurrences } from '../../domain/recurrence';
import { jdText } from '../mandates/KeywordCard';

const FRESH = 15_000;
/** What the chat reads from the database. Read-only on purpose: every change goes through the preview-and-confirm path, never through here. */
export function makeChatData(qc: QueryClient): ChatData {
  const q = <T,>(key: unknown[], fn: () => Promise<T>) => qc.fetchQuery({ queryKey: key, queryFn: fn, staleTime: FRESH });
  return {
    async prep(candidateId, mandateId) {
      const [ai, guide, findings] = await Promise.all([
        q(['chat', 'ai-fit', candidateId, mandateId], () => api.aiReview(mandateId, 'fit', candidateId)),
        q(['chat', 'ai-call', candidateId, mandateId], () => api.aiReview(mandateId, 'call', candidateId)), q(['chat', 'findings', candidateId, mandateId], () => api.findings(candidateId, mandateId)),
      ]);
      return { ai: (ai?.result as FitReading | undefined) ?? null, guide: (guide?.result as CallGuide | undefined) ?? null, findings: findings.filter((f) => f.answer.trim()).map((f) => ({ topic: f.topic, answer: f.answer })) };
    },
    async strategy(mandateId) {
      const [ai, mandates] = await Promise.all([q(['chat', 'ai-jd', mandateId], () => api.aiReview(mandateId, 'jd')), qc.fetchQuery({ queryKey: K.mandates, queryFn: api.mandates, staleTime: 20_000 })]);
      if (ai?.result) return { jd: ai.result as JdReading, builtin: null };
      const m = mandates.find((x) => x.id === mandateId); if (!m) return { jd: null, builtin: null };
      const [doc, criteria, comments] = await Promise.all([q(['cur-jd', mandateId], () => api.currentJd(mandateId)), q(['criteria', mandateId], () => api.criteria(mandateId)), q(['chat', 'mandate-comments', mandateId], () => api.comments({ mandateId }))]);
      const text = doc ? await q(['mandate-detail', 'kw-jd', doc.id], () => jdText(doc)) : null;
      return { jd: null, builtin: suggestKeywords({ title: m.title, location: m.location, company: m.company_name, jdText: text, comments: comments.filter((c) => !c.candidate_id).map((c) => c.body), criteria: criteria.map((c) => ({ text: c.text, importance: c.importance })) }) };
    },
    async scores(candidateId) {
      const ai = await q(['chat', 'ai-scores', candidateId], () => api.aiFitsOfCandidate(candidateId));
      return ai.map((a) => a.mandate_id).map((id) => ({ mandate_id: id, ai: ai.find((a) => a.mandate_id === id)?.score ?? null, aiConfidence: ai.find((a) => a.mandate_id === id)?.confidence ?? null }));
    },
    async candidateBasic(id) { const c = await q(['chat', 'cand', id], () => api.candidate(id)); return c ? { name: c.name, role: [c.designation, c.current_company].filter(Boolean).join(' at ') || null, location: c.current_location } : null; },
    async mandateScores(mandateId) {
      const ai = await q(['chat', 'm-ai-scores', mandateId], () => api.aiFits(mandateId));
      return ai.map((a) => a.candidate_id).map((id) => ({ candidate_id: id, ai: ai.find((a) => a.candidate_id === id)?.score ?? null }));
    },
    async recruiters() { return (await q(['chat', 'recruiters'], api.recruiters)).map((r) => ({ user_id: r.user_id, username: r.username })); },
    async assignments() { return (await q(['chat', 'assignments'], api.assignments)).map((a) => ({ mandate_id: a.mandate_id, member_id: a.member_id, member_name: a.member_name })); },
    async candidateFields(id) { const c = await q(['chat', 'cand', id], () => api.candidate(id)); return c ? { notice_period: c.notice_period, current_ctc: c.current_ctc, expected_ctc: c.expected_ctc, current_location: c.current_location, open_to_relocate: c.open_to_relocate, current_company: c.current_company, designation: c.designation, additional_benefits: c.additional_benefits } : null; },
    async memory() { return (await q(['chat', 'memory'], api.memory)).map((m) => m.text); },
    async web(query) { const { result } = await runAi<{ reply: string; sources: { title: string; url: string }[]; searched: boolean }>('web', { question: query }); return { ...result, sources: (result.sources ?? []).filter((s) => /^https?:\/\/[^\s]+$/i.test(s.url)).slice(0, 6) }; },
    async occurrences(from, to) {
      const [tasks, done, ov] = await Promise.all([q(['slate', 'tasks'], api.tasks), q(['chat', 'done', from, to], () => api.done(from, to)), q(['chat', 'ov', from, to], () => api.overrides(from, to))]);
      return expandOccurrences(tasks.filter((t) => !t.parent_id), ov, done, from, to);
    },
  };
}
