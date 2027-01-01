import type { GutStance } from '../../../supabase/functions/slate-ai/logic';
/** The four places a partner can put a candidate, in plain words, with the icon and tone each one is drawn with. */
export const STANCE: Record<GutStance, { word: string; icon: string; tone: 'good' | 'warn' | 'muted' | 'bad'; means: string }> = {
  put_forward: { word: 'Put forward', icon: 'award', tone: 'good', means: 'send to the client now' },
  probe_first: { word: 'Probe first', icon: 'help', tone: 'warn', means: 'worth a call before deciding' },
  hold: { word: 'Hold', icon: 'pin', tone: 'muted', means: 'keep warm, not for this role' },
  pass: { word: 'Pass', icon: 'flag', tone: 'bad', means: 'not for this search' },
};
