import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../server/app.js';
import { resetLimitsForTests } from '../server/limits.js';
import { liveSessionConfig, setFetchForTests } from '../server/signspeak.js';
import { MemoryStore, setStoreForTests } from '../server/store.js';

const calls: { url: string; init?: RequestInit }[] = [];

function fakeSignSpeak(): void {
  setFetchForTests(async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    const body = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
    if (url.endsWith('/realtime/client_secrets')) {
      const sent = JSON.parse(String(init?.body));
      if (sent.session?.slr?.continuous && (init?.headers as Record<string, string>)['Sign-Speak-Beta'] === undefined) {
        return body({ error: { code: 'beta_required', message: 'x' } }, 403);
      }
      return body({ client_secret: { value: 's8k_cs_test', expires_at: 1 }, ice_servers: [{ urls: ['stun:example.org'] }], session: sent.session });
    }
    if (url.endsWith('/sign/generations')) return body({ id: 'slg_123', status: 'queued' }, 202);
    if (url.includes('/sign/generations/slg_123')) return body({ id: 'slg_123', status: 'completed', output: { url: 'https://files.example/v.mp4', expires_at: 1, file_id: 'f' } });
    if (url.endsWith('/feedback')) return body({ ok: true }, 201);
    return body({ error: { code: 'not_found', message: 'no' } }, 404);
  });
}

const req = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  app(new Request(`http://local${path}`, { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }));

beforeEach(() => {
  setStoreForTests(new MemoryStore());
  resetLimitsForTests();
  calls.length = 0;
  process.env.SIGN_SPEAK_API_KEY = 's8k_sk_test';
  delete process.env.JUDGE_PASSCODE;
  fakeSignSpeak();
});

async function makeSurvey(threshold = 3) {
  const res = await req('POST', '/api/surveys', { title: 'Staff survey', org: 'Org', threshold, questions: [{ kind: 'open', text: 'What is hard?' }, { kind: 'choice', text: 'Safe?', choices: ['Yes', 'No'] }] });
  expect(res.status).toBe(201);
  return (await res.json()) as { survey: { id: string }; ownerKey: string };
}

