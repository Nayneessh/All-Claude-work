import { api } from '../../data/api';
import { K, useAction, useAssignments, useRecruiters } from '../../data/hooks';
import { Icon } from '../../ui/kit';

/**
 * Who is working this search. The owner hands a mandate to one of their recruiters (a limited-access profile such as SUBJECT_01) with one click, or takes it back; a recruiter sees who has it.
 * Nothing else about the mandate changes. Hidden when there is no recruiter to hand it to and nobody has it.
 */
export function RecruiterPicker({ id, readOnly }: { id: string; readOnly?: boolean }) {
  const { run, busy } = useAction(); const as = useAssignments(); const rec = useRecruiters();
  const current = as.data?.find((a) => a.mandate_id === id) ?? null; const people = rec.data ?? [];
  if (readOnly) return current ? <div className="row wrap gap-s"><span className="small muted" style={{ marginRight: 2 }}>Recruiter</span><span className="opt prio on" aria-label={`Recruiter: ${current.member_name}`}><Icon n="talent" size={13} /> {current.member_name}</span></div> : null;
  if (!people.length && !current) return null;
  const set = (memberId: string | null, name: string) => run(() => api.assignMandate(id, memberId), { success: memberId ? `Handed to ${name}` : 'Back with you', invalidate: [K.assignments] });
  return (
    <div className="row wrap gap-s" role="radiogroup" aria-label="Recruiter">
      <span className="small muted" style={{ marginRight: 2 }}>Recruiter</span>
      <button type="button" role="radio" aria-checked={!current} className={`opt prio ${!current ? 'on' : ''}`} disabled={busy} title="Keep this search with you" onClick={() => { if (current) void set(null, 'you'); }}>Me</button>
      {people.map((p) => <button key={p.user_id} type="button" role="radio" aria-checked={current?.member_id === p.user_id} className={`opt prio ${current?.member_id === p.user_id ? 'on' : ''}`} disabled={busy}
        title={current?.member_id === p.user_id ? `${p.username} has this search` : `Hand this search to ${p.username}`} onClick={() => { if (current?.member_id !== p.user_id) void set(p.user_id, p.username); }}><Icon n="talent" size={13} /> {p.username}</button>)}
    </div>
  );
}
