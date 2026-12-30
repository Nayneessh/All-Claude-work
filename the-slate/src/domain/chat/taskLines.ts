import { fromMin, type DateStr, type TimeStr } from '../../lib/time';
import { parseQuickTask } from '../quickTask';
import { stripMarker } from '../taskList';
import type { Difficulty, Repeat } from '../types';

/**
 * TASKS TYPED INTO THE CHAT — "Task name - Time - Effort - Category", one task per line, several at once.
 * Read by plain rules (no AI, so it works offline and never guesses): each part after the name is recognised by what it is — a time or date, an effort word
 * (easy / moderate / focus / extra focus), a length ("45 min") or, if it is none of these, the category — so the order of the parts does not matter and any of them may be left out.
 * Nothing is saved here; the chat shows the result as a preview and saves only when the recruiter confirms.
 */
export interface ChatTask {
  title: string; start_date: DateStr; due_time: TimeStr | null; repeat: Repeat; rec_days: number[] | null; est_minutes: number | null; reminder_time: TimeStr | null;
  difficulty: Difficulty | null; category: string | null; /** the category is not one of the recruiter's own list: it is saved as typed */ newCategory: boolean; notes: string | null; line: string;
}
export interface TaskLines { tasks: ChatTask[]; skipped: { line: string; why: string }[]; /** the message said "add task(s)…" (not just a list that looks like tasks) */ explicit: boolean }

const SEP = /\s+[-–—]\s+|\s*\|\s*|\t+/;
const EFFORT_ONLY = /^(?:(extra[\s_-]*focus|focus|easy|moderate)(?:\s+effort)?|(low|light|quick)|(medium|normal|regular)|(high|heavy|deep))$/i;
const MAX_TASKS = 200; const MAX_TITLE = 200;

export function effortOf(part: string): Difficulty | null {
  const m = part.trim().replace(/\s+/g, ' ').match(EFFORT_ONLY); if (!m) return null;
  if (m[1]) return /extra/i.test(m[1]) ? 'extra_focus' : (m[1].toLowerCase() as Difficulty);
  return m[2] ? 'easy' : m[3] ? 'moderate' : 'focus';
}

const TIME = '(\\d{1,2})(?::([0-5]\\d))?\\s*(am|pm)?';
const RANGE = new RegExp(`^${TIME}\\s*(?:-|–|—|to|till|until)\\s*${TIME}$`, 'i');
const hm = (h: string, mi: string | undefined, ap: string | undefined): number | null => { let hh = Number(h); if (hh > 23) return null; if (ap) { if (hh < 1 || hh > 12) return null; hh %= 12; if (/p/i.test(ap)) hh += 12; } return hh * 60 + Number(mi ?? 0); };
/** "10am - 11am", "10-11am", "14:00 to 15:30": a start time and how long it lasts. */
function readRange(part: string): { start: TimeStr; minutes: number } | null {
  const m = part.trim().match(RANGE); if (!m) return null;
  const ap1 = m[3] ?? m[6]; const ap2 = m[6] ?? m[3]; // "10-11am": both are am
  if (!m[3] && !m[6] && !m[2] && !m[5]) return null; // "3 - 5" alone is not obviously a time
  const a = hm(m[1], m[2], ap1); let b = hm(m[4], m[5], ap2); if (a === null || b === null) return null;
  if (b <= a && ap2 && !m[6]) b += 12 * 60; if (b <= a) return null;
  return { start: fromMin(a), minutes: Math.min(1440, b - a) };
}

interface WhenPart { due_time: TimeStr | null; start_date: DateStr | null; repeat: Repeat; rec_days: number[] | null; est_minutes: number | null; reminder_time: TimeStr | null }
/** Is this whole part a time, a date, a repeat or a length? (Every word of it must be understood, or it is something else: the category.) */
function readWhen(part: string, today: DateStr): WhenPart | null {
  const p = part.trim().replace(/\s+/g, ' '); if (!p || p.length > 60) return null;
  const range = readRange(p); if (range) return { due_time: range.start, start_date: null, repeat: 'once', rec_days: null, est_minutes: range.minutes, reminder_time: range.start };
  const variants = [p, /^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*$/i.test(p) ? `on ${p}` : '', /^\d+(?:\.\d+)?\s*(?:hours?|hrs?|h|minutes?|mins?|m)$/i.test(p) ? `for ${p}` : ''].filter(Boolean);
  for (const v of variants) {
    const q = parseQuickTask(`x ${v}`, today);
    if (q.title !== 'x') continue;
    if (!q.due_time && q.start_date === today && q.repeat === 'once' && q.est_minutes === null && !/\btoday\b/i.test(p)) continue;
    return { due_time: q.due_time, start_date: q.start_date === today && !/\btoday\b/i.test(p) && !q.due_time && q.repeat === 'once' ? null : q.start_date, repeat: q.repeat, rec_days: q.rec_days, est_minutes: q.est_minutes, reminder_time: q.reminder_time };
  }
  return null;
}

