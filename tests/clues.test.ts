import { describe, expect, it } from 'vitest';
import { asksWhoYouAre, cluesIn, explain, findClues } from '../shared/clues.js';
import { SAMPLE, SAMPLE_ANSWERS, SAMPLE_SEEDS } from '../shared/sample.js';

const words = (t: string) => findClues(t).map((c) => `${c.kind}:${c.text}`);

describe('words that could name a person', () => {
  it.each([
    ['People talk over each other, so the interpreter cannot keep up.', ['deaf:interpreter']],
    ['My manager Maria never looks at me.', ['name:Maria']],
    ["I asked Tom's team twice.", ['name:Tom']],
    ['I am the only Deaf person here.', ['only:I am the only Deaf person']],
    ['Write to me at sam@example.org or +1 604 555 0100.', ['contact:sam@example.org', 'contact:+1 604 555 0100']],
    ['My wife works here too.', ['life:My wife']],
    ['I have worked here since 2014.', ['life:since 2014']],
    ["I'm the only woman on the night shift.", ["only:I'm the only woman"]],
    ['I use a wheelchair and the ramp is broken.', ['life:wheelchair']],
    ["As a single mother I can't stay late.", ['life:single mother']],
    ['I work in the archive on Tuesdays with Mrs Lee.', ['life:I work in the archive', 'name:Lee']],
  ])('%s', (text, want) => expect(words(text)).toEqual(want));

  it.each([
    'Send the agenda a day early.',
    'Meetings run long and nobody writes down the decisions.',
    'On Monday I get the slides in English. In January it was better.',
    'We meet on Zoom. HR should write it down.',
    'One person speaks at a time.',
    'I work in the evening, and the meetings are in the morning.',
    '',
  ])('finds nothing in: %s', (text) => expect(words(text)).toEqual([]));

  it('marks the exact place, also with curly apostrophes', () => {
    const text = 'I\u2019m the only woman, and Aisha knows.';
    for (const c of findClues(text)) expect(text.slice(c.start, c.end)).toBe(c.text);
    expect(words(text)).toEqual(['only:I\u2019m the only woman', 'name:Aisha']);
  });

  it('gives one reason for each kind, in grammatical sentences', () => {
    expect(explain(findClues('Tom and Maria said so. Ask Maria.'))).toEqual(['"Maria" looks like a name.']);
    expect(explain(findClues('I told Tom and Maria.'))).toEqual(['"Tom" and "Maria" look like names.']);
    expect(explain(findClues('Call the interpreter.'))[0]).toContain('"interpreter" shows that you\'re Deaf');
  });

  it('leaves out words that the survey itself uses', () => {
    const text = SAMPLE_ANSWERS.q2.text;
    expect(cluesIn(SAMPLE, text).map((c) => c.text)).toEqual(['interpreter']);
    const about = { ...SAMPLE, questions: [{ id: 'q1', kind: 'open' as const, text: 'Could you get an interpreter from Riverside?' }] };
    expect(cluesIn(about, 'The interpreter from Riverside was late.')).toEqual([]);
    expect(cluesIn(about, 'The interpreter was Maria.').map((c) => c.text)).toEqual(['Maria']);
  });

  it('never fails on strange input', () => {
    for (const t of ['\u0000', '😀'.repeat(50), 'A'.repeat(2000), 'ÉCOLE École', ...SAMPLE_SEEDS.flat().map((a) => a.text ?? '')]) {
      for (const c of findClues(t)) expect(t.slice(c.start, c.end)).toBe(c.text);
    }
  });

  it('notices questions that ask who somebody is', () => {
    expect(asksWhoYouAre('What is your name?')).toBe(true);
    expect(asksWhoYouAre('Which team are you in?')).toBe(true);
    expect(asksWhoYouAre('What should we change first?')).toBe(false);
  });
});
