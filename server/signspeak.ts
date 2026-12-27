import { env } from './env.js';
import { HttpError } from './http.js';

export const API = 'https://api.sign-speak.com/v1';

/**
 * The live call is read by IRIS 5 View, with IRIS 5 Glimpse for the words shown while signing.
 * In our timing runs Glance finished about 5 seconds sooner, but it changed the meaning of the
 * end of the sample answer each time. An answer nobody can ask about later has to be right first.
 */
export const LIVE_MODEL = 'iris.5.view';
export const INTERIM_MODEL = 'iris.5.glimpse';
export const AVATAR_MODEL = 'slg.3.md';
/** Sign-Speak's redesigned male signer. */
export const AVATAR = 'v2-subject-1';
/**
 * The grey of the studio he was filmed in, for clips that a phone plays straight from Sign-Speak. The studio itself
 * looks better, but those files come as H.264 4:4:4 at 30 Mbit/s: many phones can't play them, and one question is 9 MB.
 * The demo's clips and the live call show the studio, because there the video is compressed again.
 */
export const AVATAR_BACKDROP = '#9A9F9C';

export class SignSpeakError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public requestId?: string,
  ) {
    super(message);
  }
}

export function apiKey(): string {
  const key = env('SIGN_SPEAK_API_KEY');
  if (!key) throw new HttpError(503, 'not_configured', 'This copy of Freely has no Sign-Speak key yet.');
  return key;
}

export function hasKey(): boolean {
  return Boolean(env('SIGN_SPEAK_API_KEY'));
}

type Fetch = typeof fetch;
let fetcher: Fetch = (...args) => fetch(...args);
export function setFetchForTests(f: Fetch): void {
  fetcher = f;
}

export async function call<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetcher(`${API}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${apiKey()}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data: unknown = undefined;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!res.ok) {
    const err = (data as { error?: { code?: string; message?: string } } | undefined)?.error;
    throw new SignSpeakError(res.status, err?.code ?? `http_${res.status}`, err?.message ?? 'Sign-Speak did not accept the request.', res.headers.get('request-id') ?? undefined);
  }
  return data as T;
}

export interface ClientSecret {
  client_secret: { value: string; expires_at: number };
  ice_servers: RTCIceServerLike[];
  session: unknown;
}
export interface RTCIceServerLike {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface LiveOptions {
  /** Sign Activity Detection starts and stops recognition when the person signs toward the camera. */
  handsFree: boolean;
  /** Continuous mode locks phrases while the person is still signing. */
  continuous: boolean;
  /** The avatar that signs the answer back, in the same call. */
  readBack: boolean;
}

export function liveSessionConfig(o: LiveOptions) {
  const slr: Record<string, unknown> = {
    model: LIVE_MODEL,
    interim: { model: INTERIM_MODEL, rate_hz: 3 },
    fps: 30,
  };
  if (o.continuous) {
    slr.continuous = true;
    slr.eagerness = 'balanced';
  }
  if (o.handsFree) slr.sign_activity_detection = { enabled: true, autotrigger: true };
  const session: Record<string, unknown> = { modalities: o.readBack ? ['slr', 'slg'] : ['slr'], slr };
  if (o.readBack) {
    // Discourse management may shorten what the avatar signs. Here the person is checking their own words, so nothing may be left out.
    session.slg = { model: AVATAR_MODEL, avatar: AVATAR, size: '480p', fps: 20, discourse_management: false };
  }
  // Sign-Speak accepts only these two fields here, and is not told which survey is being answered.
  const beta = [o.continuous ? 'slr-continuous' : '', o.handsFree ? 'sign-activity-detection' : ''].filter(Boolean).join(', ');
  return { body: { expires_after_seconds: 120, session }, beta };
}

export async function mintClientSecret(o: LiveOptions): Promise<ClientSecret> {
  const { body, beta } = liveSessionConfig(o);
  return call<ClientSecret>('POST', '/realtime/client_secrets', body, beta ? { 'Sign-Speak-Beta': beta } : {});
}

export interface Generation {
  id: string;
  status: 'queued' | 'in_progress' | 'completed' | 'failed' | 'canceled';
  output?: { url?: string; download_url?: string; expires_at?: number } | null;
  segments?: { start: number; end: number; text: string }[];
  error?: { code?: string; message?: string } | null;
}

export async function createGeneration(text: string, idempotencyKey?: string, studio = false): Promise<Generation> {
  return call<Generation>(
    'POST',
    '/sign/generations',
    // REST generation only offers 720p today, so the size is left at its default.
    { model: AVATAR_MODEL, input: { text }, avatar: AVATAR, ...(studio ? {} : { background: 'solid', background_color: AVATAR_BACKDROP }) },
    idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
  );
}

export async function getGeneration(id: string): Promise<Generation> {
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(id)) throw new HttpError(400, 'bad_id', 'That is not a generation id.');
  return call<Generation>('GET', `/sign/generations/${id}`);
}

export function outputUrl(g: Generation): string | undefined {
  const o = g.output as Record<string, unknown> | null | undefined;
  if (!o) return undefined;
  for (const k of ['url', 'download_url']) if (typeof o[k] === 'string') return o[k] as string;
  return undefined;
}

export async function sendFeedback(segmentId: string, rating: 'good' | 'bad', correction?: string): Promise<void> {
  await call('POST', '/feedback', { segment_id: segmentId, rating, ...(correction ? { correction: correction.slice(0, 2000) } : {}) });
}
