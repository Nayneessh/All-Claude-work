import type { Joiner } from '../../domain/analytics';
import type { Insight } from '../../domain/dash';
import { Icon, Section } from '../../ui/kit';
import { InsightCards, TipBody, TipRow, tipProps } from '../../ui/viz';
import { JoinersTable } from './Joiners';

/**
 * The first thing on the dashboard: who is about to join (left) and what stands out (right). A joining that is easy to miss sits at the top, not at the bottom of the page.
 * The numbers are the same ones the page always had — only the place changed.
 */
export function TopRow({ joiners, stageLabel, insights, onInsight, vs, joinersTitle }: {
  joiners: Joiner[]; stageLabel: (k: string) => string; insights: Insight[]; onInsight: (i: Insight) => void; vs: string; joinersTitle: string;
}) {
  return (
    <div className="viz-grid top-pair">
      <div className="c6">
        <Section title={<><Icon n="clock" /> {joinersTitle}</>} sub="next 30 days"
          actions={<span className="chip gold" tabIndex={0} aria-label={`${joiners.length} expected to join`} {...tipProps(() => <TipBody title={joinersTitle} def="Selected or offered candidates with a joining date in the next 30 days (or just passed, not yet joined)."><TipRow value={joiners.length} label="candidates" /></TipBody>)}>{joiners.length}</span>}>
          <JoinersTable rows={joiners} stageLabel={stageLabel} compact />
        </Section>
      </div>
      <div className="c6">
        <Section title={<><Icon n="spark" /> What stands out</>} sub={`plain-English findings from the numbers below · last ${vs}`}><InsightCards items={insights} onOpen={onInsight} /></Section>
      </div>
    </div>
  );
}
