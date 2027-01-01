import { api } from '../../data/api';
import { cvStore, jdStore } from '../../lib/storage';

/** The text of a stored file: from the database if it was read at upload, otherwise the file is downloaded, read on this device, and the text kept for next time. */
export async function textOf(kind: 'cv' | 'jd', row: { id: string; path: string; file_name: string }): Promise<string | null> {
  const saved = await api.fileText(kind, row.id); if (saved) return saved;
  const blob = await (kind === 'cv' ? cvStore : jdStore).download(row.path);
  const { readText } = await import('../../lib/cvImport');
  const t = await readText(new File([blob], row.file_name, { type: blob.type || undefined }), { images: kind === 'cv', purpose: kind }); if (!t.ok) return null;
  await api.saveFileText(kind, row.id, t.text).catch(() => undefined);
  return t.text;
}
