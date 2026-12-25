import { h } from '../dom.js';
import { page, REPO } from '../layout.js';

export function howPage(root: HTMLElement): void {
  document.title = 'How Freely works · Freely';
  page(
    root,
    h('h1', null, 'How Freely works'),
    h('p', { class: 'lead' }, 'A signed answer becomes words before anyone at the organisation sees it. Here is every step, and what is kept at each one.'),
    h(
      'section',
      { class: 'section' },
      h('h2', null, 'One answer, step by step'),
      h(
        'ol',
        { class: 'rules' },
        h('li', null, h('strong', null, 'The question. '), 'Each question is shown in English and signed by Sign-Speak\u2019s avatar.'),
        h('li', null, h('strong', null, 'Your camera. '), 'When you choose to answer in ASL, the browser opens your camera only. Freely never turns on the microphone.'),
        h('li', null, h('strong', null, 'The live reading. '), 'Your video goes straight from your browser to Sign-Speak over a live call. IRIS 5 View reads it, and IRIS 5 Glimpse shows the words while you sign. Phrases lock in as they settle.'),
        h('li', null, h('strong', null, 'Your check. '), 'You see the words and can fix them, sign again, or have the avatar sign them back to you in the same call.'),
        h('li', null, h('strong', null, 'Sending. '), 'Only the words you approved are sent to Freely\u2019s server and stored. The camera is switched off before you send.'),
        h('li', null, h('strong', null, 'The results. '), 'The organisation sees the words when enough people have answered, in random order, with no times. Staff who prefer ASL can have any answer signed by the avatar.'),
      ),
    ),
    h(
      'section',
      { class: 'section', id: 'privacy' },
      h('h2', null, 'Where your video goes'),
      h('p', null, 'Your video goes to one place: Sign-Speak, the company that reads the signing. It does not go to Freely\u2019s server, and the organisation that runs the survey never receives it.'),
      h(
        'p',
        null,
        'Sign-Speak\u2019s terms allow it to use what it receives to run and improve its services, including to train its software. ',
        h('a', { href: 'https://www.sign-speak.com/legal/customer' }, 'Sign-Speak\u2019s terms'),
        ' and ',
        h('a', { href: 'https://www.sign-speak.com/legal/privacy' }, 'privacy policy'),
        ' apply to it. If that is not right for you, type your answer instead.',
      ),
      h('p', null, 'If you change the words before you approve them, Freely sends Sign-Speak the corrected words, so its reading can improve. Never the video.'),
      h('p', null, 'Freely stores no time, no device details and no address with an answer. It does not record whether you signed or typed.'),
    ),
    h(
      'section',
      { class: 'section' },
      h('h2', null, 'What Freely refuses to do'),
      h(
        'ul',
        { class: 'rules' },
        h('li', null, 'Give anyone a video, including the organisation.'),
        h('li', null, 'Show results before the survey has enough answers.'),
        h('li', null, 'Summarise answers or guess what people meant. Every word comes from the person who answered.'),
        h('li', null, 'Run surveys for medical emergencies, diagnosis, police matters or loan decisions. Sign-Speak\u2019s terms rule these out.'),
      ),
    ),
    h(
      'section',
      { class: 'section' },
      h('h2', null, 'Limits'),
      h(
        'ul',
        { class: 'rules' },
        h('li', null, 'Freely reads ASL only, because that is what IRIS 5 reads today.'),
        h('li', null, 'The reading can be wrong. That is why you check every answer before it is sent.'),
        h('li', null, 'The words themselves can still give a person away, as they can in any survey. Leave out names and details you would not want known.'),
        h('li', null, 'So far Freely has been tested with Sign-Speak\u2019s avatar signing, not with Deaf signers. Tests with Deaf signers matter most and come next.'),
      ),
      h('p', null, h('a', { href: REPO }, 'The source code, tests and measurements are public.')),
    ),
  );
}