describe('surveys over the API', () => {
  it('takes answers from a whole office that shares one internet address', async () => {
    const { survey } = await makeSurvey(3);
    const statuses = new Set<number>();
    for (let i = 0; i < 120; i++) {
      const r = await req('POST', `/api/surveys/${survey.id}/responses`, { answers: [{ questionId: 'q1', text: `answer ${i}` }, { questionId: 'q2', choice: 0 }] }, { 'x-real-ip': '203.0.113.7' });
      statuses.add(r.status);
    }
    expect([...statuses]).toEqual([201]);
  });

  it('never returns the owner key hash in the public survey', async () => {
    const { survey } = await makeSurvey();
    const res = await req('GET', `/api/surveys/${survey.id}`);
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).not.toContain('ownerHash');
  });

  it('keeps results locked until the survey is closed, and opens them with the owner key only', async () => {
    const { survey, ownerKey } = await makeSurvey(3);
    for (let i = 0; i < 2; i++) {
      const r = await req('POST', `/api/surveys/${survey.id}/responses`, { answers: [{ questionId: 'q1', text: `hard ${i}` }, { questionId: 'q2', choice: 0 }] });
      expect(r.status).toBe(201);
    }
    expect((await req('GET', `/api/surveys/${survey.id}/results`)).status).toBe(403);
    expect((await req('GET', `/api/surveys/${survey.id}/results`, undefined, { 'x-owner-key': 'wrong' })).status).toBe(403);
    const locked = await (await req('GET', `/api/surveys/${survey.id}/results`, undefined, { 'x-owner-key': ownerKey })).json();
    expect(locked).toEqual({ locked: true, count: 2, threshold: 3, open: true });
    await req('POST', `/api/surveys/${survey.id}/responses`, { answers: [{ questionId: 'q1', text: 'hard 2' }, { questionId: 'q2', choice: 1 }] });
    const enough = await (await req('GET', `/api/surveys/${survey.id}/results`, undefined, { 'x-owner-key': ownerKey })).json();
    expect(enough).toEqual({ locked: true, count: 3, threshold: 3, open: true });
    await req('POST', `/api/surveys/${survey.id}/close`, {}, { 'x-owner-key': ownerKey });
    const open = await (await req('GET', `/api/surveys/${survey.id}/results`, undefined, { 'x-owner-key': ownerKey })).json();
    expect(open.locked).toBe(false);
    expect(open.questions[0].answers.sort()).toEqual(['hard 0', 'hard 1', 'hard 2']);
  });

  it('never lets the organisation compare the answers before and after one person', async () => {
    const { survey, ownerKey } = await makeSurvey(3);
    const owner = { 'x-owner-key': ownerKey };
    const answer = (text: string) => req('POST', `/api/surveys/${survey.id}/responses`, { answers: [{ questionId: 'q1', text }, { questionId: 'q2', choice: 0 }] });
    const results = async () => (await req('GET', `/api/surveys/${survey.id}/results`, undefined, owner)).text();
    // Closed too early: nothing was seen, so it may go on.
    await answer('one');
    await req('POST', `/api/surveys/${survey.id}/close`, {}, owner);
    expect(await results()).not.toContain('one');
    expect((await req('POST', `/api/surveys/${survey.id}/close`, { open: true }, owner)).status).toBe(200);
    for (const t of ['two', 'three', 'four']) expect(await results(), await (await answer(t)).text()).not.toMatch(/one|two|three|four/);
    // Closed with enough answers: they can be read, and nobody can be added to them.
    await req('POST', `/api/surveys/${survey.id}/close`, {}, owner);
    const read = await results();
    expect(read).toContain('four');
    expect((await req('POST', `/api/surveys/${survey.id}/close`, { open: true }, owner)).status).toBe(409);
    expect((await answer('five')).status).toBe(400);
    expect(JSON.parse(await results()).count).toBe(4);
  });

  it.each(['reply', 'reopen'])('stays closed for good once it was read, even when a slow "%s" request lands afterwards', async (slow) => {
    const store = new MemoryStore();
    setStoreForTests(store);
    const { survey, ownerKey } = await makeSurvey(3);
    const owner = { 'x-owner-key': ownerKey };
    const url = `/api/surveys/${survey.id}`;
    const answer = (text: string) => req('POST', `${url}/responses`, { answers: [{ questionId: 'q1', text }, { questionId: 'q2', choice: 0 }] });
    for (const t of ['a1', 'a2', 'a3']) await answer(t);
    const set = store.set.bind(store);
    let waiting = true;
    // The slow request read the survey while it was open. It saves only after the answers were read.
    store.set = async (k, v, ttl) => {
      if (waiting && k.startsWith('survey:')) {
        waiting = false;
        await req('POST', `${url}/close`, {}, owner);
        expect(await (await req('GET', `${url}/results`, undefined, owner)).text()).toContain('a3');
      }
      return set(k, v, ttl);
    };
    if (slow === 'reply') await req('POST', `${url}/reply`, { text: 'Thank you.' }, owner);
    else await req('POST', `${url}/close`, { open: true }, owner);
    if (waiting) {
      waiting = false;
      await req('POST', `${url}/close`, {}, owner);
      await req('GET', `${url}/results`, undefined, owner);
    }
    expect((await (await req('GET', url)).json()).status).toBe('closed');
    expect((await answer('late')).status).toBe(400);
    await req('POST', `${url}/close`, {}, owner);
    const after = await (await req('GET', `${url}/results`, undefined, owner)).json();
    expect(after.count).toBe(3);
    expect(JSON.stringify(after)).not.toContain('late');
  });

  it('leaves out an answer that arrives at the moment of closing, and says so', async () => {
    const store = new MemoryStore();
    setStoreForTests(store);
    const { survey, ownerKey } = await makeSurvey(3);
    const owner = { 'x-owner-key': ownerKey };
    const answer = (text: string) => req('POST', `/api/surveys/${survey.id}/responses`, { answers: [{ questionId: 'q1', text }, { questionId: 'q2', choice: 0 }] });
    for (const t of ['a1', 'a2', 'a3']) await answer(t);
    const push = store.rpush.bind(store);
    store.rpush = async (k, v) => {
      if (k.startsWith('responses:')) await req('POST', `/api/surveys/${survey.id}/close`, {}, owner);
      return push(k, v);
    };
    expect((await answer('late')).status).toBe(409);
    const res = await (await req('GET', `/api/surveys/${survey.id}/results`, undefined, owner)).json();
    expect(res.count).toBe(3);
    expect(JSON.stringify(res)).not.toContain('late');
  });

  it('tells the person how many people have answered', async () => {
    const { survey } = await makeSurvey(3);
    const r = await req('POST', `/api/surveys/${survey.id}/responses`, { answers: [{ questionId: 'q1', text: 'x' }, { questionId: 'q2', choice: 0 }] });
    expect((await r.json()).count).toBe(1);
  });

  it('stores no fields beyond the words and choices, whatever the browser sends', async () => {
    const store = new MemoryStore();
    setStoreForTests(store);
    const { survey } = await makeSurvey();
    await req('POST', `/api/surveys/${survey.id}/responses`, { answers: [{ questionId: 'q1', text: 'x', how: 'signed', video: 'data:...' }, { questionId: 'q2', choice: 0, time: 5 }] });
    const stored = await store.lrange(`responses:${survey.id}`);
    expect(stored).toEqual([JSON.stringify([{ questionId: 'q1', text: 'x' }, { questionId: 'q2', choice: 0 }])]);
  });

  it('the sample stores nothing on the server', async () => {
    const store = new MemoryStore();
    setStoreForTests(store);
    const r = await req('POST', '/api/surveys/sample/responses', {
      answers: [{ questionId: 'q1', choice: 0 }, { questionId: 'q2', text: 'a' }, { questionId: 'q3', text: 'b' }],
    });
    expect(r.status).toBe(201);
    expect((await r.json()).kept).toBe(false);
    expect(await store.lrange('responses:sample')).toEqual([]);
  });

  it('closing a survey stops new answers', async () => {
    const { survey, ownerKey } = await makeSurvey();
    expect((await req('POST', `/api/surveys/${survey.id}/close`, {}, { 'x-owner-key': ownerKey })).status).toBe(200);
    const r = await req('POST', `/api/surveys/${survey.id}/responses`, { answers: [{ questionId: 'q1', text: 'x' }, { questionId: 'q2', choice: 0 }] });
    expect(r.status).toBe(400);
  });
});

