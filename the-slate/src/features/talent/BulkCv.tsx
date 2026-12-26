import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../data/api';
import { ALL_RECRUITMENT_KEYS, useAgencies, useConfig, useMandates } from '../../data/hooks';
import { canonicalAgency } from '../../domain/agencyName';
import { fmtBytes } from '../../lib/format';
import { friendlyError } from '../../lib/supabase';
import { Chip, Field, Icon, Select, TextInput } from '../../ui/kit';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';
import { useAuth } from '../auth/AuthProvider';
import { blank, MandatePicker, validateCandidate, type Form } from './CandidateForm';
import { findDuplicate, sameBatchPerson, type DuplicateHit } from './duplicates';
import { bandOf } from '../../domain/scoring';
import { FitBadge } from '../fit/FitReport';
import { scoreAfterCv } from '../fit/scoring';

/** How many CVs one batch may hold: enough for a day's sourcing, small enough that the list stays easy to scroll and the browser stays quick. */
export const BULK_MAX = 50;

type State = 'queued' | 'reading' | 'ready' | 'manual' | 'rejected';
interface Item {
  key: string; file: File; state: State;
  /** plain-words note: why the form is empty, what to check */
  note?: string; form: Form; text?: string;
  /** names of details the CV did not give */
  missing: string[];
  dup?: DuplicateHit | null; dupOk: boolean; errors: Record<string, string>;
  saving: boolean; saved?: { id: string; cvStored: boolean; fit?: number }; skipped: boolean; failure?: string;
}
const CONTACT_KEYS = ['phone', 'phone2', 'email', 'email2'];
const MISSING_LABEL: Record<string, string> = { name: 'name', phone: 'phone', email: 'email', current_company: 'company', designation: 'designation', current_location: 'location' };

/**
 * Several CVs at once. Every file is read on this device (nothing is sent anywhere while reading); each becomes a candidate card
 * with the details filled in for you to check. Scroll, fix anything that is off, and press Save — per card, or "Save all".
 * Nothing is created until you press Save, and a CV that looks like someone already in the pool is held back until you say it is a different person.
 */
