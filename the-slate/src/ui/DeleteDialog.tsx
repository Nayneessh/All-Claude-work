import { useState } from 'react';
import { useAction } from '../data/hooks';
import { downloadJson } from '../lib/download';
import { Icon } from './kit';
import { Modal } from './Modal';
import { useToast } from './Toast';

/** What the dialog needs to know. Built from the delete preview of the record, so the lists are the real numbers, not a guess. */
export interface DeleteSpec {
  title: string;
  /** what is removed together with it */
  goes: string[];
  /** what is deliberately kept */
  stays?: string[];
  /** an optional extra step, off by default (e.g. "also delete the candidates who are only on this mandate") */
  option?: { label: string; detail?: string };
  /** make the person type DELETE before the button works (bigger or bulk deletes) */
  typed?: boolean;
  /** offer a JSON copy to keep */
  copy?: { fileName: string; get: () => Promise<unknown> };
  /** does the deleting; its text is shown as the confirmation */
  run: (option: boolean, progress: (done: number, total: number) => void) => Promise<{ message: string; warning?: string }>;
}

const WORD = 'DELETE';
/** A deliberately plain, hard-to-click-by-accident dialog: it says what will go, what stays, that it cannot be undone, and only then offers the red button. */
export function DeleteDialog({ spec, onClose, onDone }: { spec: DeleteSpec; onClose: () => void; onDone: () => void }) {
  const { run, busy } = useAction(); const toast = useToast();
  const [opt, setOpt] = useState(false); const [typed, setTyped] = useState(''); const [copying, setCopying] = useState(false); const [copied, setCopied] = useState(false); const [prog, setProg] = useState<[number, number] | null>(null);
  const ok = !spec.typed || typed.trim().toUpperCase() === WORD;
  async function go() {
    if (!ok || busy) return;
    const r = await run(() => spec.run(opt, (d, t) => setProg([d, t])));
    if (r) { toast.ok(r.message); if (r.warning) toast.warn(r.warning); onDone(); }
  }
  async function copy() {
    if (!spec.copy) return; setCopying(true);
    try { downloadJson(spec.copy.fileName, await spec.copy.get()); setCopied(true); } catch { toast.error('Could not make the copy — nothing has been deleted.'); } finally { setCopying(false); }
  }
  return (
    <Modal title={spec.title} onClose={onClose}
      footer={<><button className="btn" onClick={onClose} type="button">Cancel</button><button className="btn danger" onClick={go} disabled={!ok || busy} type="button">{busy ? <><span className="spinner" />{prog && prog[1] > 1 ? ` ${prog[0]} / ${prog[1]}` : ''}</> : <><Icon n="trash" size={15} /> Delete permanently</>}</button></>}>
      <div className="stack">
        <div className="banner bad" role="alert"><div><b>This cannot be undone.</b> It is removed from THE SLATE for good. (Your nightly backups keep 30 days, if you ever need to recover it.)</div></div>
        <div><div className="lbl" style={{ marginBottom: 4 }}>Deleted</div><ul className="del-list">{spec.goes.map((g) => <li key={g}>{g}</li>)}</ul></div>
        {spec.stays && spec.stays.length > 0 && <div><div className="lbl" style={{ marginBottom: 4 }}>Kept</div><ul className="del-list keep">{spec.stays.map((g) => <li key={g}>{g}</li>)}</ul></div>}
        {spec.option && <label className="check"><input type="checkbox" checked={opt} onChange={(e) => setOpt(e.target.checked)} /><span><b>{spec.option.label}</b>{spec.option.detail && <span className="muted small"> — {spec.option.detail}</span>}</span></label>}
        {spec.copy && <div className="row wrap"><button type="button" className="btn sm" onClick={copy} disabled={copying}><Icon n="download" size={14} /> {copied ? 'Copy saved — download again' : 'Download a copy first'}</button><span className="tiny muted">A JSON file with everything stored about it.</span></div>}
        {spec.typed && <div><label className="lbl" htmlFor="del-word">Type <b>{WORD}</b> to confirm</label><input id="del-word" className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } }} /></div>}
      </div>
    </Modal>
  );
}
