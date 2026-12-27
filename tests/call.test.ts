import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveCall } from '../src/live/call.js';

/** Feeds made-up events, shaped like the ones in Sign-Speak's contract, to the call. Nothing goes over the network. */
function makeCall() {
  const said: string[] = [];
  const call = new LiveCall({ clientSecret: 's8k_cs_test', iceServers: [], handsFree: false } as never, {} as MediaStreamTrack, {
    state: (s) => said.push(s),
    words: () => undefined,
    readBack: (p) => said.push(`avatar ${p}`),
    error: (m, fatal) => said.push(`${fatal ? 'stopped' : 'note'}: ${m}`),
  });
  const get = (type: string, more: object = {}) => (call as unknown as { handle(e: object): void }).handle({ type, event_id: 'e', ...more });
  return { call, said, get };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('LiveCall', () => {
  it('goes from the waiting room to the last words', () => {
    const { call, said, get } = makeCall();
    get('session.waiting', { queue_position: 2 });
    get('session.admitted');
    call.stopSigning();
    get('slr.transcript.done', { item_id: 'a', text: 'Hello.', segments: [{ id: 'seg_1', start: 0, end: 1, text: 'Hello.' }], confidence: 0.6 });
    expect(said).toEqual(['waiting', 'ready', 'reading', 'ready']);
    expect(call.transcript.text()).toBe('Hello.');
    vi.advanceTimersByTime(60_000);
    expect(said).toHaveLength(4);
  });

  it('keeps the words it already has when the last ones never come', () => {
    const { call, said, get } = makeCall();
    get('session.admitted');
    get('slr.transcript.delta', { item_id: 'a', text: 'People talk over', segments: [{ id: 's', start: 0, end: 1, text: 'People talk over', status: 'tentative' }] });
    call.stopSigning();
    vi.advanceTimersByTime(31_000);
    expect(said).toEqual(['ready', 'reading', 'ready']);
    expect(call.transcript.text()).toBe('People talk over');
  });

  it('says so, instead of waiting for ever, when nothing was read and no answer comes', () => {
    const { call, said } = makeCall();
    call.stopSigning();
    vi.advanceTimersByTime(31_000);
    expect(said.some((s) => s.startsWith('stopped: Sign-Speak did not send the last words'))).toBe(true);
    expect(said).toContain('failed');
  });

  it('says that the avatar has finished once, after its last sentence', () => {
    const { said, get } = makeCall();
    for (const id of ['r1', 'r2']) {
      get('slg.render.started', { item_id: id });
      vi.advanceTimersByTime(4000);
      get('slg.render.done', { item_id: id, status: 'completed' });
      vi.advanceTimersByTime(500);
    }
    vi.advanceTimersByTime(2000);
    expect(said.filter((s) => s === 'avatar done')).toHaveLength(1);
    expect(said[said.length - 1]).toBe('avatar done');
  });

  it('explains that the credit is used up', () => {
    const { said, get } = makeCall();
    get('error', { fatal: true, error: { type: 'invalid_request_error', code: 'insufficient_credits', message: 'x' } });
    expect(said[0]).toContain('You can type your answer instead');
  });
});
