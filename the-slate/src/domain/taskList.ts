import type { DateStr } from '../lib/time';
import { parseQuickTask, type QuickTask } from './quickTask';

/**
 * Turns a pasted list into separate tasks. Handles lists copied from Word, Notion, Excel, e-mail, WhatsApp or a notebook:
 * bullets (- * • ▪ ◦ ☐), numbering (1.  2)  (3)), markdown / Word checkboxes ([ ] [x] ☐ ☑) are removed; empty lines and headings ("Monday's list:") are skipped.
 * Each line then goes through the same reader as the quick-add box, so "Call Rahul tomorrow 4pm" keeps its date and time, and an effort word ("easy", "moderate", "focus", "extra focus") at the start or end of the line sets the task's difficulty and points.
 */
/** \r\n, \r, \n and the Unicode line / paragraph separators that some editors put into pasted text */
const LINE_BREAK = new RegExp(`\\r\\n|\\r|\\n|[${String.fromCharCode(0x2028)}${String.fromCharCode(0x2029)}]`);
export const MAX_PASTED_TASKS = 200; export const MAX_TITLE = 200;

const BULLET = /^\s*(?:[-*•▪●◦‣⁃–—►▶➢➤]|☐|☑|☒|✓|✔|✗|✘)(?:\s+|$)/;
const BOX = /^\s*(?:\[\s*[xX✓✔]?\s*\]|\(\s*[xX✓✔]?\s*\))\s*/;
const NUMBER = /^\s*(?:\(\d{1,3}\)|\d{1,3}[.)])(?=\s|$)\s*/; // "1. "  "2) "  "(3) " — NOT "9:30" or "3.5 hours"
const LETTER = /^\s*\(?[a-zA-Z]\)(?=\s|$)\s*/; // "a) "  "(b) "

/** One line with its list marker removed (the line itself is never otherwise changed). */
export function stripMarker(line: string): string {
  let s = line.replace(/^﻿/, '');
  for (let i = 0; i < 3; i++) { const before = s; s = s.replace(BULLET, '').replace(NUMBER, '').replace(LETTER, '').replace(BOX, ''); if (s === before) break; }
  return s.replace(/\s+/g, ' ').trim();
}

export interface PlannedTask extends QuickTask { line: string; truncated?: boolean }
export interface TaskPlan { tasks: PlannedTask[]; skipped: { line: string; why: 'empty' | 'heading' | 'no title' | 'too many' }[] }

/** Splits the text into lines and reads each one. `today` anchors words like "tomorrow" and "Friday". */
export function planTasks(text: string, today: DateStr): TaskPlan {
  const tasks: PlannedTask[] = []; const skipped: TaskPlan['skipped'] = [];
  for (const raw of text.split(LINE_BREAK)) {
    const line = stripMarker(raw);
    if (!line) { if (raw.trim()) skipped.push({ line: raw.trim(), why: 'empty' }); continue; } // a lone marker, e.g. "-" or "[ ]"
    if (/:$/.test(line) && line.split(' ').length <= 8) { skipped.push({ line, why: 'heading' }); continue; } // "Tasks for Monday:"
    if (tasks.length >= MAX_PASTED_TASKS) { skipped.push({ line, why: 'too many' }); continue; }
    const q = parseQuickTask(line, today); const title = q.title.trim();
    // the reader falls back to the whole line when nothing is left after removing the date/time words — such a line has no task in it ("tomorrow 4pm")
    const scheduled = q.start_date !== today || !!q.due_time || q.repeat !== 'once' || q.est_minutes !== null || q.difficulty !== null;
    if (!title || (scheduled && title.toLowerCase().replace(/[.]+$/, '') === line.toLowerCase().replace(/[.]+$/, '') && line.split(' ').length <= 3)) { skipped.push({ line, why: 'no title' }); continue; }
    tasks.push({ ...q, title: title.slice(0, MAX_TITLE), line, truncated: title.length > MAX_TITLE });
  }
  return { tasks, skipped };
}

/** Should a paste be treated as a list? (two or more non-empty lines) */
export const looksLikeList = (text: string): boolean => text.split(LINE_BREAK).filter((l) => stripMarker(l)).length >= 2;
