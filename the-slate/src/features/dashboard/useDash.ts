import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../data/api';
import { useAgencies, useConfig, useMandateAgencies, useMandates, usePipeline, useSettings, useToday } from '../../data/hooks';
import { withClocks, type MC } from '../../domain/analytics';
import { bucketsFor, rangeDays, type Bucket, type DashData, type FlowEvent, type RangeKey } from '../../domain/dash';
import { sampleData } from '../../domain/sampleData';
import type { CandidateStatus } from '../../domain/types';
import { addDays, dayOf } from '../../lib/time';

export interface DashCtx {
  data: DashData; mcs: MC[]; today: string; tz: string; days: number; range: RangeKey; buckets: Bucket[]; inactivityDays: number; joiningAlertDays: number[]; stages: ReturnType<typeof useConfig>['allStages']; cfg: ReturnType<typeof useConfig>;
}
/**
 * One source for every dashboard chart. Real records come from the database; with `sample` on, a labelled in-memory dataset takes their place
 * (nothing is read from or written to the database for it). Both have exactly the same shape.
 */
export function useDashData(sample: boolean, range: RangeKey): { ctx: DashCtx | null; loading: boolean; error: unknown; refetch: () => void; realEmpty: boolean } {
  const { settings } = useSettings(); const today = useToday(); const cfg = useConfig();
  const mq = useMandates(); const pq = usePipeline(); const aq = useAgencies(); const lq = useMandateAgencies();
  const since = addDays(today, -365);
  const fq = useQuery({ queryKey: ['flow'], queryFn: api.flowRaw, enabled: !sample, staleTime: 0 });
  const act = useQuery({ queryKey: ['activity', since], queryFn: () => api.activitySummary(`${since}T00:00:00+05:30`), enabled: !sample, staleTime: 0 });
  const tz = settings.timezone;
  const sampled = useMemo(() => (sample && !cfg.loading ? sampleData({ today, stages: cfg.allStages, sources: cfg.labels('source'), levels: cfg.labels('hiring_level'), rejection: cfg.labels('rejection_reason'), drop: cfg.labels('drop_reason') }) : null), [sample, cfg, today]);
  const real = useMemo<DashData | null>(() => {
    if (sample || !mq.data || !pq.data || !fq.data || !act.data) return null;
    const flow: FlowEvent[] = fq.data.map((r) => ({ day: dayOf(r.changed_at, tz), from_stage: r.from_stage, to_stage: r.to_stage, to_status: r.to_status as CandidateStatus, mandate_id: r.mandate_id, candidate_id: r.candidate_id, stage_move: r.from_stage !== null && r.from_stage !== r.to_stage && r.to_status === 'active' }));
    return { mandates: mq.data, pipeline: pq.data, flow, links: lq.data ?? [], agencies: aq.data ?? [], activity: act.data.map((r) => ({ ...r, n: Number(r.n) })), sample: false };
  }, [sample, mq.data, pq.data, fq.data, act.data, lq.data, aq.data, tz]);
  const data = sample ? sampled : real;
  const mcs = useMemo(() => (data ? withClocks(data.mandates, { today, tz, inactivityDays: settings.inactivityDays, nearCloseDays: settings.nearCloseDays }) : []), [data, today, tz, settings.inactivityDays, settings.nearCloseDays]);
  const days = rangeDays(range); const buckets = useMemo(() => bucketsFor(today, days), [today, days]);
  const error = sample ? null : mq.error ?? pq.error ?? fq.error ?? act.error; const loading = sample ? !sampled : !data && !error;
  const ctx: DashCtx | null = data ? { data, mcs, today, tz, days, range, buckets, inactivityDays: settings.inactivityDays, joiningAlertDays: settings.joiningAlertDays, stages: cfg.allStages, cfg } : null;
  const realEmpty = !sample && !!mq.data && !!pq.data && mq.data.length === 0 && pq.data.length === 0;
  return { ctx, loading, error, realEmpty, refetch: () => { void mq.refetch(); void pq.refetch(); void fq.refetch(); void act.refetch(); } };
}
