import { h } from '../dom.js';
import { page, REPO } from '../layout.js';

export function howPage(root: HTMLElement): void {
  document.title = 'Privacy · Freely';
  const link = (href: string, text: string) => h('a', { href }, text);
  const section = (title: string, id: string, ...items: (Node | string)[][]) => h('section', { class: 'section', id }, h('h2', null, title), h('ul', { class: 'rules' }, ...items.map((i) => h('li', null, ...i))));
  page(
    root,
    h('h1', null, 'Privacy'),
    section(
      'Your video',
      'privacy',
      ['It goes from your browser straight to Sign-Speak, which turns it into text. The people asking never get it.'],
      ["Freely doesn't save it and never uses your microphone."],
      ['Sign-Speak may use it to improve its software. ', link('https://www.sign-speak.com/legal/customer', 'Terms'), ' · ', link('https://www.sign-speak.com/legal/privacy', 'Privacy policy')],
      ['If you correct a word, Sign-Speak gets the correction.'],
      ["You can always type instead."],
    ),
    section(
      'Your words',
      'words',
      ['They are stored without your name, the date or how you gave them.'],
      ['Nobody can read them until the survey closes and enough people have answered. After that, it takes no new answers.'],
      ['If too few people answered a question, its answers stay hidden.'],
    ),
    section(
      'What Freely can\'t do',
      'limits',
      ["It can't hide a story only you could tell. It marks risky words, but it misses some."],
      ["It can't stop an organisation from filling in its own survey to work out which answers are real."],
      ["It can't keep stored answers from whoever runs its server."],
      ["It gets words wrong, so check them. It has been tested with Sign-Speak's avatar and not yet with Deaf signers."],
      ['It reads only ASL, and it may not be used for medical, police or loan decisions.'],
    ),
    h('p', { class: 'section' }, link(REPO, 'Source code and tests')),
  );
}
