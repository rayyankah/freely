import { SAMPLE, SAMPLE_ANSWERS, SAMPLE_ID } from '../../shared/sample.js';
import { aslPlayer } from '../asl.js';
import { h } from '../dom.js';
import { page, REPO } from '../layout.js';
import { drafts } from '../local.js';
import { navigate } from '../router.js';

export function home(root: HTMLElement): void {
  document.title = 'Freely: anonymous surveys in ASL';
  page(
    root,
    h(
      'section',
      { class: 'hero' },
      h(
        'div',
        null,
        h('h1', null, 'Anonymous surveys you can answer in ASL'),
        h('p', { class: 'lead' }, 'Sign your answer. The people asking get it in writing and never see your video.'),
        h('div', { class: 'actions' }, h('a', { href: '/s/sample', class: 'button', 'data-link': true }, 'Try the demo'), h('a', { href: '/new', class: 'button secondary', 'data-link': true }, 'Make a survey')),
      ),
      firstQuestion(),
    ),
    h(
      'section',
      { class: 'swap' },
      h('figure', null, h('figcaption', null, 'You sign this'), aslPlayer({ file: SAMPLE_ANSWERS.q2.file }, 'An answer in ASL', { loop: true, plain: true })),
      h('figure', null, h('figcaption', null, 'They get this'), h('div', { class: 'wordtile' }, h('p', null, SAMPLE_ANSWERS.q2.text))),
    ),
    h(
      'section',
      { class: 'section' },
      h('h2', null, 'How you stay anonymous'),
      h(
        'ul',
        { class: 'rules' },
        h('li', null, "The people asking can't read any answer until the survey closes."),
        h('li', null, 'Freely marks words that could give you away before you send.'),
        h('li', null, 'Answers show up in random order, without dates.'),
      ),
      h('p', { class: 'muted' }, 'We checked four government surveys that take answers in ASL. In all four, staff see your face. ', h('a', { href: `${REPO}/blob/main/docs/survey-audit.md` }, 'See the surveys')),
    ),
  );
}

/** The demo's first question, on the start page. Choosing an answer opens the survey at question 2. */
function firstQuestion(): HTMLElement {
  const q = SAMPLE.questions[0];
  const choose = (choice: number) => {
    drafts.set(SAMPLE_ID, { ...drafts.get(SAMPLE_ID), [q.id]: { choice } });
    navigate('/s/sample#q2');
  };
  return h(
    'div',
    { class: 'try' },
    aslPlayer(q.asl, 'The first question, signed', { autoplay: true, hideMissing: true }),
    h(
      'div',
      { class: 'try-body' },
      h('h2', { id: 'try-q' }, q.text),
      h('div', { class: 'choices two-up', role: 'group', 'aria-labelledby': 'try-q' }, ...(q.choices ?? []).map((c, i) => h('button', { type: 'button', class: 'choice', onclick: () => choose(i) }, c))),
    ),
  );
}