/** The recruiter's own category that a typed word means ("calls" → "Calls", "source" → "Sourcing"), or null. */
export function matchCategory(typed: string, categories: string[]): string | null {
  const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const t = flat(typed); if (!t) return null;
  return categories.find((c) => flat(c) === t) ?? categories.find((c) => t.length >= 3 && (flat(c).startsWith(t) || t.startsWith(flat(c)) && flat(c).length >= 3)) ?? categories.find((c) => t.length >= 4 && flat(c).includes(t)) ?? null;
}

const HEAD = /^\s*(?:please\s+)?(?:(?:can|could|would)\s+you\s+)?(?:add|create|schedule|put|log|enter|set\s*up|make)\s+(?:(?:these|the\s+following|a|the|new|my|few|some)\s+)*(?:tasks?|to-?dos?|reminders?)\b(?:\s+(?:to|on|in|into)\s+(?:my\s+|the\s+)?(?:slate|calendar|task\s*list|planner|schedule))?\s*[:\-–]?\s*/i;
const HEAD2 = /^\s*(?:tasks?|to-?dos?)\s*[:\-–]\s*/i;
const HEAD3 = /^\s*(?:please\s+)?(?:add|put|schedule)\s+(?:these\s+|the\s+following\s+)?(?:to|on|in|into)\s+(?:my\s+|the\s+)?(?:slate|calendar|task\s*list|planner)\s*[:\-–]?\s*/i;

/** Reads a chat message as a list of tasks; null when the message is not asking for tasks to be added. */
export function readTaskLines(text: string, today: DateStr, categories: string[] = []): TaskLines | null {
  let body = text.trim(); if (!body) return null; let explicit = false;
  for (const re of [HEAD, HEAD2, HEAD3]) { const m = body.match(re); if (m && m[0].trim()) { body = body.slice(m[0].length); explicit = true; break; } }
  const lines = body.split(/\r?\n/).map((l) => stripMarker(l).trim()).filter(Boolean); if (!lines.length) return explicit ? { tasks: [], skipped: [], explicit } : null;
  const split = (l: string) => l.split(SEP).map((s) => s.trim()).filter(Boolean);
  if (!explicit) { // a list that merely looks like tasks: every line has name + at least two more parts, and one of them is an effort word or a time
    const looks = lines.every((l) => split(l).length >= 3) && lines.some((l) => split(l).slice(1).some((p) => effortOf(p) || readWhen(p, today)));
    if (!looks) return null;
  }
  const tasks: ChatTask[] = []; const skipped: TaskLines['skipped'] = [];
  for (const line of lines) {
    if (tasks.length >= MAX_TASKS) { skipped.push({ line, why: `over the ${MAX_TASKS}-task limit for one message` }); continue; }
    let parts = split(line);
    if (parts.length === 1) { // no separators: a sentence — "Call Rahul tomorrow at 4pm easy"
      const q = parseQuickTask(parts[0], today); if (!q.title.trim()) { skipped.push({ line, why: 'no task name' }); continue; }
      tasks.push({ title: q.title.slice(0, MAX_TITLE), start_date: q.start_date, due_time: q.due_time, repeat: q.repeat, rec_days: q.rec_days, est_minutes: q.est_minutes, reminder_time: q.reminder_time, difficulty: q.difficulty, category: null, newCategory: false, notes: null, line }); continue;
    }
    // "10am - 11am" was cut in two by the separator: put it back together
    for (let i = 1; i + 1 < parts.length; i++) { const joined = `${parts[i]} - ${parts[i + 1]}`; if (readRange(joined)) parts = [...parts.slice(0, i), joined, ...parts.slice(i + 2)]; }
    const [name, ...rest] = parts; if (!/[\p{L}\p{N}]/u.test(name) || effortOf(name) || readWhen(name, today)) { skipped.push({ line, why: 'no task name' }); continue; }
    let when: WhenPart | null = null; let difficulty: Difficulty | null = null; let category: string | null = null; let minutes: number | null = null; const extra: string[] = [];
    for (const part of rest) {
      const e = effortOf(part); if (e && !difficulty) { difficulty = e; continue; }
      const w = readWhen(part, today);
      if (w) {
        if (w.est_minutes !== null && w.due_time === null && w.start_date === null && w.repeat === 'once') { if (minutes === null) minutes = w.est_minutes; else extra.push(part); continue; } // "45 min": a length, not a time
        if (!when) { when = w; continue; }
        if (when.due_time === null && w.due_time !== null) { when = { ...when, due_time: w.due_time, reminder_time: w.reminder_time }; continue; } // "Friday" - "4pm" in two parts
        if (when.start_date === null && w.start_date !== null) { when = { ...when, start_date: w.start_date }; continue; }
        extra.push(part); continue;
      }
      if (!category && part.length <= 60) { category = part; continue; }
      extra.push(part);
    }
    const hit = category ? matchCategory(category, categories) : null;
    tasks.push({ title: name.slice(0, MAX_TITLE), start_date: when?.start_date ?? today, due_time: when?.due_time ?? null, repeat: when?.repeat ?? 'once', rec_days: when?.rec_days ?? null, est_minutes: minutes ?? when?.est_minutes ?? null,
      reminder_time: when?.reminder_time ?? null, difficulty, category: hit ?? category, newCategory: !!category && !hit && categories.length > 0, notes: extra.length ? extra.join(' · ').slice(0, 500) : null, line });
  }
  return { tasks, skipped, explicit };
}
