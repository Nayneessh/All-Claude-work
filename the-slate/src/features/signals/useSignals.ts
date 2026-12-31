import { useMemo } from 'react';
import { useMandates, usePipeline, useSettings, useToday } from '../../data/hooks';
import { withClocks } from '../../domain/analytics';
import { radar, type Radar } from '../../domain/signals';

/** The signals for the whole desk, from the same records every screen already loads. Nothing is stored and nothing leaves the device: this is plain arithmetic on your own data. */
export function useSignals(): { radar: Radar | null; today: string; loading: boolean } {
  const { settings } = useSettings(); const today = useToday(); const mq = useMandates(); const pq = usePipeline();
  const r = useMemo(() => {
    if (!mq.data || !pq.data) return null;
    const mcs = withClocks(mq.data, { today, tz: settings.timezone, inactivityDays: settings.inactivityDays, nearCloseDays: settings.nearCloseDays });
    return radar(mcs, pq.data, today);
  }, [mq.data, pq.data, today, settings.timezone, settings.inactivityDays, settings.nearCloseDays]);
  return { radar: r, today, loading: !r && (mq.isLoading || pq.isLoading) };
}
