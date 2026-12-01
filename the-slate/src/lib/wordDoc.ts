/**
 * Reads the text of an old binary Word file (.doc, Word 97–2003). No library: a .doc is an OLE "compound file" holding a
 * `WordDocument` stream; the text itself is described by a "piece table" kept in the `0Table` / `1Table` stream.
 * Everything here works on plain bytes, so it runs in the browser and in the unit tests alike.
 * Anything unexpected throws; the caller turns that into "could not read this file".
 */

const SIG = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const ENDOFCHAIN = 0xfffffffe, FREESECT = 0xffffffff;

interface Entry { name: string; type: number; start: number; size: number }

/** Minimal compound-file (CFB) reader: returns a function that fetches a named stream. */
export function openCompoundFile(b: Uint8Array): (name: string) => Uint8Array | null {
  if (b.length < 512 || SIG.some((v, i) => b[i] !== v)) throw new Error('not a compound file');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const sectorSize = 1 << dv.getUint16(0x1e, true), miniSize = 1 << dv.getUint16(0x20, true);
  const nFat = dv.getUint32(0x2c, true), dirStart = dv.getUint32(0x30, true), miniCutoff = dv.getUint32(0x38, true);
  const miniFatStart = dv.getUint32(0x3c, true), difatStart = dv.getUint32(0x44, true), nDifat = dv.getUint32(0x48, true);
  if (sectorSize !== 512 && sectorSize !== 4096) throw new Error('unsupported sector size');
  const sectorAt = (n: number) => { const o = (n + 1) * sectorSize; if (o < 0 || o + sectorSize > b.length) throw new Error('sector out of range'); return o; };

  // FAT sector list: the first 109 from the header, the rest from the DIFAT chain
  const fatSectors: number[] = [];
  for (let i = 0; i < 109 && fatSectors.length < nFat; i++) { const s = dv.getUint32(0x4c + i * 4, true); if (s !== FREESECT) fatSectors.push(s); }
  let d = difatStart;
  for (let i = 0; i < nDifat && d !== ENDOFCHAIN && d !== FREESECT; i++) {
    const o = sectorAt(d); const per = sectorSize / 4 - 1;
    for (let k = 0; k < per && fatSectors.length < nFat; k++) { const s = dv.getUint32(o + k * 4, true); if (s !== FREESECT) fatSectors.push(s); }
    d = dv.getUint32(o + per * 4, true);
  }
  const fat: number[] = [];
  for (const s of fatSectors) { const o = sectorAt(s); for (let k = 0; k < sectorSize / 4; k++) fat.push(dv.getUint32(o + k * 4, true)); }

  const chain = (start: number, table: number[], limit = 1 << 20): number[] => {
    const out: number[] = []; let s = start;
    while (s !== ENDOFCHAIN && s !== FREESECT && out.length < limit) { out.push(s); s = table[s]; if (s === undefined) throw new Error('broken chain'); }
    return out;
  };
  const readChain = (start: number, size: number): Uint8Array => {
    const secs = chain(start, fat); const out = new Uint8Array(secs.length * sectorSize);
    secs.forEach((s, i) => out.set(b.subarray(sectorAt(s), sectorAt(s) + sectorSize), i * sectorSize));
    return out.subarray(0, Math.min(size, out.length));
  };

  // directory
  const dirBytes = readChain(dirStart, Number.MAX_SAFE_INTEGER); const dd = new DataView(dirBytes.buffer, dirBytes.byteOffset, dirBytes.byteLength);
  const entries: Entry[] = [];
  for (let o = 0; o + 128 <= dirBytes.length; o += 128) {
    const len = dd.getUint16(o + 0x40, true); let name = '';
    for (let i = 0; i + 2 <= Math.max(0, len - 2); i += 2) name += String.fromCharCode(dd.getUint16(o + i, true));
    entries.push({ name, type: dirBytes[o + 0x42], start: dd.getUint32(o + 0x74, true), size: dd.getUint32(o + 0x78, true) });
  }
  const root = entries.find((e) => e.type === 5); if (!root) throw new Error('no root entry');
  // mini stream (small streams live inside the root entry's stream)
  let miniFat: number[] | null = null; let mini: Uint8Array | null = null;
  const loadMini = () => {
    if (miniFat) return;
    miniFat = []; const mf = readChain(miniFatStart, Number.MAX_SAFE_INTEGER); const mv = new DataView(mf.buffer, mf.byteOffset, mf.byteLength);
    for (let i = 0; i + 4 <= mf.length; i += 4) miniFat.push(mv.getUint32(i, true));
    mini = readChain(root.start, root.size);
  };
  return (name: string) => {
    const e = entries.find((x) => x.type === 2 && x.name === name); if (!e) return null;
    if (e.size >= miniCutoff) return readChain(e.start, e.size);
    loadMini(); const secs = chain(e.start, miniFat!); const out = new Uint8Array(secs.length * miniSize);
    secs.forEach((s, i) => out.set(mini!.subarray(s * miniSize, s * miniSize + miniSize), i * miniSize));
    return out.subarray(0, e.size);
  };
}

