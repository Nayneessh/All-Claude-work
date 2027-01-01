import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../data/api';
import { useAgencies, useConfig, useMandateAgencies, useMandates, usePipeline, useSettings, useToday } from '../../data/hooks';
import { withClocks, type MC } from '../../domain/analytics';
import { bucketsFor, DAY_CHART_DAYS, rangeDays, type Bucket, type DashData, type FlowEvent, type RangeKey } from '../../domain/dash';
import type { CandidateStatus } from '../../domain/types';
import { addDays, dayOf } from '../../lib/time';

export interface DashCtx {
  data: DashData; mcs: MC[]; today: string; tz: string; days: number; range: RangeKey; buckets: Bucket[]; inactivityDays: number; joiningAlertDays: number[]; stages: ReturnType<typeof useConfig>['allStages']; cfg: ReturnType<typeof useConfig>;
}
/**
 * One source for every dashboard chart: your own records, read from the database.
 */
export function useDashData(range: RangeKey, date?: string): { ctx: DashCtx | null; loading: boolean; error: unknown; refetch: () => void; realEmpty: boolean } {
  const { settings } = useSettings(); const today = useToday(); const cfg = useConfig();
  const mq = useMandates(); const pq = usePipeline(); const aq = useAgencies(); const lq = useMandateAgencies();
  const since = addDays(today, -365);
  const fq = useQuery({ queryKey: ['flow'], queryFn: api.flowRaw, staleTime: 0 });
  const act = useQuery({ queryKey: ['activity', since], queryFn: () => api.activitySummary(`${since}T00:00:00+05:30`), staleTime: 0 });
  const tz = settings.timezone;
  const data = useMemo<DashData | null>(() => {
    if (!mq.data || !pq.data || !fq.data || !act.data) return null;
    const flow: FlowEvent[] = fq.data.map((r) => ({ day: dayOf(r.changed_at, tz), from_stage: r.from_stage, to_stage: r.to_stage, to_status: r.to_status as CandidateStatus, mandate_id: r.mandate_id, candidate_id: r.candidate_id, stage_move: r.from_stage !== null && r.from_stage !== r.to_stage && r.to_status === 'active' }));
    return { mandates: mq.data, pipeline: pq.data, flow, links: lq.data ?? [], agencies: aq.data ?? [], activity: act.data.map((r) => ({ ...r, n: Number(r.n) })) };
  }, [mq.data, pq.data, fq.data, act.data, lq.data, aq.data, tz]);
  const mcs = useMemo(() => (data ? withClocks(data.mandates, { today, tz, inactivityDays: settings.inactivityDays, nearCloseDays: settings.nearCloseDays }) : []), [data, today, tz, settings.inactivityDays, settings.nearCloseDays]);
  // "Day": the numbers are for the chosen date (never a future one), the charts run per day over the fortnight that ends on it
  const asOf = range === 'day' && date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today ? date : today;
  const days = rangeDays(range); const buckets = useMemo(() => bucketsFor(asOf, range === 'day' ? DAY_CHART_DAYS : days), [asOf, days, range]);
  const error = mq.error ?? pq.error ?? fq.error ?? act.error; const loading = !data && !error;
  const ctx: DashCtx | null = data ? { data, mcs, today: asOf, tz, days, range, buckets, inactivityDays: settings.inactivityDays, joiningAlertDays: settings.joiningAlertDays, stages: cfg.allStages, cfg } : null;
  const realEmpty = !!mq.data && !!pq.data && mq.data.length === 0 && pq.data.length === 0;
  return { ctx, loading, error, realEmpty, refetch: () => { void mq.refetch(); void pq.refetch(); void fq.refetch(); void act.refetch(); } };
}
