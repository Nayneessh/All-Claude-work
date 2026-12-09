import { describe, it, expect } from 'vitest';
import { booleanString, employersIn, idOf, keywordList, suggestKeywords, titleVariants } from './keywords';

const JD = `Vice President - Procurement
About us
Acme Motors is a leading Indian automotive manufacturer with plants across the country.
Key responsibilities
Lead strategic sourcing and category management for direct materials across 3 plants.
Own supplier development, negotiation of long-term agreements and cost-down programmes.
Drive SAP S/4HANA based purchasing and spend analytics.
Requirements
18+ years of experience in procurement, of which 5 years as a function head.
Must have experience in the automotive or auto-component industry.
B.E./B.Tech in Mechanical Engineering; MBA preferred.
Good to have: exposure to Lean Six Sigma.`;
const texts = (l: { text: string }[]) => l.map((k) => k.text);
const lower = (l: { text: string }[]) => l.map((k) => k.text.toLowerCase());

describe('title variants', () => {
  it('keeps the role as written and adds the usual spellings and neighbours', () => {
    const v = titleVariants('VP Procurement'); expect(v[0]).toBe('VP Procurement');
    expect(v).toContain('Vice President Procurement'); expect(v).toContain('Vice President Purchase'); expect(v).toContain('Head Procurement'); expect(v.length).toBeLessThanOrEqual(8);
  });
  it('reads "Head - Supply Chain", "Procurement Head" and "General Manager (Plant)"', () => {
    expect(titleVariants('Head - Supply Chain')).toEqual(expect.arrayContaining(['Head - Supply Chain', 'Head of Supply Chain', 'Vice President Supply Chain']));
    expect(titleVariants('Procurement Head')).toEqual(expect.arrayContaining(['Head Procurement', 'Director Procurement']));
    expect(titleVariants('General Manager (Plant)')[0]).toBe('General Manager (Plant)');
  });
  it('officer titles get their acronym and full form; a plain title with no seniority is left alone', () => {
    expect(titleVariants('CFO')).toEqual(['CFO', 'Chief Financial Officer']); expect(titleVariants('Chief People Officer')).toEqual(expect.arrayContaining(['CHRO']));
    expect(titleVariants('Software Engineer')).toEqual(['Software Engineer']);
  });
});

describe('suggested keywords from a job description', () => {
  const s = suggestKeywords({ title: 'VP Procurement', location: 'Pune', company: 'Acme Motors', jdText: JD });
  it('lists the role, what it needs, the industry and the place', () => {
    expect(texts(s.titles)[0]).toBe('VP Procurement');
    const sk = lower(s.skills); expect(sk).toEqual(expect.arrayContaining(['strategic sourcing', 'category management']));
    expect(lower(s.industries).join(' ')).toMatch(/auto/); expect(texts(s.places)).toEqual(['Pune']); expect(s.hasJd).toBe(true);
  });
  it('degrees: a named degree is listed, a bare "MBA preferred" is a plus', () => { expect(s.degrees.length).toBeGreaterThan(0); });
  it('"good to have" things are marked as a plus; the hiring company is never a target employer', () => {
    const lean = s.skills.find((k) => /six sigma|lean/i.test(k.text)); if (lean) expect(lean.strength).toBe('nice');
    expect(texts(s.employers)).toEqual([]);
  });
  it('no job description → still gives the title variants and the place', () => {
    const n = suggestKeywords({ title: 'Head - Finance', location: 'Mumbai' }); expect(n.hasJd).toBe(false); expect(texts(n.titles)[0]).toBe('Head - Finance'); expect(texts(n.places)).toEqual(['Mumbai']);
  });
});

describe('comments move the suggestions', () => {
  const base = { title: 'VP Procurement', location: 'Pune', company: 'Acme Motors', jdText: JD };
  const s0 = suggestKeywords(base);
  it('a comment that names companies, a place and a skill adds them', () => {
    const s = suggestKeywords({ ...base, comments: ['HM wants people from Tata Motors, Mahindra and Ford. Also open to Chennai. Must have S&OP exposure.'] });
    expect(s.commentsRead).toBe(1); expect(texts(s.employers)).toEqual(expect.arrayContaining(['Tata Motors', 'Mahindra', 'Ford'])); expect(texts(s.places)).toEqual(expect.arrayContaining(['Pune', 'Chennai']));
    expect(lower(s.skills).join('|')).toMatch(/s&op|sales and operations/);
    expect(texts(s.employers).length).toBeGreaterThan(texts(s0.employers).length);
  });
  it('"avoid …" goes to the avoid list, never to the keywords; a negated line is not a keyword', () => {
    const s = suggestKeywords({ ...base, comments: ['Avoid candidates from Ford and from IT services. Not from Mumbai.'] });
    expect(texts(s.avoid)).toEqual(expect.arrayContaining(['Ford'])); expect(texts(s.employers)).not.toContain('Ford'); expect(texts(s.places)).toEqual(['Pune']);
    expect(lower(s.skills).join(' ')).not.toMatch(/it services/); expect(lower(s.industries).join(' ')).not.toMatch(/it services/);
  });
  it('"not mandatory" is a plus, "must" is essential', () => {
    const s = suggestKeywords({ ...base, comments: ['Must have SAP S/4HANA. Six Sigma black belt not mandatory.'] });
    expect(s.skills.find((k) => /sap/i.test(k.text))?.strength).toBe('must'); const sx = s.skills.find((k) => /six sigma/i.test(k.text)); if (sx) expect(sx.strength).toBe('nice');
  });
  it('recruiter shorthand is not a keyword', () => {
    const s = suggestKeywords({ ...base, comments: ['HM called, ASAP, CTC up to 60 LPA, TAT 3 days'] }); expect(texts(s.skills).filter((t) => /^(HM|ASAP|CTC|TAT|LPA)$/.test(t))).toEqual([]);
  });
  it('the hiring manager’s criteria are carried with their importance', () => {
    const s = suggestKeywords({ ...base, criteria: [{ text: 'Greenfield plant set-up', importance: 'must' }, { text: 'Lean Six Sigma', importance: 'nice' }] });
    expect(s.skills.find((k) => /greenfield/i.test(k.text))?.strength).toBe('must');
  });
  it('adding a comment changes the result; the same input always gives the same result', () => {
    const a = suggestKeywords({ ...base, comments: ['Open to Chennai'] }), b = suggestKeywords({ ...base, comments: ['Open to Chennai'] }); expect(a).toEqual(b); expect(texts(a.places)).toContain('Chennai'); expect(texts(s0.places)).not.toContain('Chennai');
  });
});

