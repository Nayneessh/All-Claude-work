import { useQuery } from '@tanstack/react-query';
import { Icon } from '../../ui/kit';
import { askAssistant } from '../chat/bus';
import { useAuth } from '../auth/AuthProvider';
import { aiHealth } from './aiClient';

/**
 * A thin strip at the top of every working page: the AI is not hidden behind a small button, it says what it can do HERE. Each chip asks the assistant (bottom right) a ready-made question
 * for this page; the answer appears there, from the recruiter's own records, and nothing is saved without a confirmation. Plain look-ups answer at once; the rest use one AI request.
 */
export type StripPage = 'dashboard' | 'mandates' | 'mandate' | 'talent' | 'candidate' | 'slate' | 'sop' | 'settings';
export interface StripChip { label: string; q: string; ai: boolean }
export const STRIP: Record<StripPage, { lead: string; chips: StripChip[] }> = {
  dashboard: { lead: 'Ask the AI about your whole desk', chips: [
    { label: 'Brief me for today', q: 'Brief me: what needs my attention today and this week?', ai: true },
    { label: 'Which mandate needs me most?', q: 'Which of my mandates needs me most this week?', ai: true },
    { label: 'Who is joining soon?', q: 'Who is joining soon?', ai: false },
    { label: 'What is at risk?', q: "What is at risk on my desk, and what should I do first?", ai: true },
    { label: 'Forecast my month', q: "Forecast this month: which searches will close and which will slip, and why?", ai: true },
    { label: 'Counsel me on a hard week', q: "I have too much on. Counsel me: what do I let go of, and what do I protect?", ai: true }] },
  mandates: { lead: 'Ask the AI about your searches', chips: [
    { label: 'Where am I falling behind?', q: 'Where am I falling behind? Which mandates are idle or overdue, and what should I do first?', ai: true },
    { label: 'Critical mandates', q: 'Critical mandates', ai: false },
    { label: 'Who is joining soon?', q: 'Who is joining soon?', ai: false },
    { label: 'Rank by risk', q: "Rank my open mandates by risk and give me the one move that matters on each of the top three.", ai: true }] },
  mandate: { lead: 'Ask the AI about this mandate', chips: [
    { label: 'Search strategy', q: 'Search strategy for this mandate', ai: false },
    { label: 'Who to push first?', q: 'Which candidates on this mandate should I push first, and why?', ai: true },
    { label: 'Write a client update', q: 'Write a short update for the client on this mandate.', ai: true },
    { label: 'Write an outreach message', q: 'Write a short WhatsApp message I can send to prospects about this role.', ai: true },
    { label: 'Will it close on time?', q: "Predict this search: will it close on time, what is the risk, and what should I do first?", ai: true },
    { label: 'Questions for the hiring manager', q: "Write the questions I should ask the hiring manager before I search further.", ai: true },
    { label: 'Pushback from the client', q: "The hiring manager is rejecting my profiles. Counsel me on how to respond and reset the brief.", ai: true }] },
  talent: { lead: 'Ask the AI about your talent pool', chips: [
    { label: 'Candidates in process', q: 'List the candidates who are in process.', ai: false },
    { label: 'Who is joining soon?', q: 'Who is joining soon?', ai: false },
    { label: 'Reading a CV with job hops', q: 'How do I read a CV with frequent job hops?', ai: true },
    { label: 'A candidate is hesitating', q: "A strong candidate is hesitating to move. Counsel me on what to say.", ai: true },
    { label: 'How do I source this?', q: "Give me a sourcing plan for a senior hire: where to look, how to approach, what to say first.", ai: true }] },
  candidate: { lead: 'Ask the AI about this candidate', chips: [
    { label: 'Prep me for the call', q: 'Prep me for my call with this candidate', ai: false },
    { label: 'Write a follow-up', q: 'Write a short WhatsApp follow-up to this candidate after our first call.', ai: true },
    { label: 'Write a submission note', q: 'Write a short note to submit this candidate to the client.', ai: true },
    { label: 'Prepare an offer', q: 'Prepare an offer proposal', ai: false },
    { label: 'Give me an honest read', q: 'Give me an honest read on this candidate: strengths, gaps, and whether I should submit them.', ai: true },
    { label: 'Will they join?', q: "Counsel me: will this person actually join, and how do I hold the offer?", ai: true },
    { label: 'Negotiation plan', q: "Give me a negotiation plan for this candidate: what to say first, where to give and where to hold.", ai: true },
    { label: 'Kind rejection feedback', q: "Write a kind, honest feedback message to this candidate who was not selected.", ai: true }] },
  slate: { lead: 'Ask the AI about your day', chips: [
    { label: 'Plan my day', q: 'Plan my day: put my tasks for today in a sensible order with times.', ai: true },
    { label: 'What is overdue?', q: 'What is overdue?', ai: false },
    { label: 'My tasks today', q: 'My tasks today', ai: false },
    { label: 'Is my day too full?', q: "Is my day too full? What should I move or drop, and what must stay?", ai: true },
    { label: 'Review my week', q: "Review my week: what went well, what slipped, and what should I change next week?", ai: true }] },
  sop: { lead: 'Ask the AI how things work here', chips: [
    { label: 'Move a candidate to the next stage', q: 'How do I move a candidate to the next stage?', ai: true },
    { label: 'Add many tasks at once', q: 'How do I add many tasks at once?', ai: true }] },
  settings: { lead: 'Ask the AI what it can do for you', chips: [
    { label: 'What can you do here?', q: 'What can you do for me in this tool? Give one concrete example for each page.', ai: true },
    { label: 'How do I get the most from you?', q: 'How should I use you to save the most time every day? Give me a routine.', ai: true }] },
};

export function AiStrip({ page }: { page: StripPage }) {
  const { isMember } = useAuth(); const h = useQuery({ queryKey: ['ai', 'health'], queryFn: aiHealth, staleTime: 60_000, retry: false }); const s = STRIP[page]; const left = h.data?.allowance ? Math.max(0, h.data.allowance.limit - h.data.allowance.used) : null;
  return (
    <section className="ai-strip" aria-label="AI shortcuts for this page">
      <span className="ai-strip-l"><Icon n="spark" size={15} /> <b>AI</b></span>
      <span className="ai-strip-t">{s.lead}</span>
      <span className="ai-strip-c">{s.chips.map((c) => <button key={c.label} type="button" className="ai-chip" title={c.ai ? 'Asks the AI (one request)' : 'Answered at once from your records'} onClick={() => askAssistant(c.q)}>{c.label}</button>)}</span>
      <span className="ai-strip-n tiny" role="status">{h.data && !h.data.ai ? 'AI not switched on — quick answers only' : left !== null && !isMember ? `AI requests left today: ${left} of ${h.data!.allowance!.limit}` : ''}</span>
    </section>
  );
}
