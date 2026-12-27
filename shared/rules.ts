import type { Answer, NewSurveyInput, PublicSurvey, Question, QuestionResult, Results } from './types.js';

export const LIMITS = {
  title: 120,
  org: 80,
  intro: 600,
  questions: 10,
  questionText: 300,
  choices: 6,
  choiceText: 80,
  answerText: 2000,
  thresholdMin: 3,
  thresholdMax: 20,
  thresholdDefault: 5,
} as const;

export class RuleError extends Error {
  constructor(
    public field: string,
    message: string,
  ) {
    super(message);
  }
}

function clean(value: unknown, max: number, field: string, required = true): string {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (required && !text) throw new RuleError(field, `Please fill in ${field}.`);
  if (text.length > max) throw new RuleError(field, `${field} can be at most ${max} characters.`);
  return text;
}

/** Checks a new survey and returns a clean copy. Throws RuleError with a sentence a person can act on. */
export function checkNewSurvey(input: NewSurveyInput): Omit<PublicSurvey, 'id' | 'status'> {
  if (!input || typeof input !== 'object') throw new RuleError('survey', 'The survey is empty.');
  const title = clean(input.title, LIMITS.title, 'the title');
  const org = clean(input.org, LIMITS.org, 'the organisation');
  const intro = clean(input.intro ?? '', LIMITS.intro, 'the introduction', false);
  const threshold = Math.round(Number(input.threshold ?? LIMITS.thresholdDefault));
  if (!Number.isFinite(threshold) || threshold < LIMITS.thresholdMin || threshold > LIMITS.thresholdMax) {
    throw new RuleError('threshold', `Results must stay hidden until at least ${LIMITS.thresholdMin} and at most ${LIMITS.thresholdMax} people have answered.`);
  }
  const list = Array.isArray(input.questions) ? input.questions : [];
  if (list.length < 1) throw new RuleError('questions', 'Add at least one question.');
  if (list.length > LIMITS.questions) throw new RuleError('questions', `A survey can have at most ${LIMITS.questions} questions.`);
  const questions: Question[] = list.map((q, i) => {
    const n = i + 1;
    const text = clean(q?.text, LIMITS.questionText, `question ${n}`);
    if (q?.kind === 'choice') {
      const choices = (Array.isArray(q.choices) ? q.choices : []).map((c) => clean(c, LIMITS.choiceText, `a choice in question ${n}`, false)).filter(Boolean);
      if (choices.length < 2) throw new RuleError(`q${n}`, `Question ${n} needs at least two choices.`);
      if (choices.length > LIMITS.choices) throw new RuleError(`q${n}`, `Question ${n} can have at most ${LIMITS.choices} choices.`);
      return { id: `q${n}`, kind: 'choice', text, choices, optional: Boolean(q.optional) };
    }
    if (q?.kind !== 'open') throw new RuleError(`q${n}`, `Question ${n} must be an open question or a choice.`);
    return { id: `q${n}`, kind: 'open', text, optional: Boolean(q.optional) };
  });
  return { title, org, intro, threshold, questions };
}

/** What the avatar signs for a question. The choices are signed too, so nobody has to read them in English. */
export function signedText(q: Question): string {
  if (q.kind !== 'choice' || !q.choices?.length) return q.text;
  return `${q.text} You can choose: ${q.choices.slice(0, -1).join(', ')}, or ${q.choices[q.choices.length - 1]}.`;
}

/** Checks one person's answers against the survey. Unknown questions and extra fields are dropped. */
export function checkAnswers(survey: PublicSurvey, raw: unknown): Answer[] {
  if (survey.status !== 'open') throw new RuleError('survey', 'This survey is closed.');
  const given = Array.isArray(raw) ? raw : [];
  const out: Answer[] = [];
  for (const q of survey.questions) {
    const a = given.find((x) => x && typeof x === 'object' && (x as Answer).questionId === q.id) as Answer | undefined;
    if (q.kind === 'choice') {
      const choice = a?.choice;
      if (typeof choice === 'number' && Number.isInteger(choice) && choice >= 0 && choice < (q.choices?.length ?? 0)) {
        out.push({ questionId: q.id, choice });
      } else if (!q.optional) {
        throw new RuleError(q.id, `Please choose an answer for: ${q.text}`);
      }
    } else {
      const text = typeof a?.text === 'string' ? a.text.trim() : '';
      if (text.length > LIMITS.answerText) throw new RuleError(q.id, `An answer can be at most ${LIMITS.answerText} characters.`);
      if (text) out.push({ questionId: q.id, text });
      else if (!q.optional) throw new RuleError(q.id, `Please answer: ${q.text}`);
    }
  }
  if (out.length === 0) throw new RuleError('answers', 'There is nothing to send yet.');
  return out;
}

/**
 * Turns everyone's answers into results. Nothing is shown while the survey is open: otherwise the
 * organisation could look before and after one person answers, and see who wrote the new words.
 * Nothing is shown below the survey's threshold either, and a question that fewer people answered
 * than the threshold stays hidden too. `order` decides the
 * order of open answers; pass a shuffle so that the order says nothing about who sent them first.
 */
export function buildResults(survey: PublicSurvey, responses: Answer[][], order: <T>(items: T[]) => T[] = (x) => x): Results {
  const count = responses.length;
  const threshold = survey.threshold;
  if (survey.status === 'open' || count < threshold) return { locked: true, count, threshold, open: survey.status === 'open' };
  const questions: QuestionResult[] = survey.questions.map((q) => {
    const answers = responses.map((r) => r.find((a) => a.questionId === q.id)).filter((a): a is Answer => Boolean(a));
    const total = answers.length;
    const hidden = total < threshold;
    const base = { questionId: q.id, kind: q.kind, text: q.text, total, hidden };
    if (q.kind === 'choice') {
      const counts = (q.choices ?? []).map((_, i) => answers.filter((a) => a.choice === i).length);
      return { ...base, choices: q.choices, counts: hidden ? undefined : counts };
    }
    const texts = answers.map((a) => a.text ?? '').filter(Boolean);
    return { ...base, answers: hidden ? undefined : order(texts) };
  });
  return { locked: false, count, threshold, questions };
}

/** CSV for the owner: one row per answer, in the order shown. */
export function resultsCsv(results: Results): string {
  if (results.locked) return '';
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const rows = [['question', 'answer', 'count'].join(',')];
  for (const q of results.questions) {
    if (q.hidden) {
      rows.push([esc(q.text), esc(`Hidden: fewer than ${results.threshold} answers`), ''].join(','));
    } else if (q.kind === 'choice') {
      (q.choices ?? []).forEach((c, i) => rows.push([esc(q.text), esc(c), String(q.counts?.[i] ?? 0)].join(',')));
    } else {
      for (const a of q.answers ?? []) rows.push([esc(q.text), esc(a), ''].join(','));
    }
  }
  return rows.join('\r\n') + '\r\n';
}
