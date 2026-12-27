import { h } from '../dom.js';
import { page, REPO } from '../layout.js';

export function howPage(root: HTMLElement): void {
  document.title = 'How Freely works · Freely';
  const section = (title: string, id: string | undefined, ...body: (Node | string)[]) => h('section', { class: 'section', id }, h('h2', null, title), ...body);
  const list = (tag: 'ul' | 'ol', ...items: string[]) => h(tag, { class: 'rules' }, ...items.map((t) => h('li', null, t)));
  page(
    root,
    h('h1', null, 'How Freely works'),
    h('p', { class: 'lead' }, 'Your signing becomes written words before anyone at the organisation sees it.'),
    section(
      'What happens to one answer',
      undefined,
      list(
        'ol',
        'You see each question and its choices in English and, where the avatar has signed them, in ASL.',
        'When you choose to answer in ASL, Freely first tells you who gets your video. If you agree, your browser turns on the camera. Freely never uses the microphone.',
        'Your video goes from your browser to Sign-Speak in a live call. Its IRIS 5 model reads the signing, and the words appear while you sign.',
        'You check the words. You can change them, sign again, or watch the avatar sign them back to you.',
        'When you press "Use these words", the camera goes off.',
        'You see everything together once more, with a mark on words that could tell people who you are. Your browser finds them with fixed rules, so nothing is sent for this. You decide what to change.',
        'When you press Send, the words reach Freely.',
        'The organisation can read the answers after it closes the survey, if enough people have answered. Staff who prefer ASL can have the avatar sign any answer.',
        'If the organisation replies, you see the reply on the same link, in English and in ASL.',
      ),
    ),
    section(
      'Where your video goes',
      'privacy',
      h('p', null, "Your video goes to Sign-Speak, the company that reads the signing. It doesn't pass through Freely's server, and the organisation never gets it."),
      h(
        'p',
        null,
        "Freely doesn't save the video, but Sign-Speak has its own rules. Its terms let it use what it receives to run and improve its services, and that includes training its software. Please read ",
        h('a', { href: 'https://www.sign-speak.com/legal/customer' }, "Sign-Speak's terms"),
        ' and ',
        h('a', { href: 'https://www.sign-speak.com/legal/privacy' }, 'privacy policy'),
        '. If you would rather not agree to them, you can type your answer.',
      ),
      h('p', null, 'If you change a word that was read wrong, Freely sends Sign-Speak the corrected words so that its reading can improve.'),
      h('p', null, 'With each answer, Freely stores the words and nothing about when, where or how you gave them.'),
    ),
    section(
      'Why nobody can read the answers early',
      undefined,
      h('p', null, 'If a survey shows the answers as they come in, somebody can look before and after you answer and see which words are yours. In Freely, the organisation sees only how many people have answered until it closes the survey. After that, nobody can add an answer, and the survey cannot be opened again.'),
      h('p', null, 'A question that too few people answered stays hidden even then.'),
    ),
    section(
      'What it cannot protect you from',
      'limits',
      list(
        'ul',
        'An organisation could send in answers of its own until there are enough to read. Then it would know which ones are not its own. If you do not trust the people asking, write nothing that you would not sign with your name.',
        'Whoever runs the server that Freely is on could read the stored answers. The answers are stored without names, dates or devices.',
        'Freely finds words that may point to you with simple rules, so it misses some. A story that only you could tell still points to you.',
      ),
    ),
    section(
      'What it cannot do',
      undefined,
      list(
        'ul',
        'It reads American Sign Language only, because that is what IRIS 5 reads.',
        'It makes mistakes, so please check every answer.',
        "It has been tested with Sign-Speak's avatar as the signer. No Deaf signer has tested it yet.",
        "It may not be used for medical emergencies, diagnosis, police matters or loan decisions, because Sign-Speak's terms forbid them.",
      ),
      h('p', null, h('a', { href: REPO }, 'Source code, tests and measurements')),
    ),
  );
}
