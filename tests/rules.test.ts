import { describe, expect, it } from 'vitest';
import { buildResults, checkAnswers, checkNewSurvey, resultsCsv, RuleError, signedText } from '../shared/rules.js';
import { SAMPLE, SAMPLE_SEEDS } from '../shared/sample.js';
import type { Answer, PublicSurvey } from '../shared/types.js';

const survey: PublicSurvey = {
  id: 'abcdefgh',
  title: 'T',
  org: 'O',
  intro: '',
  threshold: 3,
  status: 'closed',
  questions: [
    { id: 'q1', kind: 'choice', text: 'Pick', choices: ['A', 'B'] },
    { id: 'q2', kind: 'open', text: 'Say' },
    { id: 'q3', kind: 'open', text: 'More', optional: true },
  ],
};

const openSurvey: PublicSurvey = { ...survey, status: 'open' };

describe('checkNewSurvey', () => {
  it('cleans spaces and numbers the questions', () => {
    const s = checkNewSurvey({ title: '  A   survey ', org: 'Org', questions: [{ kind: 'open', text: ' Why? ' }, { kind: 'choice', text: 'Which', choices: ['x', '', 'y'] }] });
    expect(s.title).toBe('A survey');
    expect(s.questions.map((q) => q.id)).toEqual(['q1', 'q2']);
    expect(s.questions[1].choices).toEqual(['x', 'y']);
    expect(s.threshold).toBe(5);
  });

  it('refuses a threshold below 3, so a single answer can never be shown', () => {
    expect(() => checkNewSurvey({ title: 'A', org: 'B', threshold: 1, questions: [{ kind: 'open', text: 'Q' }] })).toThrow(RuleError);
    expect(() => checkNewSurvey({ title: 'A', org: 'B', threshold: 21, questions: [{ kind: 'open', text: 'Q' }] })).toThrow(RuleError);
  });

  it('refuses empty surveys, unknown kinds and choices with one option', () => {
    expect(() => checkNewSurvey({ title: 'A', org: 'B', questions: [] })).toThrow(/at least one question/);
    expect(() => checkNewSurvey({ title: 'A', org: 'B', questions: [{ kind: 'video' as never, text: 'Q' }] })).toThrow(RuleError);
    expect(() => checkNewSurvey({ title: 'A', org: 'B', questions: [{ kind: 'choice', text: 'Q', choices: ['only'] }] })).toThrow(/two choices/);
    expect(() => checkNewSurvey({ title: '', org: 'B', questions: [{ kind: 'open', text: 'Q' }] })).toThrow(/title/);
  });
});

describe('checkAnswers', () => {
  it('keeps only the words and the choice, and drops everything else that was sent', () => {
    const out = checkAnswers(openSurvey, [
      { questionId: 'q1', choice: 1, mode: 'asl', time: 123 },
      { questionId: 'q2', text: '  hello ', signed: true },
      { questionId: 'zz', text: 'unknown question' },
    ]);
    expect(out).toEqual([
      { questionId: 'q1', choice: 1 },
      { questionId: 'q2', text: 'hello' },
    ]);
  });

  it('asks for required answers and checks the choice range', () => {
    expect(() => checkAnswers(openSurvey, [{ questionId: 'q1', choice: 1 }])).toThrow(/Please answer: Say/);
    expect(() => checkAnswers(openSurvey, [{ questionId: 'q1', choice: 5 }, { questionId: 'q2', text: 'x' }])).toThrow(/choose/);
    expect(() => checkAnswers({ ...survey, status: 'closed' }, [])).toThrow(/closed/);
  });
});

describe('buildResults', () => {
  const r = (n: number): Answer[][] => Array.from({ length: n }, (_, i) => [{ questionId: 'q1', choice: i % 2 }, { questionId: 'q2', text: `answer ${i}` }]);

  it('shows nothing until the threshold is reached', () => {
    expect(buildResults(survey, r(2))).toEqual({ locked: true, count: 2, threshold: 3, open: false });
  });

  it('shows nothing while the survey is open, however many people have answered', () => {
    const res = buildResults(openSurvey, r(20));
    expect(res).toEqual({ locked: true, count: 20, threshold: 3, open: true });
  });

  it('counts choices and lists open answers once the threshold is reached', () => {
    const res = buildResults(survey, r(4));
    if (res.locked) throw new Error('should be open');
    expect(res.questions[0].counts).toEqual([2, 2]);
    expect(res.questions[1].answers).toHaveLength(4);
  });

  it('hides a question that fewer people answered than the threshold', () => {
    const res = buildResults(survey, [...r(3), [{ questionId: 'q3', text: 'only me' }]]);
    if (res.locked) throw new Error('should be open');
    const q3 = res.questions.find((q) => q.questionId === 'q3')!;
    expect(q3.hidden).toBe(true);
    expect(q3.answers).toBeUndefined();
    expect(JSON.stringify(res)).not.toContain('only me');
  });

  it('uses the order it is given, so the server can shuffle', () => {
    const res = buildResults(survey, r(3), (x) => x.slice().reverse());
    if (res.locked) throw new Error('should be open');
    expect(res.questions[1].answers?.[0]).toBe('answer 2');
  });

  it('the demo: its six answers open the results', () => {
    const res = buildResults({ ...SAMPLE, status: 'closed' }, SAMPLE_SEEDS);
    if (res.locked) throw new Error('should be open');
    expect(res.count).toBe(6);
    expect(res.questions.some((q) => q.hidden)).toBe(false);
  });

  it('a question that too few people answered stays hidden, even when the results are open', () => {
    const few = SAMPLE_SEEDS.map((seed, i) => (i < 2 ? seed : seed.filter((a) => a.questionId !== 'q3')));
    const res = buildResults({ ...SAMPLE, status: 'closed' }, few);
    if (res.locked) throw new Error('should be open');
    const q3 = res.questions.find((q) => q.questionId === 'q3');
    expect(q3?.hidden).toBe(true);
    expect(q3?.answers ?? []).toEqual([]);
  });

  it('every sample seed passes the same checks as a real answer', () => {
    for (const seed of SAMPLE_SEEDS) expect(checkAnswers(SAMPLE, seed)).toEqual(seed);
  });
});

describe('signedText', () => {
  it('signs the choices with the question, so nobody has to read them in English', () => {
    expect(signedText(survey.questions[0])).toBe('Pick You can choose: A, or B.');
    expect(signedText(survey.questions[1])).toBe('Say');
  });
});

describe('resultsCsv', () => {
  it('quotes answers and marks hidden questions', () => {
    const res = buildResults(survey, [
      [{ questionId: 'q1', choice: 0 }, { questionId: 'q2', text: 'say "hi", ok' }],
      [{ questionId: 'q1', choice: 0 }, { questionId: 'q2', text: 'b' }],
      [{ questionId: 'q1', choice: 1 }, { questionId: 'q2', text: 'c' }],
    ]);
    const csv = resultsCsv(res);
    expect(csv).toContain('"say ""hi"", ok"');
    expect(csv).toContain('"Pick","A",2');
    expect(csv).toContain('Hidden: fewer than 3 answers');
  });
});
