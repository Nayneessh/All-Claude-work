import { useCallback, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../data/api';
import { friendlyError } from '../../lib/supabase';
import { addDays, type DateStr } from '../../lib/time';
import { useToday } from '../../data/hooks';
import { useToast } from '../../ui/Toast';
import type { TaskDone } from '../../domain/types';

export const SLATE_KEYS = [['slate']] as const;
/** Tasks (all), plus completions and per-occurrence overrides for a window that always covers today ± a generous margin. */
export function useSlateData(viewFrom?: DateStr, viewTo?: DateStr) {
  const today = useToday();
  const from = useMemo(() => { const a = addDays(today, -60); return viewFrom && viewFrom < a ? addDays(viewFrom, -7) : a; }, [today, viewFrom]);
  const to = useMemo(() => { const a = addDays(today, 90); return viewTo && viewTo > a ? addDays(viewTo, 7) : a; }, [today, viewTo]);
  const tasks = useQuery({ queryKey: ['slate', 'tasks'], queryFn: api.tasks, staleTime: 10_000 });
  const done = useQuery({ queryKey: ['slate', 'done', from, to], queryFn: () => api.done(from, to), staleTime: 10_000 });
  const ov = useQuery({ queryKey: ['slate', 'ov', from, to], queryFn: () => api.overrides(from, to), staleTime: 10_000 });
  return { today, tasks: tasks.data ?? [], done: done.data ?? [], overrides: ov.data ?? [], loading: tasks.isLoading || done.isLoading || ov.isLoading, error: tasks.error ?? done.error ?? ov.error, doneKey: ['slate', 'done', from, to] as const, ovKey: ['slate', 'ov', from, to] as const, refetch: () => { tasks.refetch(); done.refetch(); ov.refetch(); } };
}

/** One occurrence of a task as the screen shows it — what the editor needs to tick it or move it. */
export interface OccRef { originDay: DateStr; day: DateStr; start: string | null; minutes: number; done: boolean }

/**
 * Instant, concurrent ticking shared by the list, the calendar and the editor. A pending overlay shows the new state at once, so a background
 * refresh can never flip a checkbox back; a failure rolls back just that one row and says why.
 */
export function useDoneToggle(doneRaw: TaskDone[]) {
  const qc = useQueryClient(); const toast = useToast();
  const [pending, setPending] = useState<Record<string, { v: boolean; n: number }>>({}); const seq = useRef(0);
  const done = useMemo(() => {
    const keys = Object.keys(pending); if (!keys.length) return doneRaw;
    return [...doneRaw.filter((d) => !(`${d.task_id}|${d.day}` in pending)), ...keys.map((k) => { const [task_id, day] = k.split('|'); return { task_id, day, completed_at: '', undone_at: pending[k].v ? null : 'pending' }; })];
  }, [doneRaw, pending]);
  const toggle = useCallback((taskId: string, day: DateStr, value: boolean) => {
    const key = `${taskId}|${day}`; const n = ++seq.current;
    setPending((p) => ({ ...p, [key]: { v: value, n } }));
    const settle = () => setPending((p) => { if (p[key]?.n !== n) return p; const { [key]: _drop, ...rest } = p; void _drop; return rest; });
    return api.setDone(taskId, day, value).then(() => qc.invalidateQueries({ queryKey: ['slate'] })).then(settle).catch((e) => { settle(); toast.error(friendlyError(e)); });
  }, [qc, toast]);
  return { done, toggle };
}
export type ToggleDone = (taskId: string, day: DateStr, value: boolean) => unknown;

export const DIFF_COLOR: Record<string, { bg: string; bar: string }> = {
  easy: { bg: '#176A47', bar: '#3CC585' }, moderate: { bg: '#1D4E8F', bar: '#6FA8FF' }, focus: { bg: '#8A5A12', bar: '#E8A93A' }, extra_focus: { bg: '#7B1E2E', bar: '#E5604F' },
};
