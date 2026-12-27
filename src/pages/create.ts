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

const WHO = "This asks who they are, so it wouldn't be anonymous.";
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
      undo ? h('button', { type: 'button', class: 'link', onclick: () => ((qs = undo!.qs), (title.value = undo!.title), (undo = null), drawList()) }, 'Undo') : null,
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
              h('option', { value: 'open', selected: q.kind === 'open' }, 'Open answer'),
              h('option', { value: 'choice', selected: q.kind === 'choice' }, 'Multiple choice'),
            ),
            h('label', null, h('input', { type: 'checkbox', checked: q.optional, onchange: (e: Event) => (q.optional = (e.target as HTMLInputElement).checked) }), ' Optional'),
            qs.length > 1 ? h('button', { type: 'button', class: 'link', onclick: () => (qs.splice(i, 1), drawList()) }, 'Remove') : null,
          ),
          h('label', { class: 'sr-only', for: `qt${i}` }, `The words of question ${i + 1}`),
          (() => {
            // A text area, so that a long question can be read in full on a phone. Its height follows the text.
            const t = h('textarea', { id: `qt${i}`, class: 'qtext', rows: 1, maxlength: LIMITS.questionText, oninput: () => ((q.text = t.value.replace(/\s*\n\s*/g, ' ')), fit(), warn(i, q.text)) }) as HTMLTextAreaElement;
            const fit = () => {
              t.style.height = 'auto';
              t.style.height = `${t.scrollHeight + 4}px`;
            };
            t.value = q.text;
            requestAnimationFrame(fit);
            return t;
          })(),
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
          create.textContent = 'Making the ASL version…';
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
    h('p', { class: 'lead' }, 'People can answer in ASL. You get text.'),
    made.length ? h('p', { class: 'small' }, 'Your surveys: ', ...made.flatMap((m, i) => [i ? ', ' : '', h('a', { href: `/s/${m.id}/results`, 'data-link': true }, m.title || m.id)])) : null,
    h(
      'div',
      { class: 'form' },
      h('div', { class: 'two' }, h('div', null, h('label', { class: 'field', for: 'org' }, 'Your organisation'), org), h('div', null, h('label', { class: 'field', for: 'title' }, 'Survey name'), title)),
      h('h2', { class: 'qhead', id: 'starters-label' }, 'Start from'),
      starters,
      h('h2', { class: 'qhead' }, 'Questions'),
      list,
      h(
        'details',
        { class: 'fold' },
        h('summary', null, 'More settings'),
        h('label', { class: 'field', for: 'intro' }, 'Introduction'),
        intro,
        h('label', { class: 'field', for: 'threshold' }, 'Answers needed before you can read them'),
        h('p', { class: 'field-hint' }, `${LIMITS.thresholdMin} to ${LIMITS.thresholdMax}. More is safer for the people answering.`),
        threshold,
      ),
      error,
      h('div', { class: 'actions' }, create),
    ),
  );
  main.addEventListener('input', keep);
}
