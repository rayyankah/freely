import { buildResults, checkAnswers, checkNewSurvey, LIMITS, RuleError } from '../shared/rules.js';
import { SAMPLE, SAMPLE_ID, SAMPLE_SEEDS } from '../shared/sample.js';
import type { Answer, NewSurveyInput, PublicSurvey, Reply, Results } from '../shared/types.js';
import { HttpError } from './http.js';
import { hashKey, ownerKey, sameHash, shortId, shuffled } from './ids.js';
import type { Store } from './store.js';

interface StoredSurvey extends PublicSurvey {
  ownerHash: string;
  /** How many answers there were when the survey closed. Later ones are never shown. */
  closedCount?: number;
}

const surveyKey = (id: string) => `survey:${id}`;
const responsesKey = (id: string) => `responses:${id}`;

function validId(id: string): boolean {
  return id === SAMPLE_ID || /^[a-z0-9]{6,16}$/.test(id);
}

export function publicView(s: StoredSurvey | PublicSurvey): PublicSurvey {
  const { ownerHash: _hash, closedCount: _count, ...rest } = s as StoredSurvey;
  return rest;
}

export async function loadSurvey(store: Store, id: string): Promise<StoredSurvey> {
  if (!validId(id)) throw new HttpError(404, 'not_found', 'There is no survey at this link.');
  if (id === SAMPLE_ID) return { ...SAMPLE, ownerHash: '' };
  const raw = await store.get(surveyKey(id));
  if (!raw) throw new HttpError(404, 'not_found', 'There is no survey at this link. It may have been typed wrong.');
  return JSON.parse(raw) as StoredSurvey;
}

async function saveSurvey(store: Store, s: StoredSurvey): Promise<void> {
  await store.set(surveyKey(s.id), JSON.stringify(s));
}

function checkOwner(s: StoredSurvey, key: string | null | undefined): void {
  if (s.sample) throw new HttpError(403, 'sample', 'The sample survey cannot be changed.');
  if (!key || !sameHash(key, s.ownerHash)) throw new HttpError(403, 'not_owner', 'This link does not open the results. Use the owner link you got when the survey was made.');
}

function toHttp(err: unknown): never {
  if (err instanceof RuleError) throw new HttpError(400, 'invalid', err.message);
  throw err;
}

export async function createSurvey(store: Store, input: NewSurveyInput): Promise<{ survey: PublicSurvey; ownerKey: string }> {
  let clean;
  try {
    clean = checkNewSurvey(input);
  } catch (err) {
    toHttp(err);
  }
  const key = ownerKey();
  const survey: StoredSurvey = { ...clean, id: shortId(10), status: 'open', reply: null, ownerHash: hashKey(key) };
  await saveSurvey(store, survey);
  return { survey: publicView(survey), ownerKey: key };
}

/** Stores one person's answers and returns exactly what was stored, for the receipt. The sample stores nothing. */
export async function addResponse(store: Store, id: string, raw: unknown): Promise<{ stored: Answer[]; kept: boolean; count?: number }> {
  const s = await loadSurvey(store, id);
  let answers: Answer[];
  try {
    answers = checkAnswers(s, raw);
  } catch (err) {
    toHttp(err);
  }
  if (s.sample) return { stored: answers, kept: false };
  const count = await store.rpush(responsesKey(id), JSON.stringify(answers));
  const now = await loadSurvey(store, id);
  if (now.status === 'closed' && count > (now.closedCount ?? 0)) throw new HttpError(409, 'closed', 'This survey closed while you were sending, so your answers will not be read.');
  return { stored: answers, kept: true, count };
}

export async function getResults(store: Store, id: string, key: string | null): Promise<Results & { madeUp?: boolean }> {
  const s = await loadSurvey(store, id);
  if (s.sample) return { ...buildResults({ ...s, status: 'closed' }, SAMPLE_SEEDS, shuffled), madeUp: true };
  checkOwner(s, key);
  const raw = await store.lrange(responsesKey(id));
  const responses = raw.slice(0, s.closedCount ?? raw.length).map((r) => JSON.parse(r) as Answer[]);
  return buildResults(s, responses, shuffled);
}

export async function ownerSurvey(store: Store, id: string, key: string | null): Promise<PublicSurvey & { count: number }> {
  const s = await loadSurvey(store, id);
  checkOwner(s, key);
  return { ...publicView(s), count: await store.llen(responsesKey(id)) };
}

export async function closeSurvey(store: Store, id: string, key: string | null, open = false): Promise<PublicSurvey> {
  const s = await loadSurvey(store, id);
  checkOwner(s, key);
  // Once the answers can be read, the survey stays closed. A new answer could be told apart from the ones already seen.
  if (open && s.status === 'closed' && (await store.llen(responsesKey(id))) >= s.threshold) {
    throw new HttpError(409, 'already_read', 'The answers can be read now, so this survey stays closed. A new answer would stand out from the others. You can make a new survey instead.');
  }
  if (!open && s.status === 'closed') return publicView(s);
  s.status = open ? 'open' : 'closed';
  s.closedCount = undefined;
  await saveSurvey(store, s);
  if (!open) {
    s.closedCount = await store.llen(responsesKey(id));
    await saveSurvey(store, s);
  }
  return publicView(s);
}

export async function setReply(store: Store, id: string, key: string | null, text: string, generationId?: string): Promise<Reply> {
  const s = await loadSurvey(store, id);
  checkOwner(s, key);
  const clean = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
  if (!clean) throw new HttpError(400, 'invalid', 'Write the reply first.');
  if (clean.length > LIMITS.intro) throw new HttpError(400, 'invalid', `A reply can be at most ${LIMITS.intro} characters.`);
  s.reply = { text: clean, asl: generationId ? { generationId } : undefined };
  await saveSurvey(store, s);
  return s.reply;
}

export async function setQuestionAsl(store: Store, id: string, key: string | null, questionId: string, generationId: string): Promise<PublicSurvey> {
  const s = await loadSurvey(store, id);
  checkOwner(s, key);
  const q = s.questions.find((x) => x.id === questionId);
  if (q) q.asl = { generationId };
  else if (questionId === 'welcome') s.welcome = { generationId };
  else throw new HttpError(404, 'not_found', 'There is no such question.');
  await saveSurvey(store, s);
  return publicView(s);
}
