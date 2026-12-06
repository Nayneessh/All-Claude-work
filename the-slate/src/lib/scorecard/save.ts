/** Saves a file on this device (no server involved). */
export function saveBlob(fileName: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
/** "Rajiv Menon", "CFO – Beta" -> "rajiv-menon-cfo-beta" */
export const slug = (s: string): string => s.normalize('NFKD').replace(/[^\w\s-]+/g, '').trim().replace(/[\s_-]+/g, '-').toLowerCase().slice(0, 60) || 'candidate';
