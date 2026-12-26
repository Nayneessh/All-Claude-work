/**
 * Limited-access profiles sign in with a PROFILE NAME (for example SUBJECT_01), never an e-mail address.
 * The sign-in service needs an e-mail, so the name is turned into a private, undeliverable one; the person never sees or types it.
 * The same rule is used when the profile is created (see docs/MEMBERS.md), so the two always meet.
 */
export const MEMBER_DOMAIN = 'slate-members.example.com';

/** True when what was typed is a profile name rather than an e-mail address. */
export const isProfileName = (input: string): boolean => input.trim() !== '' && !input.includes('@');

/** What to send to the sign-in service: an e-mail address is used as typed, a profile name becomes its private address. */
export function loginEmail(input: string): string {
  const v = input.trim();
  return isProfileName(v) ? `${v.toLowerCase()}@${MEMBER_DOMAIN}` : v;
}

/** The profile name shown in the app for an account signed in with a private address, or null for an ordinary account. */
export function profileNameFromEmail(email: string | null | undefined): string | null {
  const m = /^(.+)@slate-members\.example\.com$/i.exec(email ?? '');
  return m ? m[1].toUpperCase() : null;
}
