import { createHash, randomBytes } from 'node:crypto';
import { env } from './env.js';
import { HttpError } from './http.js';
import { today } from './ids.js';
import type { Store } from './store.js';

// The salt lives only in memory and changes with every server start, so the hashes below
// cannot be turned back into addresses and are never written anywhere.
const salt = randomBytes(16).toString('hex');
const hits = new Map<string, number[]>();

function visitor(request: Request): string {
  const ip = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  return createHash('sha256').update(salt + ip).digest('hex').slice(0, 16);
}

/** A per-visitor limit kept in memory only: `max` requests per `windowSeconds`. */
export function perVisitor(request: Request, bucket: string, max: number, windowSeconds: number): void {
  const key = `${bucket}:${visitor(request)}`;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowSeconds * 1000);
  if (recent.length >= max) {
    throw new HttpError(429, 'slow_down', 'That was a lot of requests in a short time. Please wait a few minutes and try again.');
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear();
}

/** A limit for the whole site per day, so that a public link cannot use up the Sign-Speak credit. */
export async function perDay(store: Store, bucket: 'calls' | 'signs', fallback: number): Promise<void> {
  const name = bucket === 'calls' ? 'DAILY_CALL_LIMIT' : 'DAILY_SIGN_LIMIT';
  const max = Number(env(name) ?? fallback) || fallback;
  const n = await store.incr(`count:${bucket}:${today()}`, 60 * 60 * 48);
  if (n > max) {
    throw new HttpError(429, 'daily_limit', 'Freely has reached its limit of live readings for today. You can still type your answers.');
  }
}

export function resetLimitsForTests(): void {
  hits.clear();
}
