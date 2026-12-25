import { LIMITS } from '../../shared/rules.js';
import type { NewSurveyInput, QuestionKind } from '../../shared/types.js';
import { api } from '../api.js';
import { h, replace } from '../dom.js';
import { page } from '../layout.js';
import { mine } from '../local.js';
import { navigate } from '../router.js';

interface DraftQ {
  kind: QuestionKind;
  text: string;
  choices: string;
  optional: boolean;
}

const START: DraftQ[] = [
  { kind: 'choice', text: 'How easy was it to get an interpreter or captions when you needed one this year?', choices: 'Very easy\nEasy\nHard\nVery hard', optional: false },
  { kind: 'open', text: 'What should we change first?', choices: '', optional: false },
];

/** The owner's first stop: write the questions. */
export function createPage(root: HTMLElement): void {
  document.title = 'Make a survey · Freely';
  const qs: DraftQ[] = START.map((q) => ({ ...q }));
  const title = h('input', { type: 'text', id: 'title', maxlength: LIMITS.title, value: 'Community survey 2027' }) as HTMLInputElement;
  const org = h('input', { type: 'text', id: 'org', maxlength: LIMITS.org, placeholder: 'For example: Riverside Deaf Services' }) as HTMLInputElement;
  const intro = h('textarea', { id: 'intro', maxlength: LIMITS.intro }) as HTMLTextAreaElement;
  intro.value = 'This survey is anonymous. You can answer in ASL or in English.';
  const threshold = h('input', { type: 'number', id: 'threshold', min: LIMITS.thresholdMin, max: LIMITS.thresholdMax, value: LIMITS.thresholdDefault }) as HTMLInputElement;
  const list = h('div');
  const error = h('div', { role: 'alert' });

  const drawList = () =>
    replace(
      list,
      ...qs.map((q, i) =>
        h(
          'div',
          { class: 'builder-q' },
          h(
            'div',
            { class: 'rowline' },
            h('strong', null, `Question ${i + 1}`),
            h(
              'select',
              {
                'aria-label': `Kind of question ${i + 1}`,
                onchange: (e: Event) => {
                  q.kind = (e.target as HTMLSelectElement).value as QuestionKind;
                  drawList();
                },
              },
              h('option', { value: 'open', selected: q.kind === 'open' }, 'Open answer (ASL or typed)'),
              h('option', { value: 'choice', selected: q.kind === 'choice' }, 'Choice'),
            ),
            h('label', null, h('input', { type: 'checkbox', checked: q.optional, onchange: (e: Event) => (q.optional = (e.target as HTMLInputElement).checked) }), ' Optional'),
            qs.length > 1 ? h('button', { type: 'button', class: 'quiet small', onclick: () => (qs.splice(i, 1), drawList()) }, 'Remove') : null,
          ),
          h('label', { class: 'field', for: `qt${i}` }, 'The question'),
          h('input', { type: 'text', id: `qt${i}`, maxlength: LIMITS.questionText, value: q.text, oninput: (e: Event) => (q.text = (e.target as HTMLInputElement).value) }),
          q.kind === 'choice'
            ? [
                h('label', { class: 'field', for: `qc${i}` }, 'Choices, one per line'),
                (() => {
                  const t = h('textarea', { id: `qc${i}`, oninput: (e: Event) => (q.choices = (e.target as HTMLTextAreaElement).value) }) as HTMLTextAreaElement;
                  t.value = q.choices;
                  t.style.minHeight = '110px';
                  return t;
                })(),
              ]
            : null,
        ),
      ),
      qs.length < LIMITS.questions
        ? h('button', { type: 'button', class: 'secondary', onclick: () => (qs.push({ kind: 'open', text: '', choices: '', optional: false }), drawList()) }, 'Add a question')
        : null,
    );
  drawList();

  const create = h(
    'button',
    {
      type: 'button',
      onclick: async () => {
        replace(error);
        create.disabled = true;
        const input: NewSurveyInput = {
          title: title.value,
          org: org.value,
          intro: intro.value,
          threshold: Number(threshold.value),
          questions: qs.map((q) => ({ kind: q.kind, text: q.text, optional: q.optional, choices: q.kind === 'choice' ? q.choices.split('\n') : undefined })),
        };
        try {
          const made = await api.create(input);
          mine.add({ id: made.survey.id, title: made.survey.title, ownerKey: made.ownerKey });
          navigate(`/s/${made.survey.id}/results#key=${made.ownerKey}`);
        } catch (err) {
          create.disabled = false;
          replace(error, h('div', { class: 'error' }, (err as Error).message));
        }
      },
    },
    'Make the survey',
  );

  const made = mine.list();
  page(
    root,
    h('h1', null, 'Make a survey'),
    h('p', { class: 'lead' }, 'Write the questions in English. The avatar signs each one, and people answer in ASL or by typing. You will only ever see words.'),
    made.length
      ? h('p', { class: 'note' }, 'Surveys made in this browser: ', ...made.flatMap((m, i) => [i ? ', ' : '', h('a', { href: `/s/${m.id}/results`, 'data-link': true }, m.title || m.id)]))
      : null,
    h(
      'div',
      { class: 'panel' },
      h('div', { class: 'two' }, h('div', null, h('label', { class: 'field', for: 'title' }, 'Title'), title), h('div', null, h('label', { class: 'field', for: 'org' }, 'Organisation'), org)),
      h('label', { class: 'field', for: 'intro' }, 'A short introduction'),
      intro,
      h('label', { class: 'field', for: 'threshold' }, 'Show results when this many people have answered'),
      h('p', { class: 'field-hint' }, `Between ${LIMITS.thresholdMin} and ${LIMITS.thresholdMax}. Below it, nothing is shown, so one person's answer cannot be picked out. Five is a common choice.`),
      threshold,
    ),
    h('h2', { style: 'margin-top:32px' }, 'Questions'),
    list,
    error,
    h('div', { class: 'actions' }, create, h('span', { class: 'muted small' }, 'You get a private link to the results. There is no account.')),
  );
}
