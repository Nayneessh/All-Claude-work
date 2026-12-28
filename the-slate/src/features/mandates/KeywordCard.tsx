import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../data/api';
import { booleanString, idOf, isEmpty, keywordList, suggestKeywords, type Keyword, type KwGroup } from '../../domain/keywords';
import { jdStore } from '../../lib/storage';
import { Icon, Section } from '../../ui/kit';
import { useToast } from '../../ui/Toast';

const GROUPS: { key: 'titles' | 'skills' | 'industries' | 'degrees' | 'employers' | 'places' | 'avoid'; label: string; hint: string }[] = [
  { key: 'titles', label: 'Titles', hint: 'The role as titled, and other ways it is titled' },
  { key: 'skills', label: 'Skills & tools', hint: 'What the job description and your comments ask for' },
  { key: 'industries', label: 'Industries', hint: 'Sectors the job description or your comments name' },
  { key: 'employers', label: 'Companies', hint: 'Companies you named — candidates from here' },
  { key: 'places', label: 'Places', hint: 'The mandate’s location and places you mentioned' },
  { key: 'degrees', label: 'Education & certifications', hint: 'Degrees and certifications asked for' },
  { key: 'avoid', label: 'Avoid', hint: 'Things you said to avoid — left out of the search' },
];
/** The JD's text: the copy saved at upload if there is one, otherwise the file is read on this device. Viewing a page never writes anything. */
export async function jdText(doc: { id: string; path: string; file_name: string }): Promise<string | null> {
  const saved = await api.fileText('jd', doc.id); if (saved) return saved;
  try {
    const blob = await jdStore.download(doc.path); const { readText } = await import('../../lib/cvImport');
    const t = await readText(new File([blob], doc.file_name, { type: blob.type || undefined })); return t.ok ? t.text : null;
  } catch { return null; }
}
const strengthLabel = { must: 'Essential', core: '', nice: 'A plus' } as const;

/**
 * Probable search keywords for this mandate. Everything is worked out on this device from the job description, the hiring manager's extra criteria
 * and the mandate's comments, and it refreshes by itself when a JD is uploaded or a comment is added (the queries are invalidated with the page's data).
 */
export function KeywordCard({ mandateId, title, location, company, jdDoc, criteria }: {
  mandateId: string; title: string; location: string | null; company: string | null;
  jdDoc: { id: string; path: string; file_name: string } | undefined; criteria: { text: string; importance: string }[];
}) {
  const toast = useToast();
  const comments = useQuery({ queryKey: ['mandate-detail', 'kw-comments', mandateId], queryFn: () => api.comments({ mandateId }) });
  const jd = useQuery({ queryKey: ['mandate-detail', 'kw-jd', jdDoc?.id ?? 'none'], queryFn: () => (jdDoc ? jdText(jdDoc) : Promise.resolve(null)), staleTime: 5 * 60_000 });
  const [off, setOff] = useState<Set<string>>(new Set()); // keywords the recruiter switched off — new suggestions arrive switched on
  // only what is written about the mandate itself — notes on individual candidates ("sent a WhatsApp to …") are not search keywords
  const bodies = useMemo(() => (comments.data ?? []).filter((c) => !c.candidate_id).map((c) => c.body), [comments.data]);
  const critKey = criteria.map((c) => `${c.text}~${c.importance}`).join('|');
  const set = useMemo(() => suggestKeywords({ title, location, company, jdText: jd.data ?? null, comments: bodies, criteria }), // eslint-disable-line react-hooks/exhaustive-deps
    [title, location, company, jd.data, bodies, critKey]);
  const loading = (comments.isLoading || (!!jdDoc && jd.isLoading));
  const bool = booleanString(set, off); const plain = keywordList(set, off);
  const toggle = (k: Keyword) => { const id = idOf(k); const n = new Set(off); if (n.has(id)) n.delete(id); else n.add(id); setOff(n); };
  async function copy(text: string, what: string) { try { await navigator.clipboard.writeText(text); toast.ok(`${what} copied`); } catch { toast.error('Could not copy — select the text and press Ctrl+C'); } }
  const firstTitle = set.titles.find((k) => !off.has(idOf(k)));
  const source = [set.hasJd ? 'the job description' : '', criteria.length ? 'the hiring manager’s criteria' : '', set.commentsRead ? `${set.commentsRead} comment${set.commentsRead === 1 ? '' : 's'}` : ''].filter(Boolean);
  const pill = (k: Keyword, g: KwGroup | 'avoid') => {
    const on = !off.has(idOf(k)); const tone = g === 'avoid' ? 'red' : k.strength === 'must' ? 'gold' : k.strength === 'nice' ? 'nice' : '';
    return <button key={idOf(k)} type="button" className={`kw ${tone} ${on ? 'on' : 'off'}`} aria-pressed={on} onClick={() => toggle(k)}
      title={`${k.why}${strengthLabel[k.strength] && g !== 'avoid' ? ` — ${strengthLabel[k.strength].toLowerCase()}` : ''}. Click to ${on ? 'leave it out of' : 'put it back in'} the search.`}>
      {k.text}{k.from === 'comment' && g !== 'avoid' && <i className="kw-c" aria-label="from a comment" />}</button>;
  };
  return (
    <Section title="Suggested search keywords" sub={source.length ? `from ${source.join(' + ')}` : undefined}
      actions={!isEmpty(set) ? <button className="btn sm" onClick={() => copy(bool, 'Search string')} title="A Boolean string for LinkedIn, Naukri and other portals"><Icon n="copy" size={14} /> Copy search</button> : undefined}>
      {loading ? <div className="small muted"><span className="spinner" /> Reading…</div> : (
        <div className="stack-s">
          {!set.hasJd && <div className="small muted">Upload the job description and the skills and tools it asks for appear here; add comments and they are folded in as you write them.</div>}
          {GROUPS.map((g) => (set[g.key].length ? <div key={g.key} className="kw-row"><div className="kw-h" title={g.hint}>{g.label}</div><div className="kw-list">{set[g.key].map((k) => pill(k, g.key === 'avoid' ? 'avoid' : k.group))}</div></div> : null))}
          {!isEmpty(set) && <>
            <details className="kw-bool"><summary className="small muted">Boolean search string</summary><code className="kw-code">{bool || '—'}</code></details>
            <div className="row wrap">
              <button className="btn sm" onClick={() => copy(plain, 'Keywords')}><Icon n="copy" size={14} /> Copy all keywords</button>
              {firstTitle && <Link className="btn sm" to={`/talent?q=${encodeURIComponent(firstTitle.text)}`} title="Looks for this title in your own Talent Pool">Search my Talent Pool</Link>}
              {off.size > 0 && <button className="btn sm" onClick={() => setOff(new Set())}>Switch all back on</button>}
            </div>
            <div className="tiny muted">Click a keyword to leave it out. <span className="kw-key gold" /> essential · <span className="kw-key nice" /> a plus · <i className="kw-c" /> from a comment. Suggestions are worked out on this device and change as you upload the JD or add comments.</div>
          </>}
        </div>)}
    </Section>
  );
}
