import { h } from '../dom.js';
import { page, REPO } from '../layout.js';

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
        h('h1', null, 'Surveys Deaf people can answer in ASL, without showing their face.'),
        h('p', { class: 'lead' }, 'Freely reads each signed answer and turns it into words. You check the words. The organisation gets only the words, never the video.'),
        h(
          'div',
          { class: 'actions' },
          h('a', { href: '/s/sample', class: 'button', 'data-link': true }, 'Answer a sample survey'),
          h('a', { href: '/new', class: 'button secondary', 'data-link': true }, 'Make a survey'),
        ),
        h('p', { class: 'muted small' }, 'No account needed. The sample works with a camera, or with a signed sample if you have none.'),
      ),
      h(
        'div',
        { class: 'figure' },
        h(
          'ol',
          { class: 'flow', 'aria-label': 'What happens to an answer' },
          step(1, 'You sign your answer to the camera.'),
          step(2, "Sign-Speak's IRIS 5 reads it while you sign."),
          step(3, 'You check the words, and fix them if they are wrong.'),
          step(4, 'The organisation gets the words. Your video is not kept.'),
        ),
      ),
    ),
    h(
      'section',
      { class: 'section' },
      h('h2', null, 'Why a signed answer is never anonymous today'),
      h('p', null, 'In ASL, the face is part of the grammar, so a signed answer cannot be blurred. That is why answering a survey in ASL usually means showing your face to the people who run it.'),
      h(
        'p',
        null,
        'In British Columbia in 2026, a parent who wanted to answer a government survey in ASL had to book a recorded video call with an interpreter and an official. A parent who typed did it alone, at any time. ',
        h('a', { href: 'https://engage.gov.bc.ca/deafandhardofhearing/online-survey-asl-version/' }, 'See the survey page'),
        '.',
      ),
      h(
        'p',
        null,
        'We looked at five public surveys from Deaf-serving government bodies that offer an ASL answer. All five took the answer on camera, in front of staff. Four of them promised anonymity, or asked for no identifying details, on the same page. ',
        h('a', { href: `${REPO}/blob/main/docs/survey-audit.md` }, 'The five surveys and what they say'),
        '.',
      ),
    ),
    h(
      'section',
      { class: 'section' },
      h('h2', null, 'The rules Freely keeps'),
      h(
        'ul',
        { class: 'rules' },
        h('li', null, 'No video is kept. Freely never saves it.'),
        h('li', null, 'The organisation can never ask for a video. There is no button for it.'),
        h('li', null, 'Results stay hidden until at least five people have answered.'),
        h('li', null, 'Answers are shown in random order, with no dates or times.'),
        h('li', null, 'Nothing shows whether an answer was signed or typed. In a team with one Deaf person, that alone would name them.'),
        h('li', null, 'You see exactly what will be sent before you send it.'),
      ),
      h('p', null, h('a', { href: '/how', 'data-link': true }, 'How it works, and where your video goes')),
    ),
  );
}

function step(n: number, text: string): HTMLElement {
  return h('li', null, h('span', { class: 'n', 'aria-hidden': 'true' }, String(n)), h('span', null, text));
}
