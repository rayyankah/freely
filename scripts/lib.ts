import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { API, apiKey, call, createGeneration, getGeneration, outputUrl, type Generation } from '../server/signspeak.js';

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Starts an avatar job and waits until it is done. */
export async function generate(text: string, idempotencyKey?: string, studio = false): Promise<Generation> {
  let g = await createGeneration(text, idempotencyKey, studio);
  const started = Date.now();
  while (g.status === 'queued' || g.status === 'in_progress') {
    if (Date.now() - started > 10 * 60_000) throw new Error(`Avatar job ${g.id} took more than 10 minutes.`);
    await wait(3000);
    g = await getGeneration(g.id);
  }
  if (g.status !== 'completed') throw new Error(`Avatar job ${g.id} ended as ${g.status}: ${g.error?.message ?? ''}`);
  return g;
}

export async function download(url: string): Promise<Buffer> {
  // The clip is already made and paid for, so a dropped connection is worth another try.
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Download failed: ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      if (attempt === 5) throw err;
      await wait(attempt * 1500);
    }
  }
}

export async function generateToFile(text: string, idempotencyKey?: string, studio = false): Promise<{ generation: Generation; bytes: Buffer }> {
  const generation = await generate(text, idempotencyKey, studio);
  const url = outputUrl(generation);
  if (!url) throw new Error(`Avatar job ${generation.id} has no video address.`);
  return { generation, bytes: await download(url) };
}

interface FileObj {
  id: string;
  status: 'processing' | 'ready' | 'rejected';
  duration_sec?: number | null;
  error?: { message?: string } | null;
}

export interface Translation {
  id: string;
  status: string;
  model: string;
  text?: string | null;
  confidence?: number | null;
  segments?: { id: string; start: number; end: number; text: string }[];
  usage?: { input_seconds: number } | null;
  error?: { code?: string; message?: string } | null;
}

/** Uploads a clip, reads it with one IRIS model, deletes the upload, and returns the reading. */
export async function translateFile(path: string, model: string, hint?: string): Promise<{ translation: Translation; seconds: number; duration: number | null }> {
  const form = new FormData();
  form.append('purpose', 'input');
  form.append('file', new Blob([readFileSync(path)], { type: 'video/mp4' }), basename(path));
  const up = await fetch(`${API}/files`, { method: 'POST', headers: { authorization: `Bearer ${apiKey()}` }, body: form });
  if (!up.ok) throw new Error(`Upload failed: ${up.status} ${await up.text()}`);
  let file = (await up.json()) as FileObj;
  try {
    while (file.status === 'processing') {
      await wait(1500);
      file = await call<FileObj>('GET', `/files/${file.id}`);
    }
    if (file.status !== 'ready') throw new Error(`Sign-Speak rejected the clip: ${file.error?.message ?? ''}`);
    const started = Date.now();
    let t = await call<Translation>('POST', '/sign/translations', { model, input: { file_id: file.id }, ...(hint ? { hint } : {}) });
    while (t.status === 'queued' || t.status === 'in_progress') {
      await wait(1500);
      t = await call<Translation>('GET', `/sign/translations/${t.id}`);
    }
    return { translation: t, seconds: (Date.now() - started) / 1000, duration: file.duration_sec ?? null };
  } finally {
    await call('DELETE', `/files/${file.id}`).catch(() => undefined);
  }
}

/** Lower case, no punctuation, contractions spelled out: so "can't" and "cannot" count as the same. */
export function normalise(text: string): string {
  return ` ${text.toLowerCase()} `
    .replace(/[’']/g, "'")
    .replace(/\bcan't\b/g, 'cannot')
    .replace(/\bcan not\b/g, 'cannot')
    .replace(/\bwon't\b/g, 'will not')
    .replace(/\b(\w+)n't\b/g, '$1 not')
    .replace(/\bi'm\b/g, 'i am')
    .replace(/\b(\w+)'re\b/g, '$1 are')
    .replace(/\b(\w+)'ll\b/g, '$1 will')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function words(text: string): string[] {
  return normalise(text).split(' ').filter(Boolean);
}

/** Share of the reference's words that appear in the reading (each word counted as often as it appears). */
export function wordRecall(reference: string, reading: string): number {
  const ref = words(reference);
  const pool = new Map<string, number>();
  for (const w of words(reading)) pool.set(w, (pool.get(w) ?? 0) + 1);
  let hit = 0;
  for (const w of ref) {
    const n = pool.get(w) ?? 0;
    if (n > 0) {
      hit++;
      pool.set(w, n - 1);
    }
  }
  return ref.length ? hit / ref.length : 0;
}

/** Whether every key phrase (one or more words) appears in the reading, on word boundaries. */
export function keyFacts(keys: string[], reading: string): { kept: string[]; lost: string[] } {
  const r = ` ${normalise(reading)} `;
  const kept: string[] = [];
  const lost: string[] = [];
  for (const k of keys) (r.includes(` ${normalise(k)} `) ? kept : lost).push(k);
  return { kept, lost };
}
