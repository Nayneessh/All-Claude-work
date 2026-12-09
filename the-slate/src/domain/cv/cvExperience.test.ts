import { describe, expect, it } from 'vitest';
import { parseCv } from './cvParser';
import { currentJob, monthIndex, readJobs } from './experience';
import { companyScore, titleScore } from './experience';
import { citiesIn, placeOf } from './places';
import { CASES } from './cvExperience.cases';

/**
 * Layouts taken from real executive CVs (LinkedIn exports, Naukri, hand-made Word and PDF files), re-written with invented people and
 * invented details. `want` is what a person reading the CV writes down for the CURRENT job; a field not listed must be empty.
 */
describe('the experience reader on layouts from real CVs', () => {
  for (const c of CASES) it(c.name, () => {
    const r = parseCv(c.text); const got = { designation: r.fields.designation, current_company: r.fields.current_company, current_location: r.fields.current_location };
    expect(Object.fromEntries(Object.entries(got).filter(([, v]) => v !== undefined))).toEqual(c.want);
    if (c.flagged) expect(r.inferred.sort()).toEqual([...c.flagged].sort()); else expect(r.inferred, 'nothing was guessed').toEqual([]);
  });
});

describe('the pieces', () => {
  it('dates: months, apostrophe years, full dates, "Present"', () => {
    expect(monthIndex('Mar 2026')).toBe(2026 * 12 + 2); expect(monthIndex("Nov’18")).toBe(2018 * 12 + 10); expect(monthIndex('29/12/2017')).toBe(2017 * 12 + 11); expect(monthIndex('2015')).toBe(2015 * 12); expect(monthIndex('2015', true)).toBe(2015 * 12 + 11);
  });
  it('finds the jobs and says which is current', () => {
    const lines = ['Experience', 'Head of Sales, Vedanta Foods Pvt Ltd, Gurugram', 'Jan 2021 – Present', 'Manager, Acme Ltd', 'Jun 2015 – Dec 2020'];
    const jobs = readJobs(lines); expect(jobs).toHaveLength(2); expect(currentJob(jobs)!.job).toMatchObject({ title: 'Head of Sales', company: 'Vedanta Foods Pvt Ltd', location: 'Gurugram' });
  });
  it('titles and companies are told apart', () => {
    expect(titleScore('Senior Manager, Head of Inverter Engineering')).toBeGreaterThan(0.7); expect(titleScore('Principal Global Services')).toBeLessThan(0.5); expect(titleScore('Magna Powertrain')).toBe(0);
    expect(companyScore('Principal Global Services')).toBeGreaterThan(0.6); expect(companyScore('Wipro Technologies')).toBeGreaterThan(0.8); expect(companyScore('Senior Manager')).toBeLessThan(0.3); expect(companyScore('Electrical Engineering')).toBeLessThan(0.4); expect(companyScore('Enterprise Data Services')).toBeLessThan(0.4);
  });
  it('places: a city, a city with its state or country, a list of preferences, a company that ends in a country', () => {
    expect(placeOf('Chennai: 603103')?.value).toBe('Chennai'); expect(placeOf('Mumbai, Maharashtra, India')?.value).toBe('Mumbai'); expect(placeOf('Cincinnati, Ohio, United States')?.value).toBe('Cincinnati, Ohio, United States'); expect(placeOf('Austin, TX')?.value).toBe('Austin, TX');
    expect(placeOf('Mumbai / Pune / Hyderabad')).toBeNull(); expect(placeOf('Valeo India')).toBeNull(); expect(placeOf('Delhi NCR')?.value).toBe('Delhi'); expect(placeOf('Head of Sales')).toBeNull(); expect(placeOf('in Chennai')?.value).toBe('Chennai');
    expect(citiesIn('Bombay and Madras')).toEqual(['Mumbai', 'Chennai']);
  });
});

describe('what must NOT be mistaken for the current job, company or place', () => {
  const fields = (t: string) => { const r = parseCv(t); return { d: r.fields.designation, c: r.fields.current_company, l: r.fields.current_location }; };
  it('a CV with only education and skills gives no company and no title', () => {
    expect(fields('Asha Verma\nasha.verma@example.com | +91 98100 11122 | Pune\nEDUCATION\nB.Tech, Computer Science | 2012 - 2016\nMBA, Symbiosis | 2018 - 2020\nSKILLS\nProject Management, Stakeholder Management, Excel')).toEqual({ d: undefined, c: undefined, l: 'Pune' });
  });
  it('a degree in progress or a course "to Present" is not a job; neither is a project line', () => {
    const t = 'Manoj Das\nmanoj.das@example.com | +91 98300 22211 | Kolkata\nEXPERIENCE\nHead of Procurement | Emami Limited | Jan 2018 - Present\nProject: ERP roll-out (Jan 2020 - Mar 2021)\nCERTIFICATIONS\nPMP Certified - 2019 - Present\nPursuing Executive MBA, IIM Calcutta | 2024 - Present';
    expect(fields(t)).toEqual({ d: 'Head of Procurement', c: 'Emami Limited', l: 'Kolkata' });
  });
  it('a CV that names no place at all gives none — not a guess from a company, a language or a university', () => {
    const t = 'Rita Paul\nrita.paul@example.com | +91 98300 99900\nEXPERIENCE\nHead of Finance | Bangalore Electricity Supply Company Limited | Jan 2019 - Present\nEDUCATION\nMBA, Delhi School of Economics';
    expect(fields(t).l).toBeUndefined();
  });
  it('"open to relocate to Mumbai / Pune" is not where the person is', () => {
    const t = 'Dev Malhotra\ndev.malhotra@example.com | +91 98100 76543\nOpen to relocate: Mumbai / Pune / Bengaluru\nEXPERIENCE\nDirector - Sales | Havells India Limited | Jan 2019 - Present';
    expect(fields(t).l).toBeUndefined();
  });
  it('"self-employed" and "freelance" are not an employer', () => {
    expect(fields('Kiran Rao\nkiran.rao@example.com | +91 98450 11100 | Bengaluru\nEXPERIENCE\nConsultant | Self-employed | Jan 2021 - Present').c).toBeUndefined();
  });
  it('a skills line or a summary sentence with "present" does not make a job', () => {
    const t = 'Uma Shankar\numa.shankar@example.com | +91 98440 12121 | Chennai\nSUMMARY\nLeading finance transformation from 2015 to present across three countries.\nEXPERIENCE\nSenior Director - Finance | Ford India Private Limited | Mar 2020 - Present';
    expect(fields(t)).toEqual({ d: 'Senior Director - Finance', c: 'Ford India Private Limited', l: 'Chennai' });
  });
  it('lower-case brand names are still employers', () => {
    expect(fields('Neha Jain\nneha.jain@example.com | +91 98100 80801 | Bengaluru\nEXPERIENCE\nSenior Engineering Manager | eBay India | Jan 2019 - Present').c).toBe('eBay India');
  });
});