/** Plain text of the document body and its headers, as one string with "\n" between paragraphs. */
export function wordDocText(bytes: Uint8Array): string {
  const stream = openCompoundFile(bytes); const word = stream('WordDocument'); if (!word) throw new Error('no WordDocument stream');
  const dv = new DataView(word.buffer, word.byteOffset, word.byteLength);
  if (dv.getUint16(0, true) !== 0xa5ec) throw new Error('not a Word document');
  const flags = dv.getUint16(0x0a, true);
  if (flags & 0x0100) throw new Error('encrypted');
  const table = stream(flags & 0x0200 ? '1Table' : '0Table'); if (!table) throw new Error('no table stream');
  const tv = new DataView(table.buffer, table.byteOffset, table.byteLength);
  // FibRgLw97 starts at 0x40: ccpText (main text), ccpFtn (footnotes), ccpHdd (headers/footers)
  const ccpText = dv.getInt32(0x40 + 3 * 4, true), ccpFtn = dv.getInt32(0x40 + 4 * 4, true), ccpHdd = dv.getInt32(0x40 + 5 * 4, true);
  const fcClx = dv.getUint32(0x1a2, true), lcbClx = dv.getUint32(0x1a6, true);
  if (!lcbClx || fcClx + lcbClx > table.length) throw new Error('no piece table');
  // CLX = optional Prc blocks (0x01), then the Pcdt (0x02) holding the piece table
  let p = fcClx;
  while (p < fcClx + lcbClx && table[p] === 0x01) p += 3 + tv.getUint16(p + 1, true);
  if (table[p] !== 0x02) throw new Error('no Pcdt');
  const lcb = tv.getUint32(p + 1, true); p += 5; const n = Math.floor((lcb - 4) / 12);
  const cps: number[] = []; for (let i = 0; i <= n; i++) cps.push(tv.getInt32(p + i * 4, true));
  const pcd = p + (n + 1) * 4; let out = '';
  const total = ccpText + ccpFtn + ccpHdd;
  for (let i = 0; i < n; i++) {
    const cpStart = cps[i], cpEnd = Math.min(cps[i + 1], total); if (cpEnd <= cpStart) continue;
    const fcRaw = tv.getUint32(pcd + i * 8 + 2, true); const compressed = (fcRaw & 0x40000000) !== 0; const fc = fcRaw & 0x3fffffff;
    const count = cpEnd - cpStart;
    if (compressed) { const off = fc >> 1; for (let k = 0; k < count && off + k < word.length; k++) out += cp1252(word[off + k]); }
    else { const off = fc; for (let k = 0; k < count && off + k * 2 + 1 < word.length; k++) out += String.fromCharCode(dv.getUint16(off + k * 2, true)); }
  }
  // the characters are in cp order: main text, footnotes, headers/footers. Headers often carry the contact line, so put them first.
  const main = out.slice(0, ccpText), header = out.slice(ccpText + ccpFtn, ccpText + ccpFtn + ccpHdd);
  return cleanWordText(header) + '\n' + cleanWordText(main);
}

const CP1252: Record<number, string> = { 0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡', 0x88: 'ˆ', 0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ' };
const cp1252 = (c: number): string => CP1252[c] ?? String.fromCharCode(c);

/** Paragraph/cell/line marks → newlines; field instructions (hyperlink codes) removed, their visible text kept; other control characters dropped. */
export function cleanWordText(s: string): string {
  let out = '', depth = 0, inInstr = false;
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    if (c === 0x13) { depth++; inInstr = true; continue; }
    if (c === 0x14) { inInstr = false; continue; }
    if (c === 0x15) { depth = Math.max(0, depth - 1); inInstr = depth > 0 ? inInstr : false; continue; }
    if (inInstr) continue;
    if (c === 0x0d || c === 0x0b || c === 0x07 || c === 0x0c) out += '\n';
    else if (c === 0x09) out += '\t';
    else if (c < 0x20 || c === 0x01 || c === 0x08) continue;
    else out += ch;
  }
  return out.replace(/\n{3,}/g, '\n\n');
}
