import { h } from './dom.js';

export const REPO = 'https://github.com/rayyankah/freely';

const LINKS: [string, string][] = [
  ['/s/sample', 'Sample survey'],
  ['/new', 'Make a survey'],
  ['/how', 'How it works'],
];

/** The frame around every page. A person answering a survey gets only the link that explains it. */
export function page(root: HTMLElement, ...children: (Node | string | false | null | undefined)[]): HTMLElement {
  const answering = /^\/s\/[^/]+\/?$/.test(location.pathname);
  const main = h('main', { id: 'main' }, ...children);
  root.append(
    h(
      'header',
      { class: 'top' },
      h(
        'div',
        { class: 'top-inner' },
        h('a', { href: '/', class: 'brand', 'data-link': true }, h('img', { src: '/favicon.svg', alt: '', width: '34', height: '34' }), 'Freely'),
        h(
          'nav',
          { class: 'links', 'aria-label': 'Main' },
          ...LINKS.filter(([to]) => !answering || to === '/how').map(([to, text]) => h('a', { href: to, 'data-link': true }, text)),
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
        h('p', null, 'Made for the IRIS 5 Hackathon. The ASL reading and the signing avatar are by ', h('a', { href: 'https://www.sign-speak.com' }, 'Sign-Speak'), '.'),
        h('p', null, h('a', { href: '/how#privacy', 'data-link': true }, 'Where your video goes'), ' · ', h('a', { href: REPO }, 'Source code')),
      ),
    ),
  );
  return main;
}
