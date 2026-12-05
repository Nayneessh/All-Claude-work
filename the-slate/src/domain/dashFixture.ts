import { addDays, diffDays, type DateStr } from '../lib/time';
import type { ActivityRow } from './analytics';
import type { DashData, FlowEvent } from './dash';
import type { Agency, CandidateStatus, ConfigOption, MandateAgency, MandateRow, PipelineRow, Urgency } from './types';

/**
 * A deterministic, rich TEST FIXTURE for the dashboard maths (funnel, trends, findings, state mix). It is imported only by unit tests —
 * it is not part of the app, nothing in the product draws from it, and it is never written anywhere.
 */
export interface FixtureOptions { today: DateStr; stages: ConfigOption[]; sources: string[]; levels: string[]; rejection: string[]; drop: string[] }

const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const LOCATIONS: [string, number][] = [['Mumbai', 28], ['Bengaluru', 20], ['Delhi NCR', 14], ['Pune', 10], ['Hyderabad', 9], ['Chennai', 7], ['Ahmedabad', 6], ['Kolkata', 4]];
const COMPANIES = ['Northwind Industries', 'Apex Capital', 'Bluepeak Pharma', 'Orchid Retail', 'Vertex Logistics', 'Silverline Energy', 'Cobalt Systems', 'Meridian Foods', 'Kestrel Auto'];
const ROLES = ['Chief Financial Officer', 'VP Sales', 'Head of Operations', 'Director HR', 'Chief Technology Officer', 'General Manager', 'VP Supply Chain', 'Head of Marketing', 'Chief Risk Officer', 'Plant Head', 'Business Head'];
const AGENCIES = ['Talent Bridge Partners', 'Crest Executive Search', 'Summit Advisory'];
const FALLBACK_STAGES = ['sourced', 'contacted', 'interested', 'discovery', 'shared', 'hmfb', 'shortlisted', 'r1', 'r2', 'r3', 'final'];
/** Days ago each *filled* mandate closed: a spread across every dashboard window (7 d, 30 d, 3 m, 6 m, 1 y). */
const CLOSED_AGO = [3, 11, 19, 27, 36, 49, 63, 80, 104, 133, 171, 214, 260];
const TOP_KEYS = ['selected', 'offered', 'joined'];

