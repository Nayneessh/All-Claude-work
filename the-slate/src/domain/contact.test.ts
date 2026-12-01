import { describe, expect, it } from 'vitest';
import { digitsOf, emailProblem, fillTemplate, firstName, isDialable, mailtoHref, phoneProblem, sameEmail, samePhone, smsHref, telHref, toInternational, whatsappHref } from './contact';

describe('turning what people type into a dialable number', () => {
  it.each([
    ['98200 12345', '+919820012345'], ['9820012345', '+919820012345'], ['09820012345', '+919820012345'], ['+91 98200 12345', '+919820012345'], ['+91-98200-12345', '+919820012345'],
    ['0091 98200 12345', '+919820012345'], ['919820012345', '+919820012345'], ['91 98200 12345', '+919820012345'], ['(98200) 12345', '+919820012345'],
    ['022 2555 0101', '+912225550101'], ['022-25550101', '+912225550101'],
  ])('India: %s → %s', (raw, e164) => { expect(toInternational(raw).e164).toBe(e164); });
  it('a mobile that merely STARTS with 91 is still a 10-digit national number', () => {
    expect(toInternational('9123456789').e164).toBe('+919123456789'); // not mistaken for "91" + 23456789
  });
  it('another country is kept when a + is typed, and the default country can be changed', () => {
    expect(toInternational('+44 7911 123456').e164).toBe('+447911123456'); expect(toInternational('+971 50 123 4567').e164).toBe('+971501234567');
    expect(toInternational('50 123 4567', '971').e164).toBe('+971501234567'); expect(toInternational('(415) 555-2671', '1').e164).toBe('+14155552671');
  });
  it('says whether the country code had to be assumed', () => {
    expect(toInternational('98200 12345').assumedCountry).toBe(true); expect(toInternational('+91 98200 12345').assumedCountry).toBe(false);
  });
  it.each(['', '   ', 'abc', '123', '+', '12345678901234567890', null, undefined])('refuses %p', (raw) => { expect(toInternational(raw as never).ok).toBe(false); expect(telHref(raw as never)).toBeNull(); });
  it('digitsOf strips everything but digits', () => { expect(digitsOf('+91 (98200)-12345')).toBe('919820012345'); expect(digitsOf(null)).toBe(''); });
  it('isDialable', () => { expect(isDialable('9820012345')).toBe(true); expect(isDialable('12')).toBe(false); });
});

describe('links that open the calling, WhatsApp, SMS and mail apps', () => {
  it('tel and sms carry only a clean international number — nothing the user typed can inject anything', () => {
    expect(telHref('+91 98200 12345')).toBe('tel:+919820012345'); expect(smsHref('98200 12345')).toBe('sms:+919820012345');
    expect(telHref('98200 12345; rm -rf /')).toBe('tel:+919820012345'); // only digits survive
    expect(telHref('javascript:alert(1)')).toBeNull();
  });
  it('WhatsApp opens the chat; the opening message is typed for you and URL-encoded', () => {
    expect(whatsappHref('+91 98200 12345')).toBe('https://wa.me/919820012345');
    expect(whatsappHref('98200 12345', '91', 'Hi Rahul, I have a role & a question?')).toBe('https://wa.me/919820012345?text=Hi%20Rahul%2C%20I%20have%20a%20role%20%26%20a%20question%3F');
    expect(whatsappHref('', '91')).toBeNull(); expect(whatsappHref('98200 12345', '91', '   ')).toBe('https://wa.me/919820012345');
  });
  it('mailto needs a plausible address', () => {
    expect(mailtoHref('a.b@work.example')).toBe('mailto:a.b@work.example'); expect(mailtoHref('a@b.co', 'Role at Infinx & more')).toBe('mailto:a@b.co?subject=Role%20at%20Infinx%20%26%20more');
    expect(mailtoHref('not an email')).toBeNull(); expect(mailtoHref('a@b.co?cc=evil@x.co')).toBeNull(); expect(mailtoHref(null)).toBeNull();
  });
});

describe('opening message', () => {
  it('first name skips titles', () => { expect(firstName('Dr. Rahul Sharma')).toBe('Rahul'); expect(firstName('priya menon')).toBe('Priya'); expect(firstName('')).toBe(''); expect(firstName('Mr')).toBe('Mr'); });
  it('fills the placeholders and leaves other text alone', () => {
    expect(fillTemplate('Hi {first_name}, this is about the {role} role.', 'Rahul Sharma')).toBe('Hi Rahul, this is about the {role} role.');
    expect(fillTemplate('Dear {name},', 'Rahul Sharma')).toBe('Dear Rahul Sharma,'); expect(fillTemplate(null, 'x')).toBe('');
  });
});

describe('recognising the same person', () => {
  it('phones match whatever the formatting or country code', () => {
    expect(samePhone('+91 98200 12345', '09820012345')).toBe(true); expect(samePhone('98200-12345', '9820012345')).toBe(true); expect(samePhone('98200 12345', '98200 12346')).toBe(false);
    expect(samePhone('12345', '12345')).toBe(false); expect(samePhone(null, '9820012345')).toBe(false);
  });
  it('emails match ignoring case and spaces', () => { expect(sameEmail(' Neha@Work.example', 'neha@work.example')).toBe(true); expect(sameEmail('a@b.co', 'c@d.co')).toBe(false); expect(sameEmail(null, 'a@b.co')).toBe(false); });
});

describe('form validation for the optional second contact', () => {
  it('empty is fine (optional); otherwise the same rules as the first', () => {
    expect(phoneProblem('')).toBeNull(); expect(phoneProblem('  ')).toBeNull(); expect(phoneProblem('+91 98200 12345')).toBeNull(); expect(phoneProblem('022-2555 0101')).toBeNull();
    expect(phoneProblem('call me')).toMatch(/digits/); expect(phoneProblem('12345')).toMatch(/7 to 15|digits/);
    expect(emailProblem('')).toBeNull(); expect(emailProblem('x@y.co')).toBeNull(); expect(emailProblem('x@y')).toMatch(/looks wrong/);
  });
});
