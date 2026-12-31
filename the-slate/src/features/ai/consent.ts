/** This device's choice about sending free-form text to the AI: 'on' | 'off' | not chosen yet. A convenience stored in the browser, not data. */
export const AI_CHOICE_KEY = 'slate-chat-ai';
export const readAiChoice = (): 'on' | 'off' | null => { try { const v = localStorage.getItem(AI_CHOICE_KEY); return v === 'on' || v === 'off' ? v : null; } catch { return null; } };
export const saveAiChoice = (v: 'on' | 'off'): void => { try { localStorage.setItem(AI_CHOICE_KEY, v); } catch { /* the choice just is not remembered */ } };
