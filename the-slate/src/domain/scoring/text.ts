/**
 * Plain-text helpers for the fit score. Everything here is deterministic and runs on the device: no network, no model.
 * The same normalisation is applied to the job description and to the CV, so a word is a word on both sides.
 */

/** Lower-case, drop dots inside abbreviations ("M.B.A." → "mba", "B.Tech" → "btech"), turn dashes and slashes into spaces. */
export function normalise(raw: string): string {
  let s = raw.toLowerCase().replace(/[’‘`´]/g, "'").replace(/[–—−]/g, '-');
  s = s.replace(/\b(?:[a-z]\.){2,}[a-z]?(?![a-z])/g, (m) => m.replace(/\./g, '')); // m.b.a. → mba
  s = s.replace(/\b([a-z])\.(?=[a-z]{2,})/g, '$1'); // b.tech → btech, m.tech → mtech
  s = s.replace(/[-/]/g, ' ');
  return s;
}

const TOKEN = /[a-z0-9]+(?:[.&+#'][a-z0-9]+)*[+#]*/g;
/** Words (and things like "p&l", "fp&a", "c++", "node.js") of already-normalised text. */
export function tokenize(normalised: string): string[] { return normalised.match(TOKEN) ?? []; }

/** A light stemmer: plural and common verb endings off, so "managed", "managing" and "manage" meet. Not linguistics — just enough to match. */
export function stem(w: string): string {
  if (w.length < 4 || !/^[a-z]+$/.test(w)) return w;
  let s = w;
  if (s.endsWith('ies') && s.length > 4) s = s.slice(0, -3) + 'y';
  else if (/(?:ss|x|z|ch|sh)es$/.test(s)) s = s.slice(0, -2);
  else if (s.endsWith('ing') && s.length > 5) s = s.slice(0, -3);
  else if (s.endsWith('ed') && s.length > 4) s = s.slice(0, -2);
  else if (s.endsWith('s') && !s.endsWith('ss') && !s.endsWith('us') && !s.endsWith('is') && s.length > 3) s = s.slice(0, -1);
  if (s.length > 4 && s.endsWith('e')) s = s.slice(0, -1);
  return s;
}
export const stems = (tokens: string[]): string[] => tokens.map(stem);

/** A text prepared for matching: stemmed tokens in order, and the set of stems. */
export interface Prepared { raw: string; norm: string; tokens: string[]; stems: string[]; set: Set<string>; words: number }
export function prepare(raw: string): Prepared {
  const norm = normalise(raw); const tokens = tokenize(norm); const st = stems(tokens);
  return { raw, norm, tokens, stems: st, set: new Set(st), words: tokens.length };
}

/** How many times the phrase (as stemmed tokens) occurs; every word within `window` words of the previous one counts as together. */
export function countPhrase(p: Prepared, phrase: string[], window = 1): number {
  if (phrase.length === 0) return 0;
  if (phrase.length === 1) { let n = 0; for (const s of p.stems) if (s === phrase[0]) n++; return n; }
  let n = 0;
  for (let i = 0; i < p.stems.length; i++) {
    if (p.stems[i] !== phrase[0]) continue;
    let at = i; let ok = true;
    for (let k = 1; k < phrase.length; k++) {
      let found = -1; for (let j = at + 1; j <= Math.min(p.stems.length - 1, at + window); j++) if (p.stems[j] === phrase[k]) { found = j; break; }
      if (found < 0) { ok = false; break; } at = found;
    }
    if (ok) n++;
  }
  return n;
}

const STOP = new Set(('a an the and or of in on at to for with by from as is are was were be been being this that these those it its their our your you we they he she i not no yes if then than so such can could should would will may might must shall do does did done has have had having into onto over under about above below up down out off per via within without across along among between through during before after while who whom whose which what when where why how all any each every both few more most other some own same too very just also only own ' +
  'etc eg ie e.g i.e including include includes included like other others new key good great strong excellent ability able required require requires requirement requirements preferred prefer plus candidate candidates role roles position positions job work working works worked years year yrs yr month months experience experienced proven track record demonstrated demonstrable minimum min least relevant related well responsible responsibilities responsibility duties duty looking seeking hiring join team teams company organisation organization business based').split(/\s+/));
export const isStop = (w: string): boolean => STOP.has(w);

/** Splits into lines, trimmed, dropping empties. */
const BREAK = new RegExp(`\\r?\\n|[${String.fromCharCode(0x2028)}${String.fromCharCode(0x2029)}]`);
export const lines = (raw: string): string[] => raw.split(BREAK).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);

const ACRONYMS = new Set(('sql sap erp crm gst ifrs gaap fp&a p&l pnl kpi kpis mis hr hrbp it ai ml aws gcp api apis ui ux qa qc etl bi ehs hse pmo pmp cfa cpa acca mba pgdm rpa sox itil wms mrp scm b2b b2c d2c ebitda esop esops nbfc fmcg bfsi oem epc rbi sebi irdai cfo ceo coo cto cio chro cmo cxo vp svp avp gm dgm agm md ca cs cma frm llb btech mtech bcom mcom bsc msc bca mca phd shrm cissp cism cisa ccna ccnp cka ckad csm psm cipd ipma html css php sdlc sla nps tqm tpm bpr bpo kpo gbs d&i dei c&b l&d s&op m&a seo sem cx ev ott 5g 3pl gmp gcp fda usfda ehs rf ran mep rera ind dc ac vdc ups smps pfc emc emi bms bess sic gan mppt plc scada hvac pue ocp iot fpga vlsi asic cad fea cfd nvh pcb dfm dft npi bom ems cnc oee spc msa doe capa haccp iatf bis ul ce iec cispr fcc hvdc vdc mcu dsp bldc pmsm foc llc dcim pdu atm kyc aml upi etl elt nlp llm rag gdpr dpdp siem soc iam grc itsm vapt cissp sre iac').split(/\s+/));
/** "mergers and acquisitions" → "Mergers and acquisitions", "ifrs" → "IFRS": how a skill is shown to the person reading the score. */
export function pretty(label: string): string {
  const words = label.split(/\s+/).filter(Boolean); if (words.length === 0) return label;
  const out = words.map((w, i) => (ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w));
  return out.join(' ');
}
