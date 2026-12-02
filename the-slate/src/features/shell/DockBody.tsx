import { useSettings } from '../../data/hooks';
import { DashboardView } from '../dashboard/Dashboard';
import { SlateDashboard } from '../slate/SlateDashboard';
import { useSlateData } from '../slate/useSlate';
import type { DockKind } from './DashDock';

/** What is inside the panel — loaded only when the panel is opened. */
export default function DockBody({ kind }: { kind: DockKind }) {
  if (kind === 'slate') return <SlateBody />;
  return <DashboardView mode="panel" initialTab={kind === 'candidates' ? 'candidates' : 'mandates'} />;
}
function SlateBody() {
  const { settings } = useSettings(); const d = useSlateData();
  if (d.loading) return <div className="loading"><span className="spinner" /><span>Loading…</span></div>;
  return <SlateDashboard tasks={d.tasks} overrides={d.overrides} done={d.done} today={d.today} weekStartsOn={settings.weekStartsOn} />;
}
