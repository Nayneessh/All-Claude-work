import { describe, expect, it } from 'vitest';
import { wantsAnalysis } from './analysis';

describe('questions that need the results thought over', () => {
  it('views, comparisons, recommendations and reasons do', () => { for (const q of ['Which of my candidates are close to joining, and who among them might drop out? Give me a view.', 'which mandate needs me most and why', 'compare Aniket and Meenakshi', 'what should I do first today?', 'who is the strongest candidate on the CFO search', 'summarise the pipeline']) expect(wantsAnalysis(q), q).toBe(true); });
  it('stress, hesitation, decisions and predictions do too: they need the counsel, not just the tables', () => { for (const q of ['I have 14 things due today and I am drowning. What do I do?', 'a strong candidate is hesitating, help me', 'Will my search for a CFO close by February?', 'predict which joiners will slip', 'I am stuck on a decision about this offer']) expect(wantsAnalysis(q), q).toBe(true); });
  it('plain requests for a list or a card do not', () => { for (const q of ['list open mandates', 'show the dashboard', 'my tasks today', 'critical mandates in Mumbai', 'who is joining this month', 'tell me about Divya Wadhiya']) expect(wantsAnalysis(q), q).toBe(false); });
});
