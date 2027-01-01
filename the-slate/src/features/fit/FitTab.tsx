import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../data/api';
import type { Candidate, PipelineRow } from '../../domain/types';
import { Empty, ErrorBox, Icon, Loading } from '../../ui/kit';
import { AiFitCard } from '../ai/AiCards';
import { CallRead } from '../ai/CallRead';

/** "AI read" on a candidate's profile: for every mandate they are on — one picture-first read of the CV against the job description, the call plan, and a box for what was said on the call. */
export function FitTab({ candidate, rows }: { candidate: Candidate; rows: PipelineRow[] }) {
  const cv = useQuery({ queryKey: ['cv-latest', candidate.id], queryFn: () => api.latestCv(candidate.id) });
  if (rows.length === 0) return <Empty title="Not on any mandate yet">Add the candidate to a mandate that has a job description to read the CV against it.</Empty>;
  return (
    <div className="stack">
      {!cv.isLoading && !cv.data && <div className="banner warn small">There is no CV on file for {candidate.name}. Upload one in <b>Documents</b> and the AI can read it against each job description.</div>}
      {rows.map((r) => <FitRow key={r.association_id} candidate={candidate} row={r} cvFile={cv.data ?? null} />)}
    </div>
  );
}

function FitRow({ candidate, row, cvFile }: { candidate: Candidate; row: PipelineRow; cvFile: { id: string; path: string; file_name: string } | null }) {
  const jd = useQuery({ queryKey: ['cur-jd', row.mandate_id], queryFn: () => api.currentJd(row.mandate_id) });
  const m = useQuery({ queryKey: ['mandate', row.mandate_id], queryFn: () => api.mandate(row.mandate_id) });
  const crit = useQuery({ queryKey: ['criteria', row.mandate_id], queryFn: () => api.criteria(row.mandate_id) });
  const fnd = useQuery({ queryKey: ['findings', candidate.id, row.mandate_id], queryFn: () => api.findings(candidate.id, row.mandate_id) });
  if (jd.isLoading || m.isLoading || crit.isLoading || fnd.isLoading) return <Loading />;
  if (m.error) return <ErrorBox error={m.error} retry={() => m.refetch()} />;
  const criteria = (crit.data ?? []).map((c) => ({ text: c.text, importance: c.importance })); const said = (fnd.data ?? []).filter((f) => f.answer.trim());
  return (
    <div className="card pad stack">
      <div className="row wrap"><Link to={`/mandates/${row.mandate_id}`} className="bold">{row.mandate_title}</Link><span className="gold small">{row.mandate_company}</span></div>
      {!jd.data ? <div className="small muted"><Icon n="file" size={14} /> This mandate has no job description yet. <Link to={`/mandates/${row.mandate_id}`}>Upload one</Link> to read this candidate against it.</div> : null}
      {jd.data && m.data
        ? <AiFitCard candidate={candidate} mandate={m.data} jdDoc={jd.data} cv={cvFile} criteria={criteria} findings={fnd.data ?? []} />
        : <div className="ai-card pad small muted"><b><Icon n="spark" size={15} /> AI read</b><div>Needs a job description on the mandate and a CV on file.</div></div>}
      {m.data && <CallRead candidate={candidate} mandate={m.data} jdDoc={jd.data ?? undefined} criteria={criteria} ready={!!jd.data && !!cvFile} />}
      {said.length > 0 && <details className="tiny muted"><summary>Earlier call findings ({said.length}) — still read by the AI as call notes</summary><ul className="ai-list small">{said.map((f) => <li key={f.id}><b>{f.topic}:</b> {f.answer.length > 240 ? `${f.answer.slice(0, 240)}…` : f.answer}</li>)}</ul></details>}
    </div>
  );
}
