import type { ProfileRead } from '../../domain/scoring/profile';

/** "Profile read": what kind of profile this is, how steady the career is (job changes with short stints are highlighted), and what to make of it. */
export function ProfileCard({ p }: { p: ProfileRead }) {
  const t = p.tenure; const hop = t.flag !== 'none'; const hopTitle = t.flag === 'high' ? 'Frequent job changes' : 'Several short stints';
  return (
    <section className="fit-sec prof" aria-label="Profile read"><h3>Profile read</h3>
      <div className="prof-chips">
        <span className="prof-chip" title="The kind of profile, read from the titles, the tools and the people mentioned in the CV">{p.label}</span>
        {t.dated && <span className={`prof-chip ${t.flag === 'none' ? 'ok' : t.flag === 'high' ? 'bad' : 'warn'}`}>{t.flag === 'none' ? 'Steady career' : hopTitle}</span>}
        {p.confidence === 'low' && <span className="prof-chip dim" title="The CV gives little to go on for part of this read">Tentative</span>}
      </div>
      {hop && <div className={`prof-hop ${t.flag}`} role="note"><b>{hopTitle}</b><div className="small">{t.summary}</div><div className="tiny dim">{t.ask}</div></div>}
      <ul className="fit-list small">{p.opinion.map((l, i) => <li key={i}>{l}</li>)}{!hop && <li>{p.stability}</li>}</ul>
      <details className="prof-ev"><summary className="tiny">What this is based on</summary><ul className="fit-list tiny">{p.evidence.map((e, i) => <li key={i}>{e}</li>)}</ul></details>
      <div className="tiny muted">Read from the CV by fixed rules, on this device: a first impression to check on the call, not a verdict. It does not change the score.</div>
    </section>
  );
}