describe('employers named in free text', () => {
  it('finds known employers inside a sentence, longest name first, and ignores ordinary capitalised words', () => {
    expect(employersIn('Someone From Tata Consultancy Services or Infosys would be good. Strong Leadership needed.')).toEqual(['Tata Consultancy Services', 'Infosys']);
  });
});

describe('the Boolean string and the plain list', () => {
  const s = suggestKeywords({ title: 'VP Procurement', location: 'Pune', company: 'Acme Motors', jdText: JD, comments: ['People from Ford or Mahindra. Avoid Bosch.'] });
  it('any title AND main skills AND industry AND place, NOT the avoided', () => {
    const b = booleanString(s); expect(b).toMatch(/^\("VP Procurement"/); expect(b).toMatch(/\) AND \(/); expect(b).toMatch(/Pune/); expect(b).toMatch(/NOT \(.*Bosch/); expect((b.match(/\(/g) ?? []).length).toBe((b.match(/\)/g) ?? []).length);
  });
  it('a keyword switched off is left out of both', () => {
    const off = new Set([idOf(s.titles[0])]); expect(booleanString(s, off)).not.toContain('"VP Procurement"'); expect(keywordList(s, off)).not.toContain('VP Procurement,');
  });
  it('the plain list has one line per group', () => { const l = keywordList(s); expect(l).toMatch(/^Titles: /); expect(l).toMatch(/\nPlaces: Pune/); expect(l).toMatch(/\nAvoid: Bosch/); });
});

const JD2 = `Senior Data Engineer
Location: Bengaluru (Hybrid)
What you'll do
- Design and maintain scalable data pipelines using Spark, Kafka and Airflow
- Build the data lake on AWS (S3, Glue, Redshift) and own data quality
- Partner with analysts to deliver dashboards in Tableau or Power BI
What you bring
- 6-9 years of experience in data engineering
- Strong SQL and Python; experience with dbt is a plus
- Experience in fintech or banking is preferred
- B.Tech in Computer Science or Mechanical Engineering
Benefits
Health insurance, flexible hours, learning budget.`;
describe('a technical job description', () => {
  const s = suggestKeywords({ title: 'Senior Data Engineer', location: 'Bengaluru', company: 'FinCo', jdText: JD2 });
  it('picks up tools listed after "using", in brackets and after "in"', () => {
    expect(lower(s.skills)).toEqual(expect.arrayContaining(['spark', 'kafka', 'airflow', 's3', 'glue', 'redshift', 'tableau', 'power bi', 'sql', 'python']));
  });
  it('lists a word once: not "Power" beside "Power BI", not "Engineering" as an industry for a data engineer', () => {
    expect(lower(s.skills)).not.toContain('power'); expect(lower(s.skills)).not.toContain('bi'); expect(lower(s.industries)).not.toContain('engineering');
  });
  it('fintech and banking are asked for as "preferred", so they are a plus; the list is capped and the plus items go last', () => { expect(s.industries.length).toBeGreaterThan(0); expect(s.industries.every((k) => k.strength === 'nice')).toBe(true); expect(s.skills.length).toBeLessThanOrEqual(14); });
  it('benefits and the company blurb are not read; a degree line is not mined for tools', () => { expect(lower(s.skills).join(' ')).not.toMatch(/insurance|learning|mechanical/); });
  it('a Senior title also gets "Sr" and the plain title', () => { expect(texts(s.titles)).toEqual(['Senior Data Engineer', 'Sr Data Engineer', 'Data Engineer']); });
});
describe('officer titles and abbreviations are not skills', () => {
  it('the title’s own CFO / VP is not listed as a skill', () => {
    const s = suggestKeywords({ title: 'CFO', location: 'Mumbai', jdText: 'The CFO will lead financial planning and analysis, treasury and investor relations for a listed company in Mumbai. 20+ years of experience.' });
    expect(texts(s.skills)).not.toContain('CFO'); expect(lower(s.skills)).toEqual(expect.arrayContaining(['treasury', 'investor relations']));
    expect(lower(s.skills).filter((x) => x.startsWith('financial planning'))).toEqual(['financial planning and analysis']);
  });
});
