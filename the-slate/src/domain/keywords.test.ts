import { describe, it, expect } from 'vitest';
import { booleanString, employersIn, idOf, keywordList, suggestKeywords, titleVariants } from './keywords';
import { JD_POWER } from './scoring/fixtures.power';

const texts = (l: { text: string }[]) => l.map((k) => k.text);
const lower = (l: { text: string }[]) => l.map((k) => k.text.toLowerCase());
const has = (l: { text: string }[], w: string) => lower(l).some((x) => x === w.toLowerCase());

describe('title variants: the role as titled and the other ways it is titled', () => {
  it('"Engineering Head - Data Centre": the role without its qualifier, the level spelled other ways, the chief title, the neighbours', () => {
    const v = titleVariants('Engineering Head - Data Centre'); expect(v[0]).toBe('Engineering Head - Data Centre');
    for (const want of ['Engineering Head', 'Head of Engineering', 'Head Engineering', 'VP Engineering', 'Director Engineering', 'Chief Engineer']) expect(v, want).toContain(want);
  });
  it('the field the job is named after becomes titles too ("Head of Power Electronics")', () => {
    const v = titleVariants('Engineering Head - Data Centre', { fields: ['Power electronics'] }); expect(v).toContain('Head Power Electronics'); expect(v).toContain('Head of Power Electronics');
  });
  it('VP Procurement, officer titles and Senior titles', () => {
    const v = titleVariants('VP Procurement'); expect(v[0]).toBe('VP Procurement'); expect(v).toContain('Vice President Procurement'); expect(v).toContain('Head Procurement'); expect(v).toContain('Director Procurement'); expect(v).toContain('CPO');
    expect(titleVariants('CFO')).toEqual(expect.arrayContaining(['CFO', 'Chief Financial Officer', 'Finance Head'])); expect(titleVariants('Senior Data Engineer')).toEqual(['Senior Data Engineer', 'Sr Data Engineer', 'Data Engineer']);
  });
  it('a bare level ("Vice President", "Head") is never offered as a title; a plain title is left alone', () => { expect(titleVariants('Vice President - Procurement')).not.toContain('Vice President'); expect(titleVariants('Software Engineer')).toEqual(['Software Engineer']); });
});

describe('an engineering job description gives the field, the standards and the tools — not the company, not filler', () => {
  const s = suggestKeywords({ title: 'Engineering Head - Data Centre', location: 'Bangalore, Chennai', company: 'Voltaris', jdText: JD_POWER });
  it('titles carry the mandate title, its variants and the JD heading', () => {
    expect(s.titles[0].text).toBe('Engineering Head - Data Centre'); expect(has(s.titles, 'Engineering Head')).toBe(true); expect(has(s.titles, 'Head of Engineering')).toBe(true); expect(has(s.titles, 'Chief Engineer')).toBe(true);
    expect(lower(s.titles).some((t) => t.includes('power electronics'))).toBe(true);
  });
  it('skills: the field first, then what the JD asks for', () => {
    expect(s.skills[0].text).toBe('Power electronics'); expect(s.skills[0].field).toBe(true);
    for (const want of ['EMC', 'Rectifier', 'UPS', 'PFC', 'Wide bandgap', 'IEC 62368']) expect(has(s.skills, want), want).toBe(true);
    expect(lower(s.skills).some((x) => x.includes('magnetics'))).toBe(true);
  });
  it('sectors: data centre first; degrees and disciplines under Education', () => { expect(has(s.industries, 'Data centre')).toBe(true); expect(has(s.degrees, 'M.Tech')).toBe(true); expect(has(s.degrees, 'Electrical engineering')).toBe(true); });
  it('never the hiring company, generic filler or fragments', () => {
    const all = lower([...s.skills, ...s.industries, ...s.titles]); for (const bad of ['voltaris', 'approach', 'validation', 'power', 'architecture', 'marketing', 'whatsapp', 'engineering', 'manufacturing']) expect(all, bad).not.toContain(bad);
    expect(s.skills.every((k) => k.text.split(' ').length <= 4)).toBe(true);
  });
  it('a keyword carries its other wordings, and the Boolean string searches them together', () => {
    expect(s.industries.find((k) => /data centre/i.test(k.text))!.alts).toEqual(expect.arrayContaining(['Data center'])); const b = booleanString(s);
    expect(b).toMatch(/"Data centre" OR "Data center"/); expect(b).toMatch(/"Power electronics" OR "Power electronic"/); expect(b).toMatch(/\) AND \(/); expect((b.match(/\(/g) ?? []).length).toBe((b.match(/\)/g) ?? []).length);
  });
  it('places: the mandate’s location in its modern spelling', () => { expect(texts(s.places)).toEqual(['Bengaluru', 'Chennai']); });
});

