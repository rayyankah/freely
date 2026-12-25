import { describe, expect, it } from 'vitest';
import { Transcript } from '../src/live/transcript.js';

describe('Transcript', () => {
  it('replaces the phrases of an utterance with each continuous update', () => {
    const t = new Transcript();
    t.delta({ item_id: 'a', segments: [{ id: 's1', text: 'People talk', status: 'tentative' }] });
    t.delta({
      item_id: 'a',
      segments: [
        { id: 's1', text: 'People talk over each other,', status: 'final' },
        { id: 's2', text: 'so the interpreter', status: 'tentative' },
      ],
    });
    expect(t.text()).toBe('People talk over each other, so the interpreter');
    expect(t.segments().map((s) => s.status)).toEqual(['final', 'tentative']);
    expect(t.pending()).toBe(true);
  });

  it('locks everything when the utterance is done, and keeps segment ids for feedback', () => {
    const t = new Transcript();
    t.delta({ item_id: 'a', text: 'hello' });
    t.done({ item_id: 'a', text: 'Hello there.', segments: [{ id: 'seg_1', text: 'Hello there.' }], confidence: 0.7 });
    expect(t.finalText()).toBe('Hello there.');
    expect(t.segmentIds()).toEqual(['seg_1']);
    expect(t.lowestConfidence()).toBe(0.7);
    expect(t.pending()).toBe(false);
  });

  it('joins several utterances in order, and ignores late deltas for a finished one', () => {
    const t = new Transcript();
    t.done({ item_id: 'a', text: 'First.' });
    t.delta({ item_id: 'b', text: 'Second' });
    t.delta({ item_id: 'a', text: 'late noise' });
    expect(t.text()).toBe('First. Second');
    t.done({ item_id: 'b', text: 'Second part.', confidence: 0.2 });
    expect(t.finalText()).toBe('First. Second part.');
    expect(t.lowestConfidence()).toBe(0.2);
  });

  it('treats empty readings as nothing seen', () => {
    const t = new Transcript();
    t.delta({ item_id: 'a', text: '   ' });
    t.done({ item_id: 'a', text: '' });
    expect(t.isEmpty()).toBe(true);
    t.reset();
    expect(t.items).toEqual([]);
  });
});
