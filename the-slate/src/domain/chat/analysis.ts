/**
 * WHEN A LOOK-UP NEEDS A THOUGHT. The AI plans which look-ups to run, but it cannot see their results; so for a question that asks for a view, a comparison, a recommendation or a reason
 * ("who might drop out?", "which mandate needs me most and why?") the app runs the look-ups, then asks the AI ONCE more with the results (names, stages, statuses, scores — never contact
 * details or pay) so that it can answer from them. A plain request for a list ("list open mandates") needs no second step and costs no second request.
 */
export const wantsAnalysis = (q: string): boolean =>
  /\b(view|analy[sz]e|analysis|assess|evaluate|recommend\w*|advise|advice|suggest\w*|which (?:of|one|ones|should)|who (?:should|might|may|will|could|is likely|are likely|among|looks)|why|compare|comparison|summari[sz]e|insights?|risks?|likely|prioriti[sz]e|what should i|should i|opinion|think|best|worst|biggest|strongest|weakest|what do i do|help me|drown\w*|overwhelm\w*|stress\w*|too (?:much|many|full)|stuck|worried|nervous|hesitat\w*|decide|decision|counsel\w*|predict\w*|forecast\w*|will (?:it|this|that|my|they|he|she))\b/i.test(q);
