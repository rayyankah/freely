import type { NewSurveyInput } from '../shared/types.js';
import { signedText } from '../shared/rules.js';
import { env } from './env.js';
import { fail, HttpError, json, readJson } from './http.js';
import { perDay, perVisitor } from './limits.js';
import {
  createGeneration,
  getGeneration,
  hasKey,
  LIVE_MODEL,
  mintClientSecret,
  outputUrl,
  sendFeedback,
  SignSpeakError,
} from './signspeak.js';
import { getStore } from './store.js';
import { addResponse, closeSurvey, createSurvey, getResults, loadSurvey, ownerSurvey, publicView, setQuestionAsl, setReply } from './surveys.js';

/** Turns Sign-Speak's error codes into sentences a respondent can act on. */
function fromSignSpeak(err: SignSpeakError): Response {
  const said: Record<string, string> = {
    insufficient_credits: 'Freely has used up its Sign-Speak credit for now. You can type your answer instead.',
    account_suspended: 'Freely cannot reach Sign-Speak right now. You can type your answer instead.',
    quota_exceeded: 'Freely has used its Sign-Speak allowance for now. You can type your answer instead.',
    rate_limited: 'Sign-Speak is getting many requests. Please try again in a minute.',
    overloaded: 'Sign-Speak is busy right now. Please try again in a minute, or type your answer.',
    realtime_disabled: 'Live reading is switched off for this copy of Freely. You can type your answer instead.',
    beta_required: 'A live feature is not available. Please try again.',
  };
  const status = err.status === 402 || err.status === 429 || err.status === 503 ? err.status : 502;
  return fail(status, err.code, said[err.code] ?? `Sign-Speak could not do this (${err.code}). Please try again, or type your answer.`);
}

function ownerKeyOf(request: Request): string | null {
  return request.headers.get('x-owner-key');
}

function routeOf(request: Request): { path: string[]; url: URL } {
  const url = new URL(request.url, 'http://localhost');
  let p = url.pathname;
  if (!p.startsWith('/api/') && url.searchParams.has('path')) p = `/api/${url.searchParams.get('path')}`;
  return { path: p.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent), url };
}