describe('other fields give sensible keywords too', () => {
  const PROC = `Vice President - Procurement\nAbout us\nAcme Motors is a leading Indian automotive manufacturer.\nKey responsibilities\nLead strategic sourcing and category management for direct materials across 3 plants.\nOwn supplier development, negotiation of long-term agreements and cost-down programmes.\nDrive SAP S/4HANA based purchasing and spend analytics.\nRequirements\n18+ years of experience in procurement, of which 5 years as a function head.\nMust have experience in the automotive or auto-component industry.\nB.E./B.Tech in Mechanical Engineering; MBA preferred.\nGood to have: exposure to Lean Six Sigma.`;
  const DATA = `Senior Data Engineer\nLocation: Bengaluru (Hybrid)\nWhat you'll do\n- Design and maintain scalable data pipelines using Spark, Kafka and Airflow\n- Build the data lake on AWS (S3, Glue, Redshift) and own data quality\n- Partner with analysts to deliver dashboards in Tableau or Power BI\nWhat you bring\n- 6-9 years of experience in data engineering\n- Strong SQL and Python; experience with dbt is a plus\n- Experience in fintech or banking is preferred\nBenefits\nHealth insurance, flexible hours, learning budget.`;
  it('procurement', () => {
    const s = suggestKeywords({ title: 'VP Procurement', location: 'Pune', company: 'Acme Motors', jdText: PROC });
    for (const want of ['Strategic sourcing', 'Category management', 'Supplier development', 'SAP']) expect(has(s.skills, want), want).toBe(true);
    expect(has(s.industries, 'Automotive')).toBe(true); expect(has(s.skills, 'Mechanical engineering')).toBe(false); expect(has(s.degrees, 'Mechanical engineering')).toBe(true); expect(has(s.skills, 'Costing')).toBe(false); expect(has(s.skills, 'Analytics')).toBe(false);
  });
  it('data engineering: the tools named in lists are keywords of their own', () => {
    const s = suggestKeywords({ title: 'Senior Data Engineer', location: 'Bengaluru', company: 'FinCo', jdText: DATA });
    for (const want of ['Kafka', 'Airflow', 'Tableau', 'Redshift', 'Power BI', 'SQL', 'Python', 'AWS']) expect(has(s.skills, want) || has(s.industries, want), want).toBe(true);
    expect(has(s.skills, 'BI')).toBe(false); expect(has(s.skills, 'Pipeline')).toBe(false); expect(lower(s.skills).join(' ')).not.toMatch(/insurance|learning/);
  });
  it('a CFO mandate', () => {
    const s = suggestKeywords({ title: 'CFO', location: 'Mumbai', jdText: 'The CFO will lead financial planning and analysis, treasury, investor relations and fundraising for a listed consumer goods group.\nMust be a qualified Chartered Accountant (CA) with 20+ years of experience in FMCG.\nExperience with IFRS, Ind AS, M&A integration and ESOP structuring is essential. Mumbai based.' });
    for (const want of ['IFRS', 'Treasury', 'Investor relations', 'Fundraising']) expect(has(s.skills, want), want).toBe(true); expect(has(s.skills, 'CFO')).toBe(false);
  });
});

