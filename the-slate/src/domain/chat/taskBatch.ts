import { fmtTime, fromMin, type DateStr } from '../../lib/time';
import { parseQuickTask } from '../quickTask';
import { stripMarker } from '../taskList';
import type { Difficulty } from '../types';
import { effortOf, type ChatTask, type TaskLines } from './taskLines';

/**
 * A LIST OF TASKS TO LAY OUT IN A TIME WINDOW — "Put all the below tasks in The Slate. Starting from 11 AM until 7:30 PM today. Roughly give 30 mins to each task." followed by
 * one task per line ("Quick meeting with Aniket - focus"). Read by plain rules: the window, the length of each task and the day come from the introduction; each line is a
 * title with an optional effort at its end (the title may contain dashes: "Interview - Divya - CHRO office - extra focus"); the tasks are then placed one after another.
 * Nothing is saved here: the chat shows the result as a preview and saves only when the recruiter confirms.
 */
export interface TaskBatch extends TaskLines { notes: string[] }

const TRAILING_EFFORT = /^(.*\S)\s*[-–—:]\s*(extra[\s_-]*focus|focus|easy|moderate|low|light|quick|medium|normal|regular|high|heavy|deep)\s*$/i;
const CLOCK = String.raw`(\d{1,2})(?::([0-5]\d))?\s*(am|pm|a\.m\.|p\.m\.)?`;
const clockMin = (h: string, m: string | undefined, ap: string | undefined, needMark: boolean): number | null => {
  let hh = Number(h); if (hh > 23) return null; if (!ap && !m && needMark) return null; // a bare "7" is not obviously a time
  if (ap) { if (hh < 1 || hh > 12) return null; hh %= 12; if (/p/i.test(ap)) hh += 12; }
  return hh * 60 + Number(m ?? 0);
};
const MARKED = (line: string) => line.trim().replace(/\s+/g, ' ') !== stripMarker(line);
const INTRO_WORD = /\b(tasks?|slate|schedule|calendar|to-?dos?|planner|agenda)\b/i;
const MAX_TASKS = 200; const MAX_TITLE = 200;

export function readTaskBatch(text: string, today: DateStr): TaskBatch | null {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean); if (lines.length < 3) return null;
  // the items are the marked lines ("1.", "-", "•"); with no markers, everything after the first line
  let intro: string[]; let items: string[];
  const marked = lines.filter(MARKED);
  if (marked.length >= 2) { intro = lines.filter((l) => !MARKED(l)); items = marked.map(stripMarker); } else { intro = [lines[0]]; items = lines.slice(1).map(stripMarker); }
  const head = intro.join(' '); if (!head || !INTRO_WORD.test(head) || items.length < 2) return null;
  if (items.some((i) => i.length > 160)) return null; // a paragraph is not a task line

  const startM = head.match(new RegExp(String.raw`\b(?:start\w*|begin\w*|from|at)\s+(?:from\s+|at\s+)?${CLOCK}`, 'i')); const startAt = startM ? clockMin(startM[1], startM[2], startM[3], true) : null;
  const endM = head.match(new RegExp(String.raw`\b(?:until|till|by|up\s*to|end\w*(?:\s+at|\s+by)?|to)\s+${CLOCK}`, 'i')); const endAt = endM ? clockMin(endM[1], endM[2], endM[3], true) : null;
  const dur = readLength(head); const day = readDay(head, today);
  const asks = /\b(put|add|schedule|create|log|enter|place|plan|lay|fit|slot|block)\b/i.test(head);
  if (startAt === null && dur === null && !asks) return null; // a list with an introduction that does not ask for anything is not a request
  if (startAt === null) return null; // placing tasks one after another needs a start time; without one the plain task-line reader handles it

  const each = dur ?? 30; const tasks: ChatTask[] = []; const skipped: TaskBatch['skipped'] = []; const notes: string[] = [];
  let at = startAt; let n = 0;
  for (const raw of items) {
    if (n >= MAX_TASKS) { skipped.push({ line: raw, why: `over the ${MAX_TASKS}-task limit for one message` }); continue; }
    // the effort is the last word after a dash, with or without spaces ("Quick connect Nelson & Dinesh- focus"); anything before it, dashes included, is the title
    const m = raw.match(TRAILING_EFFORT); const last = m ? effortOf(m[2]) : null; const title = (last ? m![1] : raw).replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE);
    if (!/[\p{L}\p{N}]/u.test(title)) { skipped.push({ line: raw, why: 'no task name' }); continue; }
    if (at >= 1440) { skipped.push({ line: raw, why: 'does not fit in the day' }); continue; }
    tasks.push({ title, start_date: day, due_time: fromMin(at), repeat: 'once', rec_days: null, est_minutes: each, reminder_time: null, difficulty: (last as Difficulty | null) ?? null, category: null, newCategory: false, notes: null, line: raw });
    at += each; n++;
  }
  if (!tasks.length) return null;
  const finish = startAt + tasks.length * each; const when = day === today ? 'today' : day;
  notes.push(`${tasks.length} task${tasks.length === 1 ? '' : 's'} laid out one after another, ${fmtTime(fromMin(startAt))} to ${fmtTime(fromMin(Math.min(finish, 1439)))} ${when}, ${each} min each${dur === null ? ' (30 is the default; say “45 mins each” to change it)' : ''}.`);
  if (endAt !== null && finish > endAt) notes.push(`They need until ${fmtTime(fromMin(Math.min(finish, 1439)))}, which is past your ${fmtTime(fromMin(endAt))} end. Give each less time, or tell me which tasks to leave out.`);
  else if (endAt !== null && endAt - finish >= each) notes.push(`That leaves ${endAt - finish} minutes free before ${fmtTime(fromMin(endAt))}.`);
  const noEffort = tasks.filter((t) => !t.difficulty).length; if (noEffort) notes.push(`${noEffort} task${noEffort === 1 ? ' has' : 's have'} no effort written, so ${noEffort === 1 ? 'it' : 'they'} will be saved as Moderate.`);
  return { tasks, skipped, explicit: true, notes };
}

/** "30 mins to each task", "each task 45 minutes", "half an hour each", "an hour per task" → minutes. */
function readLength(head: string): number | null {
  if (/\bhalf\s+an?\s+hour\b/i.test(head) && /\b(each|every|per)\b/i.test(head)) return 30;
  if (/\b(an?|one|1)\s+hour\b[^.]{0,20}\b(each|every|per)\b|\b(each|every|per)\b[^.]{0,20}\b(an?|one|1)\s+hour\b/i.test(head)) return 60;
  const m = head.match(/(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)\b[^.]{0,24}\b(?:each|every|per)\b|\b(?:each|every|per)\b[^.]{0,24}?(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)\b/i);
  if (!m) return null; const v = parseFloat(m[1] ?? m[3]); const u = (m[2] ?? m[4]).toLowerCase(); const min = /^h/.test(u) ? v * 60 : v;
  return min >= 5 && min <= 480 ? Math.round(min) : null;
}
function readDay(head: string, today: DateStr): DateStr {
  const w = head.match(/\b(today|tomorrow|day after tomorrow|(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?)\b/i)?.[1]; if (!w || /^today$/i.test(w)) return today;
  const q = parseQuickTask(`x ${/^(tomorrow|day after tomorrow)$/i.test(w) ? w : `on ${w}`}`, today); return q.title === 'x' ? q.start_date : today;
}
