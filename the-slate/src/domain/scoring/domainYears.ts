import { cvLines } from '../cv/cvParser';
import { readJobs } from '../cv/experience';
import { countEntry, neighboursIn } from './match';
import { prepare } from './text';

/**
 * How many of a candidate's years were spent in the field the job is about. "22 years of experience" says little when the role asks for 15 years of power electronics: this counts only
 * the jobs whose own lines (title, company, what they did) mention the core things the JD is about. Jobs are found by their dates; overlapping jobs count once.
 * Returns null when the CV's jobs cannot be read well enough to say (no dates), so the caller can leave the number out rather than guess.
 */
export interface DomainYears { years: number; jobs: number; of: number }
export function domainYears(cvText: string, core: { phrases: string[][]; caps: string[]; window?: number; family?: number; entry?: string; label?: string }[], now: Date): DomainYears | null {
  if (!core.length) return null;
  const lines = cvLines(cvText); const jobs = readJobs(lines).filter((j) => j.start !== null); if (jobs.length < 1) return null;
  const nowIdx = now.getFullYear() * 12 + now.getMonth(); const ordered = [...jobs].sort((a, b) => a.line - b.line);
  const spans: [number, number][] = []; let hit = 0;
  ordered.forEach((j, i) => {
    // a job's lines: from just above its dates (a title often sits there) to just above the next job's dates
    const from = Math.max(0, j.line - 2); const to = i + 1 < ordered.length ? Math.max(from + 1, ordered[i + 1].line - 2) : lines.length;
    const block = prepare(lines.slice(from, to).join('\n')); const end = j.end ?? (j.current ? nowIdx : null); if (end === null || j.start === null) return;
    if (core.some((t) => countEntry(block, t) > 0 || (t.family !== undefined && neighboursIn(block, t.family, t.entry ?? t.label ?? '') >= 2))) { hit++; spans.push([j.start, Math.max(j.start, Math.min(end, nowIdx))]); }
  });
  spans.sort((a, b) => a[0] - b[0]); const merged: [number, number][] = [];
  for (const s of spans) { const last = merged[merged.length - 1]; if (last && s[0] <= last[1] + 1) last[1] = Math.max(last[1], s[1]); else merged.push([s[0], s[1]]); }
  const months = merged.reduce((n, [a, b]) => n + (b - a + 1), 0);
  return { years: Math.round((months / 12) * 10) / 10, jobs: hit, of: ordered.length };
}