describe('comments and criteria move the suggestions', () => {
  const base = { title: 'VP Procurement', location: 'Pune', company: 'Acme Motors', jdText: 'Vice President - Procurement\nRequirements\nExperience in strategic sourcing and category management in the automotive industry.' };
  it('a comment that names companies, a place and a skill adds them; "UPS" is a skill, not a company', () => {
    const s = suggestKeywords({ ...base, comments: ['HM wants people from Tata Motors, Mahindra and Ford. Also open to Chennai. Must have S&OP exposure and UPS experience.'] });
    expect(texts(s.employers)).toEqual(expect.arrayContaining(['Tata Motors', 'Mahindra', 'Ford'])); expect(texts(s.employers)).not.toContain('UPS'); expect(texts(s.places)).toEqual(expect.arrayContaining(['Pune', 'Chennai']));
    expect(has(s.skills, 'UPS')).toBe(true); expect(lower(s.skills).join('|')).toMatch(/s&op|sales and operations/);
  });
  it('"avoid …" goes to the avoid list, never to the keywords', () => {
    const s = suggestKeywords({ ...base, comments: ['Avoid candidates from Ford and from IT services. Not from Mumbai.'] });
    expect(texts(s.avoid)).toEqual(expect.arrayContaining(['Ford'])); expect(texts(s.employers)).not.toContain('Ford'); expect(texts(s.places)).toEqual(['Pune']);
  });
  it('"not mandatory" is a plus, "must" is essential; recruiter shorthand and chat words are not keywords', () => {
    const s = suggestKeywords({ ...base, comments: ['Must have SAP S/4HANA. Six Sigma black belt not mandatory.', 'HM called, ASAP, CTC up to 60 LPA, TAT 3 days. Sent a WhatsApp message to the candidate.'] });
    expect(s.skills.find((k) => /sap/i.test(k.text))?.strength).toBe('must'); const sx = s.skills.find((k) => /six sigma/i.test(k.text)); if (sx) expect(sx.strength).toBe('nice');
    expect(lower(s.skills).join(' ')).not.toMatch(/whatsapp|\basap\b|\bctc\b|\btat\b|\blpa\b/);
  });
  it('the hiring manager’s criteria are carried with their importance', () => {
    const s = suggestKeywords({ ...base, criteria: [{ text: 'Greenfield plant set-up', importance: 'must' }, { text: 'Lean Six Sigma', importance: 'nice' }] });
    expect(s.skills.find((k) => /greenfield/i.test(k.text))?.strength).toBe('must');
  });
  it('adding a comment changes the result; the same input always gives the same result', () => {
    const a = suggestKeywords({ ...base, comments: ['Open to Chennai'] }), b = suggestKeywords({ ...base, comments: ['Open to Chennai'] }); expect(a).toEqual(b); expect(texts(a.places)).toContain('Chennai'); expect(texts(suggestKeywords(base).places)).not.toContain('Chennai');
  });
});

describe('employers named in free text', () => {
  it('finds known employers inside a sentence, longest name first, and ignores ordinary capitalised words', () => { expect(employersIn('Someone From Tata Consultancy Services or Infosys would be good. Strong Leadership needed.')).toEqual(['Tata Consultancy Services', 'Infosys']); });
});

describe('the Boolean string and the plain list', () => {
  const s = suggestKeywords({ title: 'VP Procurement', location: 'Pune', company: 'Acme Motors', jdText: 'Vice President - Procurement\nRequirements\nExperience in strategic sourcing, category management and supplier development in the automotive industry.', comments: ['People from Ford or Mahindra. Avoid Bosch.'] });
  it('any title AND the field AND main skills AND sector AND place, NOT the avoided', () => {
    const b = booleanString(s); expect(b).toMatch(/^\("VP Procurement"/); expect(b).toMatch(/\) AND \(/); expect(b).toMatch(/Pune/); expect(b).toMatch(/NOT \(.*Bosch/); expect((b.match(/\(/g) ?? []).length).toBe((b.match(/\)/g) ?? []).length);
  });
  it('a keyword switched off is left out of both', () => { const off = new Set([idOf(s.titles[0])]); expect(booleanString(s, off)).not.toContain('"VP Procurement"'); expect(keywordList(s, off)).not.toContain('VP Procurement,'); });
  it('the plain list has one line per group', () => { const l = keywordList(s); expect(l).toMatch(/^Titles: /); expect(l).toMatch(/\nPlaces: Pune/); expect(l).toMatch(/\nAvoid: Bosch/); });
});
