import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { dbClient, SB_KEY, SB_URL } from './helpers';

/**
 * A limited-access profile (like SUBJECT_01) signs in by profile name and works inside the owner's workspace:
 * it reads the dashboard and the mandates, adds to and edits the Talent Pool, runs its own Slate, and has no Settings.
 * The owner here is the dedicated test account; the profile is the test profile E2E_MEMBER.
 */
const MEMBER = process.env.E2E_MEMBER_USER ?? ''; const MEMBER_PW = process.env.E2E_MEMBER_PASSWORD ?? ''; const OWNER_UID = process.env.E2E_UID ?? '';
const T = `MEM-${Date.now().toString().slice(-6)}`; // its own marker: the other tests look their data up by prefix
const TA = 'M' + T.slice(4).replace(/\d/g, (d) => 'abcdefghij'[Number(d)]); // letters only, for person names
const today = new Date().toISOString().slice(0, 10);

async function memberClient() {
  const c = createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email: `${MEMBER.toLowerCase()}@slate-members.example.com`, password: MEMBER_PW }); if (error) throw error;
  return c;
}

test.describe.configure({ mode: 'serial' });
test('a limited-access profile: sign-in by name, only four pages, mandates read-only, Talent Pool and its own Slate fully usable', async ({ page }) => {
  expect(MEMBER && MEMBER_PW && OWNER_UID, 'E2E_MEMBER_USER, E2E_MEMBER_PASSWORD and E2E_UID are needed').toBeTruthy();
  const owner = await dbClient();
  // the owner's workspace the profile will work in
  await owner.rpc('slate_ensure_defaults');
  const mandateId = (await owner.rpc('slate_save_mandate', { p: { title: `${T} Plant Head`, company: `${T} Acme`, location: 'Pune', positions: 1, urgency: 'High' } })).data as string; expect(mandateId).toBeTruthy();
  const candId = (await owner.rpc('slate_save_candidate', { p: { name: `${TA} Asha Kapoor`, current_company: 'Foo Ltd', designation: 'Head Operations', mandate_id: mandateId } })).data as string; expect(candId).toBeTruthy();
  await owner.from('slate_tasks').insert({ title: `${T} the owner's private task`, start_date: today });

  // ---- sign in by profile name (capitals, as typed on the form)
  await page.goto('/');
  await expect(page.getByLabel('Email or profile name')).toBeVisible();
  await page.getByLabel('Email or profile name').fill(MEMBER.toUpperCase()); await page.getByLabel('Password').fill('definitely-wrong-password'); await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Profile name or password is incorrect.')).toBeVisible();
  await page.getByLabel('Password').fill(MEMBER_PW); await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeVisible();

  // ---- the menu: four pages, no SOP, no Settings; the address bar cannot reach them either
  await page.getByRole('button', { name: 'Open menu' }).click(); const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link')).toHaveCount(4);
  for (const n of ['Dashboard', 'Mandates', 'Talent Pool', 'The Slate']) await expect(nav.getByRole('link', { name: n })).toBeVisible();
  for (const n of ['Settings', 'SOP']) await expect(nav.getByRole('link', { name: n })).toHaveCount(0);
  await expect(nav).toContainText(`${MEMBER.toUpperCase()} · limited access`); await page.keyboard.press('Escape');
  for (const path of ['/settings', '/sop']) { await page.goto(path); await expect(page).toHaveURL(/\/$/); await expect(page.locator('.page-title')).toHaveText(/dashboard/i); }

  // ---- the dashboard: same numbers as the owner, nothing to change
  await expect(page.locator('.page-title')).toHaveText(/dashboard/i);
  await expect(page.getByRole('button', { name: /new mandate|delete|edit/i })).toHaveCount(0);

  // ---- mandates: visible, and not editable
  await page.goto('/mandates'); await expect(page.getByText(`${T} Plant Head`).first()).toBeVisible();
  for (const b of ['New mandate', 'Describe a mandate', 'Select']) await expect(page.getByRole('button', { name: b, exact: true }), `${b} is not offered`).toHaveCount(0);
  await page.getByText(`${T} Plant Head`).first().click(); await expect(page).toHaveURL(new RegExp(`/mandates/${mandateId}`));
  await expect(page.getByText(`${T} Plant Head`).first()).toBeVisible(); await expect(page.getByLabel('Priority: High')).toBeVisible();
  for (const b of ['Edit', 'Change status', 'Delete']) await expect(page.getByRole('button', { name: b, exact: true }), `${b} is not offered`).toHaveCount(0);
  await expect(page.getByRole('radio')).toHaveCount(0); // no priority picker
  await expect(page.getByRole('button', { name: 'Replace', exact: true })).toHaveCount(0); await expect(page.getByRole('button', { name: 'Upload', exact: true })).toHaveCount(0); // no JD upload
  await expect(page.getByRole('button', { name: 'Add candidate' })).toBeVisible(); // adding people is Talent Pool work
  await expect(page.getByRole('row').filter({ hasText: `${TA} Asha Kapoor` })).toBeVisible(); await expect(page.getByLabel(/^Remove .* from this mandate/)).toHaveCount(0);
  await page.getByRole('tab', { name: /Comments/ }).click(); await expect(page.getByPlaceholder(/Add a comment/)).toHaveCount(0);

  // ---- Talent Pool: add, edit, comment — all of it lands in the owner's workspace
  await page.goto('/talent'); await expect(page.getByText(`${TA} Asha Kapoor`).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Select', exact: true })).toHaveCount(0); await expect(page.getByRole('button', { name: 'New candidate' })).toBeVisible();
  await page.getByRole('button', { name: 'New candidate' }).click();
  await page.getByPlaceholder('Search or choose a mandate…').click(); await page.getByRole('dialog').getByRole('option', { name: new RegExp(`${T} Plant Head`) }).click();
  await page.getByLabel('Candidate name').fill(`${TA} Meera Joshi`); await page.getByLabel('Current company').fill('Bar Industries'); await page.getByLabel('Current designation').fill('Plant Manager');
  await page.getByRole('button', { name: 'Confirm & add candidate' }).click();
  await expect(page.getByRole('heading', { name: `${TA} Meera Joshi` })).toBeVisible();
  const added = (await owner.from('candidates').select('id,user_id,designation').eq('name', `${TA} Meera Joshi`).single()).data!; expect(added.user_id, 'the new candidate belongs to the owner').toBe(OWNER_UID);
  await expect(page.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0); await expect(page.getByRole('button', { name: /Remove from this mandate/ })).toHaveCount(0);
  await page.getByPlaceholder('Add a comment…').fill(`${T} second call booked for Friday`); await page.getByRole('button', { name: 'Add comment' }).click();
  await expect(page.getByText(`${T} second call booked for Friday`)).toBeVisible(); await expect(page.getByLabel('Delete this comment')).toHaveCount(0);
  await expect.poll(async () => (await owner.from('comments').select('user_id,candidate_id').like('body', `${T}%`)).data?.length ?? 0).toBe(1);
  const comment = (await owner.from('comments').select('user_id,candidate_id').like('body', `${T}%`).single()).data!; expect(comment.user_id).toBe(OWNER_UID); expect(comment.candidate_id).toBe(added.id);
  await page.getByRole('button', { name: 'Edit', exact: true }).click(); await page.getByLabel('Current designation').fill('Plant Head'); await page.getByRole('button', { name: /^Save/ }).first().click();
  await expect.poll(async () => (await owner.from('candidates').select('designation').eq('id', added.id).single()).data?.designation).toBe('Plant Head');

  // ---- the Slate: their own tasks, never the owner's
  await page.goto('/slate'); await expect(page.getByLabel('Add a task')).toBeVisible(); await expect(page.getByText(`${T} the owner's private task`)).toHaveCount(0);
  await page.getByLabel('Add a task').fill(`${T} call the hiring manager`); await page.getByRole('button', { name: 'Add', exact: true }).click(); await expect(page.getByText(/^Added/).first()).toBeVisible();
  await expect(page.getByText(`${T} call the hiring manager`).first()).toBeVisible();
  expect((await owner.from('slate_tasks').select('id').like('title', `${T} call%`)).data, 'the owner never sees the profile\'s tasks').toHaveLength(0);

  // ---- and the database holds the line even for someone who skips the screens
  const m = await memberClient();
  expect((await m.from('mandates').update({ title: 'hijacked' }).eq('id', mandateId).select()).data ?? []).toHaveLength(0);
  expect((await owner.from('mandates').select('title').eq('id', mandateId).single()).data?.title).toBe(`${T} Plant Head`);
  expect((await m.rpc('slate_delete_candidate', { p_id: added.id })).error).not.toBeNull(); expect((await m.rpc('slate_save_mandate', { p: { title: 'mine now' } })).error).not.toBeNull();
  await m.from('comments').delete().eq('candidate_id', added.id); expect((await owner.from('comments').select('id').eq('candidate_id', added.id)).data).toHaveLength(1);
  expect((await m.from('audit_log').select('id').eq('user_id', OWNER_UID)).data ?? [], 'the owner\'s audit log is not readable').toHaveLength(0);
  const log = (await owner.from('audit_log').select('actor,user_id').eq('table_name', 'candidates').eq('row_id', added.id)).data ?? []; expect(log.length).toBeGreaterThan(0);
  expect(log.every((r) => r.user_id === OWNER_UID && r.actor !== OWNER_UID), 'the audit log says the profile made the change, in the owner\'s workspace').toBe(true);
  await m.from('slate_tasks').delete().like('title', `${T}%`);
});
