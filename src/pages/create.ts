import { asksWhoYouAre } from '../../shared/clues.js';
import { LIMITS } from '../../shared/rules.js';
import { STARTERS } from '../../shared/starters.js';
import type { NewSurveyInput, QuestionKind } from '../../shared/types.js';
import { api } from '../api.js';
import { h, replace } from '../dom.js';
import { page } from '../layout.js';
import { mine, newSurvey } from '../local.js';
import { navigate } from '../router.js';

interface DraftQ {
  kind: QuestionKind;
  text: string;
  choices: string;
  optional: boolean;
}

const draftsOf = (s: (typeof STARTERS)[number]): DraftQ[] => s.questions.map((q) => ({ kind: q.kind, text: q.text, choices: (q.choices ?? []).join('\n'), optional: Boolean(q.optional) }));

const WHO = 'This asks people who they are, so the survey would no longer be anonymous.';
const warn = (i: number, text: string) => (document.getElementById(`qw${i}`)!.textContent = asksWhoYouAre(text) ? WHO : '');

/** The owner's first stop: write the questions. */
export function createPage(root: HTMLElement): void {
  document.title = 'Make a survey · Freely';
  const kept = newSurvey.get({ title: STARTERS[0].title, org: '', intro: 'This survey is anonymous. You can answer in ASL or in English.', threshold: String(LIMITS.thresholdDefault), qs: draftsOf(STARTERS[0]) });
  let qs: DraftQ[] = kept.qs.map((q) => ({ ...q }));
  const title = h('input', { type: 'text', id: 'title', maxlength: LIMITS.title, value: kept.title }) as HTMLInputElement;
  const org = h('input', { type: 'text', id: 'org', maxlength: LIMITS.org, value: kept.org }) as HTMLInputElement;
  const intro = h('textarea', { id: 'intro', maxlength: LIMITS.intro }) as HTMLTextAreaElement;
  intro.value = kept.intro;
  const threshold = h('input', { type: 'number', id: 'threshold', min: LIMITS.thresholdMin, max: LIMITS.thresholdMax, value: kept.threshold }) as HTMLInputElement;
  const list = h('div');
  const error = h('div', { role: 'alert' });

  const same = (s: (typeof STARTERS)[number]) => JSON.stringify(draftsOf(s)) === JSON.stringify(qs.map(({ kind, text, choices, optional }) => ({ kind, text, choices, optional })));
  const starters = h('div', { class: 'starters', role: 'group', 'aria-labelledby': 'starters-label' });
  let undo: { qs: DraftQ[]; title: string } | null = null;
  const drawStarters = () =>
    replace(
      starters,
      ...STARTERS.map((s) =>
        h(
          'button',
          {
            type: 'button',
            class: 'choice',
            'aria-pressed': String(same(s)),
            onclick: () => {
              // Questions the person wrote are kept, so one wrong press costs nothing.
              undo = STARTERS.some(same) ? null : { qs, title: title.value };
              qs = draftsOf(s);
              title.value = s.title;
              drawList();
            },
          },
          s.label,
        ),
      ),
      undo ? h('button', { type: 'button', class: 'link', onclick: () => ((qs = undo!.qs), (title.value = undo!.title), (undo = null), drawList()) }, 'Bring back my questions') : null,
    );

  const keep = () => newSurvey.set({ title: title.value, org: org.value, intro: intro.value, threshold: threshold.value, qs });

  const drawList = () => {
    keep();
    drawStarters();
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
              h('option', { value: 'open', selected: q.kind === 'open' }, 'Answered in ASL or typed'),
              h('option', { value: 'choice', selected: q.kind === 'choice' }, 'Choose from a list'),
            ),
            h('label', null, h('input', { type: 'checkbox', checked: q.optional, onchange: (e: Event) => (q.optional = (e.target as HTMLInputElement).checked) }), ' Optional'),
            qs.length > 1 ? h('button', { type: 'button', class: 'link', onclick: () => (qs.splice(i, 1), drawList()) }, 'Remove') : null,
          ),
          h('label', { class: 'sr-only', for: `qt${i}` }, `The words of question ${i + 1}`),
          h('input', { type: 'text', id: `qt${i}`, maxlength: LIMITS.questionText, value: q.text, oninput: (e: Event) => ((q.text = (e.target as HTMLInputElement).value), warn(i, q.text)) }),
          h('p', { class: 'small', id: `qw${i}`, role: 'status' }, asksWhoYouAre(q.text) ? WHO : ''),
          q.kind === 'choice'
            ? [
                h('label', { class: 'field', for: `qc${i}` }, 'Choices, one per line'),
                (() => {
                  const t = h('textarea', { id: `qc${i}`, oninput: (e: Event) => (q.choices = (e.target as HTMLTextAreaElement).value) }) as HTMLTextAreaElement;
                  t.value = q.choices;
                  t.style.minHeight = '150px';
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
  };
  drawList();

  const create = h(
    'button',
    {
      type: 'button',
      onclick: async () => {
        replace(error);
        create.disabled = true;
        create.textContent = 'Making the survey…';
        const input: NewSurveyInput = {
          title: title.value,
          org: org.value,
          intro: intro.value,
          threshold: Number(threshold.value),
          questions: qs.map((q) => ({ kind: q.kind, text: q.text, optional: q.optional, choices: q.kind === 'choice' ? q.choices.split('\n') : undefined })),
        };
        try {
          const made = await api.create(input);
          newSurvey.clear();
          create.textContent = 'Asking the avatar to sign it…';
          // The survey works without this. The owner's page offers it again if it fails.
          await Promise.race([api.signQuestions(made.survey.id, made.ownerKey).catch(() => undefined), new Promise((r) => setTimeout(r, 8000))]);
          mine.add({ id: made.survey.id, title: made.survey.title, ownerKey: made.ownerKey });
          navigate(`/s/${made.survey.id}/results#key=${made.ownerKey}`);
        } catch (err) {
          create.disabled = false;
          create.textContent = 'Make the survey';
          replace(error, h('div', { class: 'error' }, (err as Error).message));
        }
      },
    },
    'Make the survey',
  );

  const made = mine.list();
  const main = page(
    root,
    h('h1', null, 'Make a survey'),
    h('p', { class: 'lead' }, 'Write in English. People can answer in ASL, and you get written words.'),
    made.length ? h('p', { class: 'small' }, 'Made in this browser: ', ...made.flatMap((m, i) => [i ? ', ' : '', h('a', { href: `/s/${m.id}/results`, 'data-link': true }, m.title || m.id)])) : null,
    h(
      'div',
      { class: 'form' },
      h('div', { class: 'two' }, h('div', null, h('label', { class: 'field', for: 'org' }, 'Who is asking?'), org), h('div', null, h('label', { class: 'field', for: 'title' }, 'Name of the survey'), title)),
      h('h2', { class: 'qhead', id: 'starters-label' }, 'Who do you want to ask?'),
      starters,
      h('h2', { class: 'qhead' }, 'Questions'),
      list,
      h(
        'details',
        { class: 'fold' },
        h('summary', null, 'Introduction and privacy'),
        h('label', { class: 'field', for: 'intro' }, 'What people read before they start'),
        intro,
        h('label', { class: 'field', for: 'threshold' }, 'How many people must answer before you can read anything?'),
        h('p', { class: 'field-hint' }, `From ${LIMITS.thresholdMin} to ${LIMITS.thresholdMax}. A higher number makes it harder to guess who wrote what.`),
        threshold,
      ),
      error,
      h('div', { class: 'actions' }, create),
    ),
  );
  main.addEventListener('input', keep);
}
