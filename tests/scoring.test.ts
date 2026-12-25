import { describe, expect, it } from 'vitest';
import { keyFacts, normalise, wordRecall } from '../scripts/lib.js';

describe('the read-back scoring', () => {
  it('treats contractions and punctuation as the same words', () => {
    expect(normalise("I can't, I DON'T!")).toBe('i cannot i do not');
    expect(normalise('The interpreter cannot keep up.')).toBe('the interpreter cannot keep up');
  });

  it('finds key phrases on word boundaries only', () => {
    expect(keyFacts(['not', 'left out'], 'I do not feel left out.')).toEqual({ kept: ['not', 'left out'], lost: [] });
    expect(keyFacts(['not'], 'Nothing was said.')).toEqual({ kept: [], lost: ['not'] });
    expect(keyFacts(['not'], "I don't know")).toEqual({ kept: ['not'], lost: [] });
  });

  it('counts each word of the answer at most as often as the reading has it', () => {
    expect(wordRecall('the cat and the dog', 'the cat')).toBeCloseTo(2 / 5);
    expect(wordRecall('Please send the agenda early', 'please send the agenda early')).toBe(1);
    expect(wordRecall('', 'anything')).toBe(0);
  });
});