export function BulkCv({ files, presetMandateId, onClose }: { files: File[]; /** the mandate the CVs are for (e.g. when started from a mandate page) */ presetMandateId?: string; onClose: () => void }) {
  const { dataUid } = useAuth(); const cfg = useConfig(); const mandates = useMandates(); const toast = useToast(); const qc = useQueryClient();
  const [items, setItems] = useState<Item[]>(() => files.map((file, i) => ({ key: `${i}-${file.name}-${file.size}`, file, state: 'queued', form: blank(), missing: [], dupOk: false, errors: {}, saving: false, skipped: false })));
  const [mandateId, setMandateId] = useState(presetMandateId ?? ''); const [source, setSource] = useState(''); const [agency, setAgency] = useState(''); const allAgencies = useAgencies().data ?? []; const agencyNames = allAgencies.map((a) => a.name); const suggestNames = allAgencies.filter((a) => a.active).map((a) => a.name); const [savingAll, setSavingAll] = useState(false);
  const patch = (key: string, p: Partial<Item> | ((it: Item) => Partial<Item>)) => setItems((cur) => cur.map((it) => (it.key === key ? { ...it, ...(typeof p === 'function' ? p(it) : p) } : it)));
  const mountedRef = useRef(true);

  // ---- read the files, two at a time (reading is the slow part; two keeps the page responsive)
  useEffect(() => {
    mountedRef.current = true; let next = 0; const total = items.length;
    const readOne = async (i: number) => {
      const it = items[i]; patch(it.key, { state: 'reading' });
      const { readCv } = await import('../../lib/cvImport'); const r = await readCv(it.file);
      if (!mountedRef.current) return;
      if (r.ok) {
        const form = { ...blank(), ...Object.fromEntries(Object.entries(r.result.fields).filter(([, v]) => !!v)) } as Form; const empty = Object.keys(r.result.fields).length === 0;
        patch(it.key, { state: 'ready', form, text: r.text, missing: r.result.missing.map((m) => MISSING_LABEL[m] ?? m), note: empty ? 'No details could be read from this CV — please type them in. The file is still attached.' : r.result.ambiguous.email ?? r.result.ambiguous.phone });
        if (form.email || form.email2 || form.phone || form.phone2) { const hit = await findDuplicate({ emails: [form.email, form.email2], phones: [form.phone, form.phone2] }); if (mountedRef.current && hit) patch(it.key, { dup: hit }); }
      } else if (r.reason === 'invalid') patch(it.key, { state: 'rejected', note: r.message });
      else patch(it.key, { state: 'manual', note: r.message });
    };
    const worker = async () => { for (;;) { const i = next++; if (i >= total) return; try { await readOne(i); } catch { if (mountedRef.current) patch(items[i].key, { state: 'manual', note: 'This CV could not be read — type the details in. The file is still attached.' }); } } };
    void Promise.all([worker(), worker()]);
    return () => { mountedRef.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- two CVs in this batch that look like one person
  const batchDup = useMemo(() => {
    const m = new Map<string, string>();
    items.forEach((it, i) => { if (it.skipped || it.state === 'rejected' || it.state === 'queued' || it.state === 'reading') return; for (let j = 0; j < i; j++) { const o = items[j]; if (!o.skipped && o.state !== 'rejected' && o.state !== 'queued' && o.state !== 'reading' && sameBatchPerson(it.form, o.form)) { m.set(it.key, o.file.name); break; } } });
    return m;
  }, [items]);

  const set = (it: Item, k: keyof Form, v: string) => patch(it.key, { form: { ...it.form, [k]: v }, errors: { ...it.errors, [k]: '' }, failure: undefined, ...(CONTACT_KEYS.includes(k as string) ? { dup: null, dupOk: false } : {}) });
  const blocked = (it: Item) => !it.dupOk && (!!it.dup || batchDup.has(it.key));
  const actionable = (it: Item) => !it.skipped && !it.saved && (it.state === 'ready' || it.state === 'manual');

  /** Saves one card. Returns 'saved' | 'held' (needs a decision) | 'failed'. */
  async function saveOne(key: string): Promise<'saved' | 'held' | 'failed'> {
    const it = items.find((x) => x.key === key); if (!it || !actionable(it)) return 'held';
    const errors = validateCandidate(it.form); if (Object.keys(errors).length) { patch(key, { errors }); return 'held'; }
    if (!it.dupOk && !it.dup && !batchDup.has(key) && (it.form.email || it.form.email2 || it.form.phone || it.form.phone2)) {
      const hit = await findDuplicate({ emails: [it.form.email, it.form.email2], phones: [it.form.phone, it.form.phone2] }); if (hit) { patch(key, { dup: hit }); return 'held'; }
    }
    if (blocked(it)) return 'held';
    patch(key, { saving: true, failure: undefined });
    try {
      const f = it.form;
      const id = (await api.saveCandidate({ name: f.name, current_company: f.current_company, designation: f.designation, phone: f.phone, phone2: f.phone2, email: f.email, email2: f.email2, source: canonicalAgency(agency, agencyNames) || source || undefined,
        current_location: f.current_location, mandate_id: mandateId || undefined } as never)) as string;
      let cvStored = true; let fit: number | undefined; try { const fid = await api.uploadCv(id, mandateId || null, dataUid!, it.file, it.text); if (mandateId && it.text) fit = (await scoreAfterCv(id, { id: fid, text: it.text }, [mandateId])) ?? undefined; } catch { cvStored = false; }
      patch(key, { saving: false, saved: { id, cvStored, fit } }); return 'saved';
    } catch (e) { patch(key, { saving: false, failure: friendlyError(e) }); return 'failed'; }
  }
  async function saveAll() {
    setSavingAll(true); let saved = 0; let held = 0; let failed = 0;
    for (const it of items) { if (!actionable(it)) continue; const r = await saveOne(it.key); if (r === 'saved') saved++; else if (r === 'held') held++; else failed++; }
    setSavingAll(false); await Promise.all(ALL_RECRUITMENT_KEYS.map((k) => qc.invalidateQueries({ queryKey: k })));
    if (saved) toast.ok(`Saved ${saved} candidate${saved === 1 ? '' : 's'}`);
    if (held || failed) toast.warn(`${held + failed} still need${held + failed === 1 ? 's' : ''} your attention — check the cards marked below.`);
  }
  async function saveSingle(key: string) { const r = await saveOne(key); if (r === 'saved') { await Promise.all(ALL_RECRUITMENT_KEYS.map((k) => qc.invalidateQueries({ queryKey: k }))); toast.ok('Candidate saved'); } }

  const n = { total: items.length, reading: items.filter((i) => i.state === 'queued' || i.state === 'reading').length, saved: items.filter((i) => i.saved).length, skipped: items.filter((i) => i.skipped).length,
    todo: items.filter(actionable).length, ready: items.filter((i) => actionable(i) && !blocked(i)).length };
  const dirty = n.todo > 0; const sources = cfg.labels('source');
  const close = () => { void Promise.all(ALL_RECRUITMENT_KEYS.map((k) => qc.invalidateQueries({ queryKey: k }))); onClose(); };

  return (
    <Modal wide dirty={dirty} onClose={close} title={`Add candidates from ${n.total} CVs`}
      footer={<><span className="small muted" style={{ marginRight: 'auto' }} role="status" aria-live="polite">{n.reading > 0 ? `Reading… ${n.total - n.reading} of ${n.total} done · ` : ''}{n.saved} saved{n.skipped ? ` · ${n.skipped} skipped` : ''}{n.todo ? ` · ${n.todo} to go` : ''}</span>
        <button className="btn" type="button" onClick={() => { if (!dirty || window.confirm('Discard the CVs that are not saved yet?')) close(); }}>{n.todo === 0 ? 'Done' : 'Close'}</button>
        <button className="btn primary" type="button" onClick={saveAll} disabled={savingAll || n.todo === 0 || n.reading > 0}>{savingAll ? <><span className="spinner" /> Saving…</> : n.todo === 0 ? 'All saved' : `Save all ${n.ready}`}</button></>}>
      <div className="stack">
        <div className="dim small">Each CV was read on this device and turned into a candidate card below. Check the details, then press <b>Save</b> on a card — or <b>Save all</b> at the bottom. Nothing is created until you save, and the CV is kept with each candidate.</div>
        <div className="form-grid bulk-shared">
          <Field label="Add all of them to a mandate (optional)" hint="Leave empty to put them in the Talent Pool only."><MandatePicker value={mandateId} onChange={setMandateId} mandates={mandates.data ?? []} /></Field>
          <Field label="Source for all (optional)"><Select value={source} onChange={(e) => setSource(e.target.value)} options={sources} placeholder="Not set" /></Field>
          <Field label="Submitted by agency, for all (optional)" hint="If one agency sent all of these, type its name — it is saved as the source and wins over the source above."><TextInput list="agency-names-bulk" value={agency} onChange={(e) => setAgency(e.target.value)} maxLength={120} autoComplete="off" /><datalist id="agency-names-bulk">{suggestNames.map((n) => <option key={n} value={n} />)}</datalist></Field>
        </div>
        <div className="stack bulk-list" aria-label="CVs to review">
          {items.map((it, idx) => {
            const dupHit = it.dup ?? null; const same = batchDup.get(it.key); const hold = blocked(it);
            if (it.skipped) return <div key={it.key} className="bulk-card skipped"><span className="trunc grow">{idx + 1}. {it.file.name}</span><Chip>Skipped</Chip><button className="btn xs" type="button" onClick={() => patch(it.key, { skipped: false })}>Undo</button></div>;
            if (it.saved) return (
              <div key={it.key} className="bulk-card saved" data-state="saved"><Icon n="check" size={16} /><div className="grow"><b>{it.form.name}</b><span className="muted small"> · {it.file.name}</span>{!it.saved.cvStored && <div className="small" style={{ color: 'var(--amber)' }}>Saved, but the CV could not be stored — add it from the profile.</div>}</div>
                {it.saved.fit !== undefined && <FitBadge score={it.saved.fit} band={bandOf(it.saved.fit)} label="Fit with the job description" />}<Link className="btn xs" to={`/talent/${it.saved.id}`} target="_blank">Open profile</Link></div>);
            return (
              <section key={it.key} className={`bulk-card ${hold ? 'hold' : ''}`} aria-label={`CV ${idx + 1}: ${it.file.name}`} data-state={it.state}>
                <header className="bulk-h"><Icon n="file" size={16} /><span className="trunc grow" title={it.file.name}><b>{idx + 1}.</b> {it.file.name} <span className="muted tiny">{fmtBytes(it.file.size)}</span></span>
                  {(it.state === 'queued' || it.state === 'reading') && <Chip><span className="spinner" /> Reading…</Chip>}
                  {it.state === 'ready' && it.missing.length === 0 && !hold && <Chip tone="green">Ready</Chip>}
                  {it.state === 'ready' && it.missing.length > 0 && !hold && <Chip tone="amber">Check: no {it.missing.slice(0, 3).join(', ')}</Chip>}
                  {it.state === 'manual' && <Chip tone="amber">Type it in</Chip>}
                  {it.state === 'rejected' && <Chip tone="red">Can’t use this file</Chip>}
                  {hold && <Chip tone="amber">Possible duplicate</Chip>}
                  <button className="btn xs" type="button" onClick={() => patch(it.key, { skipped: true })} aria-label={`Skip ${it.file.name}`}>Skip</button></header>
                {it.note && <div className={`banner ${it.state === 'rejected' ? 'bad' : 'warn'}`} role="status">{it.note}</div>}
                {hold && <div className="banner warn" role="alert"><div><b>Looks like someone you already have:</b> {same ? <>the same person as CV “{same}” in this batch.</> : dupHit && <><Link to={`/talent/${dupHit.id}`} target="_blank">{dupHit.name}</Link> has the same {dupHit.by}.</>} Skip this CV, or confirm it is a different person.</div>
                  <button className="btn sm" type="button" onClick={() => patch(it.key, { dupOk: true })}>It is a different person</button></div>}
                {(it.state === 'ready' || it.state === 'manual') && <>
                  <div className="form-grid bulk-grid">
                    <Field label="Candidate name" required error={it.errors.name} full><TextInput value={it.form.name} onChange={(e) => set(it, 'name', e.target.value)} maxLength={120} /></Field>
                    <Field label="Current company"><TextInput value={it.form.current_company} onChange={(e) => set(it, 'current_company', e.target.value)} maxLength={120} /></Field>
                    <Field label="Current designation"><TextInput value={it.form.designation} onChange={(e) => set(it, 'designation', e.target.value)} maxLength={120} /></Field>
                    <Field label="Current location"><TextInput value={it.form.current_location} onChange={(e) => set(it, 'current_location', e.target.value)} maxLength={120} /></Field>
                    <Field label="Phone number" error={it.errors.phone}><TextInput type="tel" inputMode="tel" value={it.form.phone} onChange={(e) => set(it, 'phone', e.target.value)} maxLength={24} /></Field>
                    <Field label="Email ID" error={it.errors.email}><TextInput type="email" value={it.form.email} onChange={(e) => set(it, 'email', e.target.value)} maxLength={160} /></Field>
                    <Field label="Second phone (optional)" error={it.errors.phone2}><TextInput type="tel" inputMode="tel" value={it.form.phone2} onChange={(e) => set(it, 'phone2', e.target.value)} maxLength={24} /></Field>
                    <Field label="Second email (optional)" error={it.errors.email2}><TextInput type="email" value={it.form.email2} onChange={(e) => set(it, 'email2', e.target.value)} maxLength={160} /></Field>
                  </div>
                  {it.failure && <div className="banner bad" role="alert">Not saved: {it.failure}</div>}
                  <div className="row"><span className="tiny muted grow">The CV file is saved with the candidate.</span>
                    <button className="btn primary sm" type="button" onClick={() => saveSingle(it.key)} disabled={it.saving || savingAll || hold}>{it.saving ? <span className="spinner" /> : 'Save'}</button></div></>}
              </section>);
          })}
        </div>
      </div>
    </Modal>
  );
}
