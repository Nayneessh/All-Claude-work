import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../data/api';
import { useAction } from '../../data/hooks';
import { ENGINE } from '../../domain/scoring';
import type { Candidate, PipelineRow } from '../../domain/types';
import { Empty, ErrorBox, Icon, Loading } from '../../ui/kit';
import { FitBadge, FitLive } from './FitReport';
import { inputsKey, scoreCandidate } from './scoring';
import { AiFitCard } from '../ai/AiCards';

/** "Fit & screening" on a candidate's profile: for every mandate they are on — the score, the reasons, the approach, the questions to ask, what to probe. */
export function FitTab({ candidate, rows }: { candidate: Candidate; rows: PipelineRow[] }) {
  const cv = useQuery({ queryKey: ['cv-latest', candidate.id], queryFn: () => api.latestCv(candidate.id) });
  if (rows.length === 0) return <Empty title="Not on any mandate yet">Add the candidate to a mandate that has a job description to see how well the CV fits it.</Empty>;
  return (
    <div className="stack">
      {!cv.isLoading && !cv.data && <div className="banner warn small">There is no CV on file for {candidate.name}. Upload one in <b>Documents</b> and the fit will be calculated against each job description.</div>}
      {rows.map((r) => <FitRow key={r.association_id} candidate={candidate} row={r} cvId={cv.data?.id} cvFile={cv.data ?? null} hasCv={!!cv.data} />)}
    </div>
  );
}

function FitRow({ candidate, row, cvId, cvFile, hasCv }: { candidate: Candidate; row: PipelineRow; cvId?: string; cvFile: { id: string; path: string; file_name: string } | null; hasCv: boolean }) {
  const qc = useQueryClient(); const { run, busy } = useAction();
  const jd = useQuery({ queryKey: ['cur-jd', row.mandate_id], queryFn: () => api.currentJd(row.mandate_id) });
  const m = useQuery({ queryKey: ['mandate', row.mandate_id], queryFn: () => api.mandate(row.mandate_id) });
  const fit = useQuery({ queryKey: ['fit', candidate.id, row.mandate_id], queryFn: () => api.fit(candidate.id, row.mandate_id) });
  const crit = useQuery({ queryKey: ['criteria', row.mandate_id], queryFn: () => api.criteria(row.mandate_id) });
  const fnd = useQuery({ queryKey: ['findings', candidate.id, row.mandate_id], queryFn: () => api.findings(candidate.id, row.mandate_id) });
  if (jd.isLoading || fit.isLoading || m.isLoading || crit.isLoading || fnd.isLoading) return <Loading />;
  if (fit.error) return <ErrorBox error={fit.error} retry={() => fit.refetch()} />;
  const stale = !!fit.data && !!m.data && (fit.data.engine !== ENGINE || fit.data.cv_file_id !== cvId || fit.data.jd_doc_id !== jd.data?.id || fit.data.inputs_key !== inputsKey(candidate, m.data, { criteria: crit.data ?? [], findings: fnd.data ?? [] }));
  async function score() {
    const r = await run(async () => { const o = await scoreCandidate(candidate.id, row.mandate_id); if (!o.ok) throw new Error(o.message); return o; }, { success: 'Fit calculated' });
    if (r) await Promise.all([['fit'], ['scores'], ['cv-ids'], ['cv-latest'], ['cur-jd']].map((k) => qc.invalidateQueries({ queryKey: k })));
  }
  return (
    <div className="card pad stack">
      <div className="row wrap"><Link to={`/mandates/${row.mandate_id}`} className="bold">{row.mandate_title}</Link><span className="gold small">{row.mandate_company}</span>
        <span className="right"><FitBadge score={fit.data?.score} band={fit.data?.band} state={!hasCv ? 'no_cv' : undefined} /></span></div>
      {/* the two opinions side by side: the built-in score on the left, the AI deep read on the right (stacked on a narrow screen) */}
      <div className="fit-cols">
        <div className="fit-col" data-testid="col-builtin">
          <div className="fit-col-h"><b>Built-in score</b><span className="tiny muted">fixed rules, on this device</span></div>
          {!jd.data ? <div className="small muted"><Icon n="file" size={14} /> This mandate has no job description yet. <Link to={`/mandates/${row.mandate_id}`}>Upload one</Link> to score this candidate against it.</div>
            : !hasCv && !fit.data ? <div className="small muted">Upload a CV to see how it fits “{jd.data.file_name}”.</div>
            : !fit.data ? <div className="row wrap"><span className="small muted grow">Not scored against “{jd.data.file_name}” yet. The score is calculated on your device.</span><button className="btn primary" onClick={score} disabled={busy}>{busy ? <span className="spinner" /> : 'Score now'}</button></div>
            : <FitLive fit={fit.data} candidateId={candidate.id} mandateId={row.mandate_id} who={candidate.name} mandate={row.mandate_title} stale={stale} />}
        </div>
        <div className="fit-col" data-testid="col-ai">
          {jd.data && m.data ? <AiFitCard candidate={candidate} mandate={m.data} jdDoc={jd.data} cv={cvFile} criteria={(crit.data ?? []).map((c) => ({ text: c.text, importance: c.importance }))} findings={fnd.data ?? []} engineScore={fit.data?.score ?? null} />
            : <div className="ai-card pad small muted"><b><Icon n="spark" size={15} /> AI deep read</b><div>Needs a job description on the mandate and a CV on file.</div></div>}
        </div>
      </div>
    </div>
  );
}
