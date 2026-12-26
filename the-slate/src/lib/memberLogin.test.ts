import { describe, it, expect } from 'vitest';
import { isProfileName, loginEmail, MEMBER_DOMAIN, profileNameFromEmail } from './memberLogin';

describe('limited-access profile sign-in', () => {
  it('turns a profile name into its private address, without regard to capitals or stray spaces', () => {
    expect(loginEmail('SUBJECT_01')).toBe(`subject_01@${MEMBER_DOMAIN}`);
    expect(loginEmail('  Subject_01 ')).toBe(`subject_01@${MEMBER_DOMAIN}`);
  });
  it('leaves a real e-mail address exactly as typed (only trimmed)', () => {
    expect(loginEmail(' owner@example.com ')).toBe('owner@example.com');
    expect(loginEmail('Owner@Example.com')).toBe('Owner@Example.com');
  });
  it('tells a profile name from an e-mail address, and an empty box from both', () => {
    expect(isProfileName('SUBJECT_01')).toBe(true); expect(isProfileName('a@b.co')).toBe(false); expect(isProfileName('   ')).toBe(false);
  });
  it('shows the profile name back from the private address, and nothing for an ordinary account', () => {
    expect(profileNameFromEmail(`subject_01@${MEMBER_DOMAIN}`)).toBe('SUBJECT_01');
    expect(profileNameFromEmail('owner@example.com')).toBeNull(); expect(profileNameFromEmail(null)).toBeNull(); expect(profileNameFromEmail(undefined)).toBeNull();
  });
});
