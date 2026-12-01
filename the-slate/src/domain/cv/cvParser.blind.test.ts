import { describe, expect, it } from 'vitest';
import { parseCv } from './cvParser';

/**
 * A second set, written AFTER the parser was tuned on the sample files and not adjusted to them: different layouts, wording and traps
 * (references with other people's numbers, ID numbers, date ranges that look like phone numbers, oldest-first job lists…).
 * `want` is what a person would write down; fields not listed must be absent.
 */
interface Case { name: string; text: string; want: Record<string, string> }
const CASES: Case[] = [
  { name: 'title prefix, slash-separated contacts, en dashes',
    text: 'Mr. Arun Kumar\nContact: arun.kumar@example.com / +91-98111 22233\nPune, Maharashtra\n\nPROFESSIONAL EXPERIENCE\nLarsen & Toubro Limited, Mumbai\nSr. Manager – Projects\nJune 2018 – Present\nHandled EPC contracts.\n\nEDUCATION\nB.E. Civil, 2008 - 2012',
    want: { name: 'Arun Kumar', email: 'arun.kumar@example.com', phone: '+91-98111 22233', current_company: 'Larsen & Toubro Limited', designation: 'Sr. Manager – Projects', current_location: 'Pune' } },
  { name: 'initials in the name; Aadhaar and PAN must not become phone numbers',
    text: 'K. Ramesh Babu\nAadhaar No: 2345 6789 0123    PAN: ABCDE1234F\nMobile: 9876512345\nEmail: ramesh.babu@example.com\nHyderabad - 500081\n\nWORK EXPERIENCE\n2020 - Present  Senior Vice President, Reliance Retail Limited\n2014 - 2020  Vice President, Future Group',
    want: { name: 'K. Ramesh Babu', email: 'ramesh.babu@example.com', phone: '9876512345', current_company: 'Reliance Retail Limited', designation: 'Senior Vice President', current_location: 'Hyderabad' } },
  { name: 'references list other people (must be ignored)',
    text: 'NEHA GUPTA\nneha.gupta@example.com | +91 99887 76655\nNoida\n\nEXPERIENCE\nHead - Human Resources\nInfosys Limited\nJan 2019 - Till date\n\nREFERENCES\nMr. Rohit Jain, rohit.jain@other.example, +91 90000 11111\nMs. Sana Khan, sana@other.example, +91 91111 22222',
    want: { name: 'Neha Gupta', email: 'neha.gupta@example.com', phone: '+91 99887 76655', current_company: 'Infosys Limited', designation: 'Head - Human Resources', current_location: 'Noida' } },
  { name: 'oldest-first job list: the one marked Present is the current one, wherever it sits',
    text: 'Divya Nair\nDivya.Nair@Example.com\n9847011223\nKochi\n\nEmployment History\nSep 2009 - Aug 2014 : Executive, Federal Bank Limited\nSep 2014 - Mar 2019 : Assistant Manager, Federal Bank Limited\nApr 2019 - Present : Manager - Credit, Axis Bank Limited',
    want: { name: 'Divya Nair', email: 'divya.nair@example.com', phone: '9847011223', current_company: 'Axis Bank Limited', designation: 'Manager - Credit', current_location: 'Kochi' } },
  { name: 'landline with area code in brackets, Singapore number',
    text: 'Wei Ling Tan\nSingapore\nTel: +65 9123 4567   Office: (022) 2555 0101\nwl.tan@example.sg\n\nExperience\nRegional Director, Pacific Shipping Pte Ltd   2021 - Present',
    want: { name: 'Wei Ling Tan', email: 'wl.tan@example.sg', phone: '+65 9123 4567', phone2: '(022) 2555 0101', current_company: 'Pacific Shipping Pte Ltd', designation: 'Regional Director', current_location: 'Singapore' } },
  { name: 'education years look like phone numbers',
    text: 'Pooja Reddy\npooja.reddy@example.com\n+91 98480 12345\nBengaluru, Karnataka\n\nEXPERIENCE\nProduct Manager\nFlipkart Internet Private Limited\nMar 2020 - Present\n\nEDUCATION\nMBA 2016-2018\nB.Tech 2012-2016',
    want: { name: 'Pooja Reddy', email: 'pooja.reddy@example.com', phone: '+91 98480 12345', current_company: 'Flipkart Internet Private Limited', designation: 'Product Manager', current_location: 'Bengaluru' } },
  { name: 'labelled block with a different vocabulary',
    text: 'Candidate Name : Imran Sheikh\nPresent Designation : Zonal Sales Manager\nPresent Employer : Hindustan Unilever Limited\nPresent Location : Ahmedabad\nMobile No. : 9825098250\nE-mail : imran.sheikh@example.com\nNotice Period : 30 days',
    want: { name: 'Imran Sheikh', email: 'imran.sheikh@example.com', phone: '9825098250', current_company: 'Hindustan Unilever Limited', designation: 'Zonal Sales Manager', current_location: 'Ahmedabad' } },
  { name: 'very short CV: only a name, an email and a number',
    text: 'Rohan Mehta\n9811198111\nrohan.mehta@example.com',
    want: { name: 'Rohan Mehta', email: 'rohan.mehta@example.com', phone: '9811198111' } },
  { name: 'no name line at all: read from the e-mail and say so',
    text: 'Mobile: 9000011111\nsunita.rao@example.com\nExperience\nAccounts Manager, Alpha Traders Pvt Ltd, Jan 2022 - Present',
    want: { name: 'Sunita Rao', email: 'sunita.rao@example.com', phone: '9000011111', current_company: 'Alpha Traders Pvt Ltd', designation: 'Accounts Manager' } },
  { name: 'two e-mails and the work e-mail listed second',
    text: 'Gaurav Bansal\nPersonal: gaurav.b@home.example\nWork: gaurav.bansal@acme.example\n+91 98100 54321\nGurgaon\nExperience\nDirector, Acme Industries Limited, 2016 - Present',
    want: { name: 'Gaurav Bansal', email: 'gaurav.b@home.example', email2: 'gaurav.bansal@acme.example', phone: '+91 98100 54321', current_company: 'Acme Industries Limited', designation: 'Director', current_location: 'Gurugram' } },
];

describe('blind set: CVs the parser was not tuned on', () => {
  for (const c of CASES) it(c.name, () => { expect(parseCv(c.text).fields).toEqual(c.want); });
  it('a name made from the e-mail is flagged for review', () => { const r = parseCv(CASES[8].text); expect(r.inferred).toContain('name'); expect(r.ambiguous.name).toMatch(/e-mail/); });
  it('more than two numbers is reported, not silently dropped', () => {
    const r = parseCv('Asha Verma\n+91 98000 00001, +91 98000 00002, +91 98000 00003\nasha@example.com'); expect(r.fields.phone2).toBeTruthy(); expect(r.ambiguous.phone).toMatch(/3 phone numbers/);
  });
  it('an empty or meaningless text proposes nothing', () => { for (const t of ['', '   \n\n', 'lorem ipsum dolor sit amet']) { const r = parseCv(t); expect(r.fields).toEqual({}); expect(r.missing).toContain('name'); } });
});