async function handle(request: Request): Promise<Response> {
  const store = getStore();
  const { path } = routeOf(request);
  const method = request.method.toUpperCase();
  const [a, b, c] = path;

  if (a === 'health' && method === 'GET') {
    return json({ ok: true, signSpeak: hasKey(), store: store.kind, model: LIVE_MODEL, passcode: Boolean(env('JUDGE_PASSCODE')) });
  }

  if (a === 'surveys') {
    if (!b && method === 'POST') {
      perVisitor(request, 'create', 40, 3600);
      const input = await readJson<NewSurveyInput>(request);
      const made = await createSurvey(store, input);
      return json(made, 201);
    }
    if (b && !c && method === 'GET') return json(publicView(await loadSurvey(store, b)));
    if (b && c === 'responses' && method === 'POST') {
      // A whole office can share one address, so this only stops floods.
      perVisitor(request, 'respond', 500, 3600);
      const body = await readJson<{ answers?: unknown }>(request);
      return json(await addResponse(store, b, body.answers), 201);
    }
    if (b && c === 'results' && method === 'GET') return json(await getResults(store, b, ownerKeyOf(request)));
    if (b && c === 'owner' && method === 'GET') return json(await ownerSurvey(store, b, ownerKeyOf(request)));
    if (b && c === 'close' && method === 'POST') {
      const body = await readJson<{ open?: boolean }>(request).catch(() => ({}) as { open?: boolean });
      return json(await closeSurvey(store, b, ownerKeyOf(request), Boolean(body.open)));
    }
    if (b && c === 'reply' && method === 'POST') {
      const body = await readJson<{ text?: string }>(request);
      await ownerSurvey(store, b, ownerKeyOf(request));
      let generationId: string | undefined;
      if (hasKey() && body.text) {
        perVisitor(request, 'sign', 20, 3600);
        await perDay(store, 'signs', 150);
        generationId = (await createGeneration(String(body.text).slice(0, 600))).id;
      }
      return json(await setReply(store, b, ownerKeyOf(request), String(body.text ?? ''), generationId));
    }
    if (b && c === 'asl' && method === 'POST') {
      // Makes the signed version of every question that has none yet.
      const s = await ownerSurvey(store, b, ownerKeyOf(request));
      perVisitor(request, 'sign', 20, 3600);
      let survey = s as Awaited<ReturnType<typeof setQuestionAsl>>;
      for (const q of s.questions) {
        if (q.asl?.generationId || q.asl?.file) continue;
        await perDay(store, 'signs', 150);
        const g = await createGeneration(signedText(q), `${b}-${q.id}`);
        survey = await setQuestionAsl(store, b, ownerKeyOf(request), q.id, g.id);
      }
      if (!s.welcome) {
        await perDay(store, 'signs', 150);
        const g = await createGeneration(`${s.org} asks for your answers. ${s.intro} ${s.org} gets your words and never your video.`.replace(/\s+/g, ' '), `${b}-welcome`);
        survey = await setQuestionAsl(store, b, ownerKeyOf(request), 'welcome', g.id);
      }
      return json(publicView(survey));
    }
  }

  if (a === 'call' && method === 'POST') {
    const body = await readJson<{ surveyId?: string; mode?: string; passcode?: string; handsFree?: boolean }>(request);
    const survey = await loadSurvey(store, String(body.surveyId ?? ''));
    if (survey.status !== 'open') throw new HttpError(409, 'closed', 'This survey is closed.');
    const mode = body.mode === 'camera' ? 'camera' : 'sample';
    const passcode = env('JUDGE_PASSCODE');
    if (mode === 'camera' && passcode && body.passcode !== passcode) {
      throw new HttpError(403, 'passcode', 'Answering with your own camera needs the passcode from the submission form, for now. The signed sample works without it.');
    }
    perVisitor(request, 'call', 12, 600);
    await perDay(store, 'calls', 400);
    const handsFree = mode === 'camera' && Boolean(body.handsFree);
    try {
      const secret = await mintClientSecret({ handsFree, continuous: true, readBack: true, surveyId: survey.id });
      return json({ clientSecret: secret.client_secret.value, expiresAt: secret.client_secret.expires_at, iceServers: secret.ice_servers ?? [], handsFree, continuous: true });
    } catch (err) {
      // Continuous mode and hands-free start are previews. If either is refused, open a plain call.
      if (err instanceof SignSpeakError && (err.code === 'beta_required' || err.code === 'invalid_parameter' || err.code === 'unknown_beta')) {
        const secret = await mintClientSecret({ handsFree: false, continuous: false, readBack: true, surveyId: survey.id });
        return json({ clientSecret: secret.client_secret.value, expiresAt: secret.client_secret.expires_at, iceServers: secret.ice_servers ?? [], handsFree: false, continuous: false });
      }
      throw err;
    }
  }

  if (a === 'feedback' && method === 'POST') {
    perVisitor(request, 'feedback', 40, 3600);
    const body = await readJson<{ segmentIds?: unknown; rating?: string; correction?: string }>(request);
    const ids = (Array.isArray(body.segmentIds) ? body.segmentIds : []).filter((x): x is string => typeof x === 'string' && /^seg_[A-Za-z0-9_-]{1,80}$/.test(x)).slice(0, 20);
    if (!ids.length) throw new HttpError(400, 'invalid', 'There is nothing to send.');
    const rating = body.rating === 'good' ? 'good' : 'bad';
    // A correction belongs to the whole answer, so it is sent with the last segment only.
    for (let i = 0; i < ids.length; i++) {
      await sendFeedback(ids[i], rating, i === ids.length - 1 && rating === 'bad' ? String(body.correction ?? '') : undefined);
    }
    return json({ sent: ids.length });
  }

  if (a === 'sign') {
    if (!b && method === 'POST') {
      // The avatar signs one answer for the owner, so staff who prefer ASL can watch it.
      const body = await readJson<{ text?: string; surveyId?: string }>(request);
      await ownerSurvey(store, String(body.surveyId ?? ''), ownerKeyOf(request)).catch(async (err) => {
        // The sample's made-up answers may be signed by anyone.
        if (String(body.surveyId) !== 'sample') throw err;
      });
      const text = String(body.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 2000);
      if (!text) throw new HttpError(400, 'invalid', 'There is no text to sign.');
      perVisitor(request, 'sign', 20, 3600);
      await perDay(store, 'signs', 150);
      const g = await createGeneration(text);
      return json({ generationId: g.id, status: g.status }, 202);
    }
    if (b && method === 'GET') {
      const g = await getGeneration(b);
      const url = outputUrl(g);
      return json({ status: g.status, url: g.status === 'completed' ? url : undefined, error: g.error?.message });
    }
  }

  throw new HttpError(404, 'no_route', 'There is nothing here.');
}

/** The whole server: a Web Request in, a Web Response out. Used by Vercel, by `npm start` and by the tests. */
export async function app(request: Request): Promise<Response> {
  try {
    return await handle(request);
  } catch (err) {
    if (err instanceof HttpError) return fail(err.status, err.code, err.message);
    if (err instanceof SignSpeakError) return fromSignSpeak(err);
    console.error('Unexpected error', err instanceof Error ? err.message : err);
    return fail(500, 'server_error', 'Something went wrong on our side. Please try again.');
  }
}
