import { describe, expect, it } from 'vitest';
import { parseCv } from './cvParser';

/** Messier, more realistic text than the first two sets. Expected values were fixed before running. */
interface Case { name: string; text: string; want: Record<string, string>; inferred?: string[] }
const CASES: Case[] = [
  { name: 'companies without Ltd/Pvt; brackets in the title; page-number noise',
    text: 'Page 1 of 2\nSANJAY MISHRA\nAssistant Vice President (AVP) - Sales\nsanjay.mishra@example.com | Mobile +91 98765 43210\n\nWork Experience\nInfosys\nAssistant Vice President (AVP) - Sales\nFeb 2021 - Present\nTata Consultancy Services\nSenior Manager\nJan 2015 - Jan 2021',
    want: { name: 'Sanjay Mishra', email: 'sanjay.mishra@example.com', phone: '+91 98765 43210', current_company: 'Infosys', designation: 'Assistant Vice President (AVP) - Sales' } },
  { name: 'a prose summary mentions another company and a city before the real details',
    text: 'Madhavi Kulkarni\nA results-driven finance leader. Previously at Deloitte in London, now leading treasury at Mahindra Finance Limited.\nmadhavi.k@example.com\n+91 98220 11223\nPune\n\nEXPERIENCE\nGeneral Manager - Treasury\nMahindra Finance Limited, Mumbai\nAug 2019 - Present',
    want: { name: 'Madhavi Kulkarni', email: 'madhavi.k@example.com', phone: '+91 98220 11223', current_company: 'Mahindra Finance Limited', designation: 'General Manager - Treasury', current_location: 'Pune' } },
  { name: 'contact details only at the bottom of the document',
    text: 'Harish Chandra\nChief Operating Officer\n\nExperience\nCOO, Bharat Forge Limited, Pune | 2018 - Present\nPlant Head, Bharat Forge Limited | 2012 - 2018\n\nPersonal Details\nPhone: 020-27134567 / 98900 76543\nE-mail: harish.chandra@example.com\nPlace: Pune',
    want: { name: 'Harish Chandra', email: 'harish.chandra@example.com', phone: '98900 76543', phone2: '020-27134567', current_company: 'Bharat Forge Limited', designation: 'COO', current_location: 'Pune' } },
  { name: 'no job is marked Present: the most recent is used and flagged',
    text: 'Lakshmi Iyer\nlakshmi.iyer@example.com\n9444012345\nChennai\n\nExperience\nSenior Auditor, KPMG India Private Limited, Jun 2019 - Mar 2024\nAuditor, Price Waterhouse, Jun 2014 - May 2019',
    want: { name: 'Lakshmi Iyer', email: 'lakshmi.iyer@example.com', phone: '9444012345', current_company: 'KPMG India Private Limited', designation: 'Senior Auditor', current_location: 'Chennai' }, inferred: ['designation', 'current_company'] },
  { name: 'phone with an extension, and a LinkedIn URL on the same line as the e-mail',
    text: 'Bhavna Shah\nbhavna.shah@example.com  linkedin.com/in/bhavnashah  +91 79 4000 1234 ext 205\nAhmedabad\n\nExperience\nZydus Lifesciences Limited - Head of Regulatory Affairs - Oct 2020 - Present',
    want: { name: 'Bhavna Shah', email: 'bhavna.shah@example.com', phone: '+91 79 4000 1234', current_company: 'Zydus Lifesciences Limited', designation: 'Head of Regulatory Affairs', current_location: 'Ahmedabad' } },
  { name: 'three-part Indian name, all caps header with the contact on one line',
    text: 'PRAKASH CHANDRA JOSHI    M: 9425000111    E: prakash.joshi@example.com\nBhopal\n\nCAREER SUMMARY\nSince Mar 2017 : Regional Manager, State Bank of India, Bhopal',
    want: { name: 'Prakash Chandra Joshi', email: 'prakash.joshi@example.com', phone: '9425000111', current_company: 'State Bank of India', designation: 'Regional Manager', current_location: 'Bhopal' } },
  { name: 'a designation-only headline and the company only in the experience block',
    text: 'Tanya Arora\nSenior Software Engineer\ntanya.arora@example.com\n+91 98730 11122\nDelhi NCR\n\nExperience\nMicrosoft India\nSenior Software Engineer\nJul 2020 - Present',
    want: { name: 'Tanya Arora', email: 'tanya.arora@example.com', phone: '+91 98730 11122', current_company: 'Microsoft India', designation: 'Senior Software Engineer', current_location: 'Delhi' } },
];

describe('hard set: messier, more realistic CV text', () => {
  for (const c of CASES) it(c.name, () => {
    const r = parseCv(c.text); expect(r.fields).toEqual(c.want);
    if (c.inferred) expect(r.inferred.sort()).toEqual([...c.inferred].sort());
  });
});
