import type { QueryClient } from '@tanstack/react-query';
import { api } from '../../data/api';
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
      const [fit, ai, guide, findings] = await Promise.all([
        q(['chat', 'fit', candidateId, mandateId], () => api.fit(candidateId, mandateId)), q(['chat', 'ai-fit', candidateId, mandateId], () => api.aiReview(mandateId, 'fit', candidateId)),
        q(['chat', 'ai-call', candidateId, mandateId], () => api.aiReview(mandateId, 'call', candidateId)), q(['chat', 'findings', candidateId, mandateId], () => api.findings(candidateId, mandateId)),
      ]);
      return { fit: fit?.result ?? null, ai: (ai?.result as FitReading | undefined) ?? null, guide: (guide?.result as CallGuide | undefined) ?? null, findings: findings.filter((f) => f.answer.trim()).map((f) => ({ topic: f.topic, answer: f.answer })) };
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
      const [built, ai] = await Promise.all([q(['chat', 'scores', candidateId], () => api.candidateScores(candidateId)), q(['chat', 'ai-scores', candidateId], () => api.aiFitsOfCandidate(candidateId))]);
      const ids = new Set([...built.map((b) => b.mandate_id), ...ai.map((a) => a.mandate_id)]);
      return [...ids].map((id) => ({ mandate_id: id, builtIn: built.find((b) => b.mandate_id === id)?.score ?? null, ai: ai.find((a) => a.mandate_id === id)?.score ?? null, aiConfidence: ai.find((a) => a.mandate_id === id)?.confidence ?? null }));
    },
    async candidateBasic(id) { const c = await q(['chat', 'cand', id], () => api.candidate(id)); return c ? { name: c.name, role: [c.designation, c.current_company].filter(Boolean).join(' at ') || null, location: c.current_location } : null; },
    async mandateScores(mandateId) {
      const [built, ai] = await Promise.all([q(['chat', 'm-scores', mandateId], () => api.mandateScores(mandateId)), q(['chat', 'm-ai-scores', mandateId], () => api.aiFits(mandateId))]);
      const ids = new Set([...built.map((b) => b.candidate_id), ...ai.map((a) => a.candidate_id)]);
      return [...ids].map((id) => ({ candidate_id: id, builtIn: built.find((b) => b.candidate_id === id)?.score ?? null, ai: ai.find((a) => a.candidate_id === id)?.score ?? null }));
    },
    async occurrences(from, to) {
      const [tasks, done, ov] = await Promise.all([q(['slate', 'tasks'], api.tasks), q(['chat', 'done', from, to], () => api.done(from, to)), q(['chat', 'ov', from, to], () => api.overrides(from, to))]);
      return expandOccurrences(tasks.filter((t) => !t.parent_id), ov, done, from, to);
    },
  };
}
