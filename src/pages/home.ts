import { SAMPLE, SAMPLE_ID } from '../../shared/sample.js';
import { aslPlayer } from '../asl.js';
import { h } from '../dom.js';
import { page, REPO } from '../layout.js';
import { drafts } from '../local.js';
import { navigate } from '../router.js';

export function home(root: HTMLElement): void {
  document.title = 'Freely: anonymous surveys Deaf people can answer in ASL';
  page(
    root,
    h(
      'section',
      { class: 'hero' },
      h(
        'div',
        null,
        h('h1', null, 'Say what you think in ASL. They get your words and never your face.'),
        h('p', { class: 'lead' }, 'Freely is for anonymous surveys at work, at school and in Deaf communities. You sign, check the words, and send only the words.'),
        h(
          'div',
          { class: 'actions' },
          h('a', { href: '/s/sample', class: 'button', 'data-link': true }, 'Answer the sample survey'),
          h('a', { href: '/new', class: 'button secondary', 'data-link': true }, 'Make a survey'),
        ),
      ),
      firstQuestion(),
    ),
    h(
      'section',
      { class: 'swap', 'aria-labelledby': 'swap-h' },
      h('h2', { id: 'swap-h' }, 'What leaves your camera, and what they get'),
      h('div', { class: 'tile' }, h('p', null, 'Your video goes to Sign-Speak, whose software reads ASL.'), h('p', null, 'Freely does not save it, and the organisation never gets it.')),
      h('div', { class: 'wordtile' }, h('p', null, 'People talk over each other, so I miss what was decided.')),
    ),
    h(
      'section',
      { class: 'section' },
      h('h2', null, 'What keeps you anonymous'),
      h(
        'ul',
        { class: 'rules' },
        h('li', null, 'The organisation can read nothing until it closes the survey, and only if at least five people have answered. If it could look earlier, it would see whose answer came last.'),
        h('li', null, 'Before you send, Freely marks words that could tell them who you are, such as "my interpreter" in a team with one Deaf person.'),
        h('li', null, 'The answers come in random order, without dates, and nothing says whether an answer was signed or typed.'),
      ),
      h('p', null, h('a', { href: '/how', 'data-link': true }, 'How it works, and what it cannot protect you from')),
    ),
    h(
      'section',
      { class: 'section' },
      h('h2', null, 'Why answering in ASL usually shows your face'),
      h('p', null, 'In ASL, the face is part of the grammar, so a signed answer cannot be blurred without losing some of its meaning. Someone has to watch the video.'),
      h(
        'p',
        null,
        'In 2026, British Columbia ran an online survey about language services for deaf children. To answer it in ASL, you had to book a video call with an interpreter and an official, who recorded it. ',
        h('a', { href: 'https://engage.gov.bc.ca/deafandhardofhearing/online-survey-asl-version/' }, 'See the survey page'),
        '.',
      ),
      h(
        'p',
        null,
        'We looked at four public surveys from Illinois, Minnesota and British Columbia that offer an ASL answer. In all four, the staff see the face of the person answering. Three of them promised anonymity, or asked people not to identify themselves, on the same page. ',
        h('a', { href: `${REPO}/blob/main/docs/survey-audit.md` }, 'The surveys and what they say'),
        '.',
      ),
    ),
  );
}

/** The sample's first question, on the start page. Choosing an answer opens the survey at question 2. */
function firstQuestion(): HTMLElement {
  const q = SAMPLE.questions[0];
  const choose = (choice: number) => {
    drafts.set(SAMPLE_ID, { ...drafts.get(SAMPLE_ID), [q.id]: { choice } });
    navigate('/s/sample#q2');
  };
  return h(
    'div',
    { class: 'try' },
    h('p', { class: 'small' }, 'Try it with a made-up staff survey'),
    aslPlayer(q.asl, 'The first question, signed', { autoplay: true, hideMissing: true }),
    h('h2', { id: 'try-q' }, q.text),
    h('div', { class: 'choices', role: 'group', 'aria-labelledby': 'try-q' }, ...(q.choices ?? []).map((c, i) => h('button', { type: 'button', class: 'choice', onclick: () => choose(i) }, c))),
  );
}