describe('the live call', () => {
  it('asks Sign-Speak for continuous reading, the read-back avatar, and no microphone modality', async () => {
    const res = await req('POST', '/api/call', { surveyId: 'sample', mode: 'sample' });
    expect(res.status).toBe(200);
    const ticket = await res.json();
    expect(ticket.clientSecret).toBe('s8k_cs_test');
    const sent = JSON.parse(String(calls[0].init?.body));
    expect(sent.session.modalities).toEqual(['slr', 'slg']);
    expect(sent.session.modalities).not.toContain('asr');
    expect(sent.session.slr.model).toBe('iris.5.view');
    expect(sent.session.slr.continuous).toBe(true);
    expect((calls[0].init?.headers as Record<string, string>)['Sign-Speak-Beta']).toContain('slr-continuous');
  });

  it('needs the passcode for the camera when one is set, but not for the signed sample', async () => {
    process.env.JUDGE_PASSCODE = 'open-sesame';
    expect((await req('POST', '/api/call', { surveyId: 'sample', mode: 'camera' })).status).toBe(403);
    expect((await req('POST', '/api/call', { surveyId: 'sample', mode: 'camera', passcode: 'open-sesame' })).status).toBe(200);
    expect((await req('POST', '/api/call', { surveyId: 'sample', mode: 'sample' })).status).toBe(200);
  });

  it('says so in a sentence when there is no key', async () => {
    delete process.env.SIGN_SPEAK_API_KEY;
    const res = await req('POST', '/api/call', { surveyId: 'sample', mode: 'sample' });
    expect(res.status).toBe(503);
    expect((await res.json()).error.message).toMatch(/no Sign-Speak key/);
  });

  it('hands-free adds Sign Activity Detection with its beta header', () => {
    const { body, beta } = liveSessionConfig({ handsFree: true, continuous: true, readBack: false });
    // The real service refuses any other field with 400 invalid_parameter.
    expect(Object.keys(body).sort()).toEqual(['expires_after_seconds', 'session']);
    expect(beta).toBe('slr-continuous, sign-activity-detection');
    expect((body.session.slr as Record<string, unknown>).sign_activity_detection).toEqual({ enabled: true, autotrigger: true });
    expect(body.session.modalities).toEqual(['slr']);
  });
});

describe('the avatar and feedback', () => {
  it('lets anyone sign a sample answer, but only the owner sign answers of a real survey', async () => {
    expect((await req('POST', '/api/sign', { text: 'hello', surveyId: 'sample' })).status).toBe(202);
    const { survey, ownerKey } = await makeSurvey();
    expect((await req('POST', '/api/sign', { text: 'hello', surveyId: survey.id })).status).toBe(403);
    expect((await req('POST', '/api/sign', { text: 'hello', surveyId: survey.id }, { 'x-owner-key': ownerKey })).status).toBe(202);
    const g = await (await req('GET', '/api/sign/slg_123')).json();
    expect(g).toEqual({ status: 'completed', url: 'https://files.example/v.mp4' });
  });

  it('sends the corrected words with the last segment only', async () => {
    const res = await req('POST', '/api/feedback', { segmentIds: ['seg_a', 'seg_b', 'not-a-seg'], rating: 'bad', correction: 'the right words' });
    expect((await res.json()).sent).toBe(2);
    const bodies = calls.filter((c) => c.url.endsWith('/feedback')).map((c) => JSON.parse(String(c.init?.body)));
    expect(bodies).toEqual([
      { segment_id: 'seg_a', rating: 'bad' },
      { segment_id: 'seg_b', rating: 'bad', correction: 'the right words' },
    ]);
  });
});
