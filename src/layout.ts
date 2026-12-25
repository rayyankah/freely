import { h } from './dom.js';

export const REPO = 'https://github.com/rayyankah/freely';

export function page(root: HTMLElement, ...children: (Node | string | false | null | undefined)[]): HTMLElement {
  const main = h('main', { id: 'main' }, ...children);
  root.append(
    h(
      'header',
      { class: 'top' },
      h(
        'div',
        { class: 'top-inner' },
        h('a', { href: '/', class: 'brand', 'data-link': true }, 'Freely'),
        h(
          'nav',
          { class: 'links', 'aria-label': 'Main' },
          h('a', { href: '/s/sample', 'data-link': true }, 'Sample survey'),
          h('a', { href: '/new', 'data-link': true }, 'Make a survey'),
          h('a', { href: '/how', 'data-link': true }, 'How it works'),
        ),
      ),
    ),
    main,
    h(
      'footer',
      null,
      h(
        'div',
        { class: 'inner' },
        h('p', null, 'Freely was made for the IRIS 5 Hackathon. Reading the signing and the signing avatar are done by ', h('a', { href: 'https://www.sign-speak.com' }, 'Sign-Speak'), '.'),
        h('p', null, h('a', { href: '/how#privacy', 'data-link': true }, 'Where your video goes'), ' · ', h('a', { href: REPO }, 'Source code')),
      ),
    ),
  );
  return main;
}
