import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { bad, HttpError } from '../db.js';

export const UPLOAD_DIR = resolve(process.env.UPLOAD_DIR ?? 'uploads');
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
/** The apps shrink every picture to under 100 KB before upload. This is the safety net (default 300 KB) for anything that skips that. PDFs keep MAX_FILE_BYTES. */
export const MAX_IMAGE_BYTES = Math.max(100, Number(process.env.MAX_IMAGE_KB) || 300) * 1024;

/** The type is read from the file itself, never from what the caller claims. */
export function sniff(b: Buffer): { mime: string; ext: string } | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png' };
  if (b.length > 5 && b.subarray(0, 5).toString() === '%PDF-') return { mime: 'application/pdf', ext: 'pdf' };
  return null;
}

/** Saves under a server-made name and returns the path relative to UPLOAD_DIR. */
export async function saveFile(userId: string, id: string, data: Buffer) {
  const type = sniff(data);
  if (!type) throw bad('Use a JPG, PNG or PDF file.');
  if (type.mime.startsWith('image/') && data.length > MAX_IMAGE_BYTES) throw new HttpError(413, `That picture is too large (limit ${Math.round(MAX_IMAGE_BYTES / 1024)} KB). Please update the app and try again.`, 'too_large');
  const dir = userId.replace(/[^A-Za-z0-9_-]/g, '');
  await mkdir(join(UPLOAD_DIR, dir), { recursive: true });
  const path = `${dir}/${id}.${type.ext}`;
  await writeFile(join(UPLOAD_DIR, path), data, { mode: 0o600 });
  return { path, mime: type.mime, ext: type.ext, sizeKb: Math.ceil(data.length / 1024) };
}

export async function dataUrl(path: string, mime: string) {
  return `data:${mime};base64,${(await readFile(join(UPLOAD_DIR, path))).toString('base64')}`;
}

/** Deletes a stored file. A path that would leave the upload folder is ignored. */
export async function removeFile(path: string) {
  const full = resolve(UPLOAD_DIR, path);
  if (!full.startsWith(UPLOAD_DIR + sep)) return;
  await rm(full, { force: true });
}
