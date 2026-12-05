import type { dbClient } from './helpers';

type Db = Awaited<ReturnType<typeof dbClient>>;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/**
 * Fills the TEST account (and only it — the client is signed in as that account, so Row Level Security allows nothing else) with enough
 * real records to draw every dashboard chart: twelve mandates in every state (on track, overdue, near close, on hold, filled, cancelled), about forty
 * candidates spread over every stage, offers, joinings and rejections. It goes through the same RPCs the app uses, so the status history,
 * flow and counts are real. Idempotent: it does nothing when its mandates are already there. The suite's clean-up empties the account.
 * (This replaces the old "sample data" preview: the tests need rich data, the product no longer fakes any.)
 */
export async function seedDashboard(db: Db): Promise<void> {
  const have = await db.from('mandates').select('*', { count: 'exact', head: true }).like('title', 'SEED %');
  if ((have.count ?? 0) >= 12) return;
  await db.rpc('slate_ensure_defaults'); // the stages and lists the app creates on first sign-in (a freshly emptied account has none yet)
  const mandates = [
    { title: 'Chief Financial Officer', company: 'Seed Alpha Ltd', location: 'Mumbai', urgency: 'Critical', received_on: day(-45), started_on: day(-40), target_close: day(10) },
    { title: 'Head of Operations', company: 'Seed Alpha Ltd', location: 'Pune', urgency: 'High', received_on: day(-30), started_on: day(-28), target_close: day(-5) },
    { title: 'VP Sales', company: 'Seed Beta Corp', location: 'Delhi NCR', urgency: 'High', received_on: day(-25), started_on: day(-20), target_close: day(5) },
    { title: 'Chief Technology Officer', company: 'Seed Beta Corp', location: 'Bengaluru', urgency: 'Critical', received_on: day(-60), started_on: day(-55), target_close: day(-12) },
    { title: 'HR Business Partner', company: 'Seed Gamma Pvt', location: 'Mumbai', urgency: 'Medium', received_on: day(-15), target_close: day(30) },
    { title: 'Plant Head', company: 'Seed Gamma Pvt', location: 'Pune', urgency: 'Low', received_on: day(-10), target_close: day(45) },
    { title: 'Head of Marketing', company: 'Seed Alpha Ltd', location: 'Bengaluru', urgency: 'Medium', received_on: day(-8), target_close: day(20) },
    { title: 'Supply Chain Director', company: 'Seed Beta Corp', location: 'Mumbai', urgency: 'High', received_on: day(-5), target_close: day(25) },
    { title: 'Legal Counsel', company: 'Seed Gamma Pvt', location: 'Delhi NCR', urgency: 'Low', received_on: day(-20), status: 'on_hold' },
    { title: 'Data Platform Lead', company: 'Seed Alpha Ltd', location: 'Bengaluru', urgency: 'Medium', received_on: day(-35), status: 'on_hold' },
    { title: 'Finance Controller', company: 'Seed Beta Corp', location: 'Mumbai', urgency: 'Medium', received_on: day(-50), started_on: day(-48), status: 'closed' },
    { title: 'Brand Manager', company: 'Seed Gamma Pvt', location: 'Pune', urgency: 'Low', received_on: day(-40), status: 'cancelled' },
  ];
  const ids: string[] = [];
  for (const m of mandates) {
    const { status, ...p } = m as typeof m & { status?: string };
    const { data, error } = await db.rpc('slate_save_mandate', { p: { ...p, title: `SEED ${p.title}`, positions: 2 } }); if (error) throw error; const id = data as string; ids.push(id);
    if (status) { const now = new Date().toISOString(); const patch: Record<string, unknown> = { status, status_changed_at: now };
      if (status === 'closed') { patch.closed_at = now; patch.close_outcome = 'filled'; } else if (status === 'cancelled') { patch.closed_at = now; patch.close_outcome = 'cancelled'; }
      const u = await db.from('mandates').update(patch).eq('id', id); if (u.error) throw u.error; }
  }
  // the account's own pipeline stages (created on first sign-in)
  const { data: st, error: se } = await db.from('config_options').select('key,meta,sort_order').eq('kind', 'pipeline_stage').eq('active', true).order('sort_order'); if (se) throw se;
  const kindOf = (s: { meta: unknown }) => ((s.meta as { kind?: string } | null)?.kind ?? 'progress');
  const by = (k: string) => (st ?? []).filter((s) => kindOf(s) === k).map((s) => s.key as string);
  const progress = by('progress'); const sel = by('selected')[0]; const off = by('offered')[0]; const joined = by('joined')[0]; const rej = by('rejected')[0]; const drop = by('dropped')[0];
  const sources = ['LinkedIn', 'Referral', 'Job portal', 'Agency', 'Network']; const first = ['Aarav', 'Vivaan', 'Aditya', 'Kabir', 'Reyansh', 'Ishaan', 'Arjun', 'Rohan', 'Neha', 'Priya', 'Anika', 'Diya', 'Meera', 'Kavya', 'Tara', 'Isha'];
  const last = ['Sharma', 'Verma', 'Iyer', 'Nair', 'Reddy', 'Khanna', 'Mehta', 'Bose', 'Kapoor', 'Joshi'];
  const plan: { stage: string; reason?: string; join?: number; joinStatus?: string }[] = [];
  progress.forEach((s, i) => { plan.push({ stage: s }, { stage: s }); if (i % 2 === 0) plan.push({ stage: s }); });
  plan.push({ stage: sel }, { stage: sel }, { stage: off, join: 3, joinStatus: 'at_risk' }, { stage: off, join: 20 }, { stage: joined, join: -4 }, { stage: joined, join: -12 });
  plan.push({ stage: rej, reason: 'Salary expectation too high' }, { stage: rej, reason: 'Not a fit for the role' }, { stage: rej, reason: 'Salary expectation too high' }, { stage: drop, reason: 'Accepted another offer' }, { stage: drop, reason: 'Not interested any more' });
  for (let i = 0; i < plan.length; i++) {
    const mid = ids[i % 8]; // spread over the eight open mandates
    const { data, error } = await db.rpc('slate_save_candidate', { p: { name: `${first[i % first.length]} ${last[(i * 3) % last.length]}`, source: sources[i % sources.length], current_company: 'Seed Employer', designation: 'Senior Manager', current_location: ['Mumbai', 'Pune', 'Bengaluru', 'Delhi NCR'][i % 4], mandate_id: mid } });
    if (error) throw error; const cid = data as string; const s = plan[i];
    const r = await db.rpc('slate_set_candidate_stage', { p_candidate: cid, p_mandate: mid, p_stage: s.stage, p_reason: s.reason ?? null, p_comment: null, p_joining_date: s.join === undefined ? null : day(s.join), p_offered_ctc: null, p_joining_status: s.joinStatus ?? null });
    if (r.error) throw r.error;
  }
}