export function richDashData(o: FixtureOptions): DashData {
  const rand = rng(20261128); const pick = <T,>(xs: T[]): T => xs[Math.floor(rand() * xs.length)];
  const weighted = <T,>(xs: [T, number][]): T => { let r = rand() * xs.reduce((s, x) => s + x[1], 0); for (const [v, w] of xs) { r -= w; if (r <= 0) return v; } return xs[0][0]; };
  const between = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
  const iso = (d: DateStr, h = 9) => `${d}T${String(h).padStart(2, '0')}:00:00+05:30`;
  const prog = o.stages.filter((s) => s.active && s.meta?.kind === 'progress' && s.meta?.funnel !== false).sort((a, b) => a.sort_order - b.sort_order).map((s) => s.key);
  // The ladder every candidate climbs: progress stages, then Selected → Offered → Joined (the same keys the real funnel uses).
  const ladder = [...(prog.length >= 4 ? prog : FALLBACK_STAGES), ...TOP_KEYS]; const top = ladder.length - 1;
  const levels = o.levels.length ? o.levels : ['CXO / C-suite', 'VP / SVP', 'Director', 'Senior Manager'];
  const sources = o.sources.length ? o.sources : ['LinkedIn', 'Naukri', 'Referral', 'Agency', 'Database'];
  const rejection = o.rejection.length ? o.rejection : ['Client rejection', 'Skill mismatch', 'Compensation mismatch'];
  const drop = o.drop.length ? o.drop : ['Accepted another offer', 'Not interested', 'Notice period too long'];
  const agencies: Agency[] = AGENCIES.map((name, i) => ({ id: `sample-a-${i}`, name, kind: 'agency', contact_name: null, email: null, phone: null, notes: null, active: true }));
  const mandates: MandateRow[] = []; const pipeline: PipelineRow[] = []; const flow: FlowEvent[] = []; const links: MandateAgency[] = []; const act = new Map<string, number>();
  const bump = (day: DateStr, kind: string, n = 1) => { if (day <= o.today && day >= addDays(o.today, -364)) act.set(`${day}|${kind}`, (act.get(`${day}|${kind}`) ?? 0) + n); };
  /** Chance a candidate gets past each ladder step. The steps around the hiring manager are deliberately weak: that is the bottleneck the funnel should reveal. */
  const carry = (k: number) => (ladder[k] === 'shortlisted' || ladder[k] === 'hmfb' ? 0.62 : ladder[k] === 'selected' ? 0.8 : ladder[k] === 'offered' ? 0.72 : ladder[k] === 'joined' ? 0.65 : 0.86);
  const reachOf = () => { let r = 0; while (r < top && rand() < carry(r + 1)) r++; return r; };
  let cn = 0; let closedK = 0;

  for (let i = 0; i < 26; i++) {
    const kind: 'filled' | 'cancelled' | 'hold' | 'open' = i % 3 === 0 && closedK < CLOSED_AGO.length ? 'filled' : i === 7 ? 'cancelled' : i === 5 || i === 14 ? 'hold' : 'open'; if (kind === 'filled') closedK++;
    const closedDay: DateStr | null = kind === 'filled' ? addDays(o.today, -CLOSED_AGO[closedK - 1]) : kind === 'cancelled' ? addDays(o.today, -between(40, 90)) : null;
    const started = closedDay ? addDays(closedDay, -between(34, 70)) : addDays(o.today, -(i < 9 ? between(4, 40) : between(40, 150)));
    const received = addDays(started, -between(0, 3)); const urgency = weighted<Urgency>([['Critical', 20], ['High', 30], ['Medium', 35], ['Low', 15]]);
    const location = weighted(LOCATIONS); const company = COMPANIES[i % COMPANIES.length]; const positions = weighted([[1, 70], [2, 22], [3, 8]]);
    const idleRoll = rand(); const idle = closedDay ? 0 : idleRoll < 0.55 ? between(0, 3) : idleRoll < 0.8 ? between(4, 9) : between(10, 24); const lastAct = closedDay ?? addDays(o.today, -Math.min(idle, Math.max(0, diffDays(o.today, started))));
    const mStatus = kind === 'filled' ? 'closed' : kind === 'cancelled' ? 'cancelled' : kind === 'hold' ? 'on_hold' : 'active'; const id = `sample-m-${i}`;
    const m: MandateRow = {
      id, user_id: 'fixture', title: ROLES[i % ROLES.length], company_id: `sample-c-${i % COMPANIES.length}`, company_name: company, stakeholder: null, exp_min: null, exp_max: null, level: weighted([[levels[0], 25], [levels[1 % levels.length], 30], [levels[2 % levels.length], 30], [levels[3 % levels.length], 15]]),
      positions, location, work_mode: pick(['WFO', 'Hybrid', 'Remote'] as const), reporting_to: null, span: null, budget: null, urgency, confidential: rand() < 0.15, status: mStatus,
      received_on: received, started_on: started, target_close: addDays(started, between(30, 75)), notes: null, status_note: null, waiting_on: null, waiting_since: null,
      created_at: iso(received), updated_at: iso(lastAct), closed_at: closedDay ? iso(closedDay) : null, close_outcome: kind === 'filled' ? 'filled' : kind === 'cancelled' ? 'cancelled' : null, close_note: null,
      last_activity_at: iso(lastAct), candidate_total: 0, candidate_live: 0, selected_count: 0, offered_count: 0, joined_count: 0, rejected_count: 0, dropped_count: 0,
      consultants: [], shared_count: 0, waiting_count: 0, open_steps: 0, done_steps: 0, overdue_steps: 0, jd_id: null, jd_file_name: null,
    };
    const agency = rand() < 0.42 ? agencies[i % agencies.length] : null;
    if (agency) { links.push({ id: `sample-l-${i}`, mandate_id: id, agency_id: agency.id, shared_at: iso(started) }); m.consultants = [agency.name]; m.shared_count = 1; }
    bump(received, 'mandate_created'); if (closedDay) bump(closedDay, 'mandate_status_changed');

    const horizon = closedDay ?? o.today; const nCand = i >= 24 ? 0 : kind === 'filled' ? between(8, 15) : between(3, 12); let forcedJoin = kind === 'filled' ? positions : 0;
    for (let c = 0; c < nCand; c++) {
      cn++; const pid = `sample-p-${cn}`; const forced = forcedJoin > 0; if (forced) forcedJoin--;
      const reach = forced ? top : reachOf(); const gaps = Array.from({ length: top }, () => (forced ? between(1, 2) : between(1, 4))); const span = gaps.slice(0, reach).reduce((s, g) => s + g, 0);
      // Forced joiners are scheduled backwards from the close day; everyone else is added within the mandate's life (recently, for open ones).
      let added: DateStr = forced ? addDays(horizon, -span - between(0, 2))
        : kind === 'filled' || kind === 'cancelled' ? addDays(started, between(0, Math.max(1, diffDays(horizon, started) - 8)))
          : addDays(horizon, -between(1, Math.min(75, Math.max(2, diffDays(horizon, started))))); // open mandates: candidates arrive over the last ~10 weeks
      if (added < started) added = started; if (added > addDays(horizon, -1)) added = addDays(horizon, -1);
      const path: { key: string; day: DateStr }[] = [{ key: ladder[0], day: added }]; let day = added;
      for (let k = 1; k <= reach; k++) { day = addDays(day, gaps[k - 1]); if (day > horizon) break; path.push({ key: ladder[k], day }); }
      const last = path[path.length - 1]; const truncated = path.length - 1 < reach; const atTop = TOP_KEYS.includes(last.key);
      let st: CandidateStatus = 'active'; let stage = last.key; let endDay = last.day; let reason: string | null = null;
      if (atTop) st = last.key as CandidateStatus;
      else {
        const stop = rand(); const wait = between(1, 5); const out = addDays(last.day, wait) > horizon ? horizon : addDays(last.day, wait);
        if (truncated && kind === 'open') st = 'active'; // still climbing: the clock ran out, not the candidate
        else if (kind === 'open' && last.day >= addDays(o.today, -18)) st = 'active'; // recently moved: waiting at this stage
        else if (stop < 0.62) { st = 'rejected'; stage = 'rejected'; reason = pick(rejection); endDay = out; }
        else { st = 'dropped'; stage = 'dropped'; reason = pick(drop); endDay = out; }
      }
      path.forEach((p, k) => {
        const ev: CandidateStatus = TOP_KEYS.includes(p.key) ? (p.key as CandidateStatus) : 'active';
        flow.push({ day: p.day, from_stage: k ? path[k - 1].key : null, to_stage: p.key, to_status: ev, mandate_id: id, candidate_id: pid, stage_move: k > 0 && ev === 'active' });
        if (k > 0) { bump(p.day, 'candidate_stage_changed'); if (/^r\d|final|discovery/.test(p.key) && rand() < 0.7) bump(p.day, 'interview_updated'); }
      });
      if (st === 'rejected' || st === 'dropped') { flow.push({ day: endDay, from_stage: last.key, to_stage: stage, to_status: st, mandate_id: id, candidate_id: pid, stage_move: false }); bump(endDay, 'candidate_stage_changed'); }
      bump(added, 'candidate_added'); if (rand() < 0.35) bump(addDays(added, between(1, 6)), 'comment_added'); if (rand() < 0.2) bump(addDays(added, between(0, 8)), 'step_status_changed');
      const joinDate = st === 'joined' ? endDay : st === 'offered' || st === 'selected' ? addDays(o.today, between(3, 40)) : null;
      const src = agency && rand() < 0.6 ? agency.name : weighted(sources.map((s, k): [string, number] => [s, [34, 24, 16, 14, 8, 4][k] ?? 3]));
      pipeline.push({
        association_id: `sample-x-${cn}`, user_id: 'fixture', candidate_id: pid, mandate_id: id, stage, status: st, offered_ctc: null, joining_date: joinDate, joining_status: st === 'joined' ? 'joined' : joinDate ? (rand() < 0.15 ? 'at_risk' : 'expected') : null,
        selected_at: st === 'selected' || st === 'offered' || st === 'joined' ? iso(endDay) : null, closed_reason: reason, closed_at: st === 'rejected' || st === 'dropped' ? iso(endDay) : null, rounds: [],
        added_at: iso(added), stage_updated_at: iso(endDay), name: `Sample candidate ${cn}`, current_company: null, designation: null, phone: null, email: null, source: src,
        current_ctc: null, expected_ctc: null, notice_period: null, current_location: weighted(LOCATIONS), open_to_relocate: null,
        mandate_title: m.title, mandate_company: company, mandate_location: location, mandate_level: m.level, mandate_urgency: urgency, mandate_status: m.status,
      });
      m.candidate_total++; if (st === 'active') m.candidate_live++; else if (st === 'selected') m.selected_count++; else if (st === 'offered') m.offered_count++; else if (st === 'joined') m.joined_count++; else if (st === 'rejected') m.rejected_count++; else if (st === 'dropped') m.dropped_count++;
    }
    mandates.push(m);
  }
  const activity: ActivityRow[] = [...act.entries()].map(([k, n]) => { const [day, kind] = k.split('|'); return { day, kind, n }; });
  return { mandates, pipeline, flow, links, agencies, activity };
}
