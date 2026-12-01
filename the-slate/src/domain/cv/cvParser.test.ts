import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cvKind, extractCvText, type PdfJsLike } from '../../lib/cvText';
import { parseCv } from './cvParser';

const FX = join(process.cwd(), 'src/domain/cv/fixtures');
let pdfjs: PdfJsLike;
/** The whole path the app takes: a real file → its text → the proposed fields. */
async function read(name: string) {
  pdfjs ??= (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfJsLike;
  const t = await extractCvText(new Uint8Array(readFileSync(join(FX, name))), cvKind(name)!, pdfjs);
  return parseCv(t.text, { fileName: name });
}

/** What a person reading each CV would write down. */
const EXPECT: Record<string, Record<string, string>> = {
  '01-classic.pdf': { name: 'Rahul Sharma', phone: '+91 98200 12345', email: 'rahul.sharma@example.com', current_company: 'ABC Industries Ltd', designation: 'Vice President - Operations', current_location: 'Mumbai' },
  '02-sidebar.docx': { name: 'Priya Menon', phone: '98765 43210', phone2: '022 2555 0101', email: 'priya.menon@example.com', email2: 'priya.m@home.example', current_company: 'Tata Projects Limited', designation: 'Director - Procurement', current_location: 'Chennai' },
  '03-linkedin.pdf': { name: 'Karan Malhotra', phone: '+91 99999 11111', email: 'karan.malhotra@example.com', current_company: 'Godrej', designation: 'VP Sourcing', current_location: 'Mumbai' },
  '04-naukri.pdf': { name: 'Anita Desai', phone: '98765 01234', email: 'anita.desai@example.com', current_company: 'Syrma SGS Technology Ltd', designation: 'Senior Manager - Finance & Accounts', current_location: 'Chennai' },
  '05-cv-gurgaon.pdf': { name: 'Sandeep Kumar Verma', phone: '09810012345', phone2: '0124-4012345', email: 'sandeep.verma@example.org', current_company: 'Vedanta Foods Pvt Ltd', designation: 'Head of Sales', current_location: 'Gurugram' },
  '06-dubai.pdf': { name: 'Fatima Al Mansoori', phone: '+971 50 123 4567', email: 'fatima.almansoori@example.ae', current_company: 'Emirates Logistics LLC', designation: 'Chief Financial Officer', current_location: 'Dubai' },
  '07-labelled.pdf': { name: 'Vikram Singh Rathore', phone: '+91-9414012345', email: 'vikram.rathore@example.com', current_company: 'Aditya Birla Retail Limited', designation: 'Regional Business Head', current_location: 'Jaipur' },
  '08-minimal.pdf': { name: 'Meera Iyer', phone: '9000012345', email: 'meera.iyer@example.com', current_location: 'Bengaluru' },
  '10-header-contact.docx': { name: 'Nikhil Rao', phone: '+91 70000 12345', email: 'nikhil.rao@example.com', current_company: 'Zenith Fintech Pvt Ltd', designation: 'Chief Technology Officer', current_location: 'Hyderabad' },
  '11-old-doc-format.doc': { name: 'Suresh Pillai', phone: '9447012345', email: 'suresh.pillai@example.com', current_company: 'Cochin Marine Services Ltd', designation: 'General Manager - Projects', current_location: 'Kochi' },
};

describe('reading real CVs (PDF, DOCX and old DOC) end to end', () => {
  for (const [file, want] of Object.entries(EXPECT)) {
    it(file, async () => {
      const r = await read(file);
      expect(r.fields, file).toEqual(want);
      expect(r.source).toBe('cv');
    });
  }
  it('the minimal CV says what it could not find, instead of guessing', async () => {
    const r = await read('08-minimal.pdf'); expect(r.missing).toEqual(['current_company', 'designation']); expect(r.fields.designation).toBeUndefined(); expect(r.fields.current_company).toBeUndefined();
  });
  it('a job marked Present is trusted; values are not flagged as guesses', async () => {
    for (const f of ['01-classic.pdf', '02-sidebar.docx', '05-cv-gurgaon.pdf', '11-old-doc-format.doc']) expect((await read(f)).inferred, f).toEqual([]);
  });
});
