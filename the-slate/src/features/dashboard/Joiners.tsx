import { useNavigate } from 'react-router-dom';
import type { Joiner } from '../../domain/analytics';
import { fmtDateShort } from '../../lib/time';
import { Chip, Empty } from '../../ui/kit';
import { TipBody, TipRow, tipProps } from '../../ui/viz';

const LVL = { overdue: { tone: 'red', label: 'Date passed' }, today: { tone: 'red', label: 'Joins today' }, soon: { tone: 'amber', label: 'This week' }, upcoming: { tone: 'green', label: 'Upcoming' } } as const;
/** Candidates expected to join in the next 30 days, with an alert chip that escalates as the date approaches. */
export function JoinersTable({ rows, stageLabel, compact = false }: { rows: Joiner[]; stageLabel: (k: string) => string; /** half-width layout: the candidate's role and the mandate are stacked under the name */ compact?: boolean }) {
  const nav = useNavigate();
  if (!rows.length) return <Empty title="No joinings expected in the next 30 days">Set a joining date on an offered or selected candidate and it appears here.</Empty>;
  return (
    <div className="scroll-x"><table className="t">{compact ? <thead><tr><th>Candidate</th><th>Joining</th><th>Alert</th></tr></thead> : <thead><tr><th>Candidate</th><th>Company</th><th>Designation</th><th>Mandate</th><th>Joining</th><th>Status</th><th>Alert</th></tr></thead>}
      <tbody>{rows.map(({ row: r, daysUntil, level }) => (
        <tr key={r.association_id} className="click" tabIndex={0} onClick={() => nav(`/talent/${r.candidate_id}`)}
          {...tipProps(() => (
            <TipBody title={r.name} def={[r.designation, r.current_company].filter(Boolean).join(' at ') || undefined}>
              <TipRow value={r.mandate_title} label="mandate" />{r.mandate_company && <TipRow value={r.mandate_company} label="company" />}
              <TipRow value={fmtDateShort(r.joining_date)} label="joining date" sub={daysUntil === 0 ? 'today' : daysUntil > 0 ? `in ${daysUntil} d` : `${-daysUntil} d ago`} />
              <TipRow value={stageLabel(r.stage)} label="stage" /><TipRow value={r.status} label="status" />{r.joining_status && <TipRow value={r.joining_status.replace('_', ' ')} label="joining status" />}
              {r.source && <TipRow value={r.source} label="source" />}{r.current_location && <TipRow value={r.current_location} label="based in" />}
              <div className="tip-sub">Alert: {LVL[level].label}</div>
            </TipBody>))}>
          {compact ? <><td><b>{r.name}</b><div className="tiny muted">{[r.designation, r.current_company].filter(Boolean).join(' · ') || '—'}</div><div className="tiny">{r.mandate_title}{r.mandate_company ? <span className="muted"> · {r.mandate_company}</span> : null}</div></td>
            <td><b>{fmtDateShort(r.joining_date)}</b><div className="tiny muted">{daysUntil === 0 ? 'today' : daysUntil > 0 ? `in ${daysUntil}d` : `${-daysUntil}d ago`}</div><div className="tiny muted">{stageLabel(r.stage)}{r.joining_status ? ` · ${r.joining_status.replace('_', ' ')}` : ''}</div></td>
            <td><Chip tone={LVL[level].tone}>{LVL[level].label}</Chip></td></> : <>
          <td><b>{r.name}</b></td><td className="small">{r.mandate_company ?? '—'}</td><td className="small dim">{r.designation ?? '—'}</td><td className="small">{r.mandate_title}</td>
          <td><b>{fmtDateShort(r.joining_date)}</b> <span className="tiny muted">{daysUntil === 0 ? 'today' : daysUntil > 0 ? `in ${daysUntil}d` : `${-daysUntil}d ago`}</span></td>
          <td className="small">{stageLabel(r.stage)}{r.joining_status ? <span className="muted"> · {r.joining_status.replace('_', ' ')}</span> : ''}</td><td><Chip tone={LVL[level].tone}>{LVL[level].label}</Chip></td></>}
          </tr>))}</tbody></table></div>
  );
}
