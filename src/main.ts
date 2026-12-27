import './styles.css';
import { h } from './dom.js';
import { page } from './layout.js';
import { passcode } from './local.js';
import { createPage } from './pages/create.js';
import { home } from './pages/home.js';
import { howPage } from './pages/how.js';
import { resultsPage } from './pages/results.js';
import { surveyPage } from './pages/survey.js';
import { route, start } from './router.js';

route('/', home);
route('/s/:id', surveyPage);
route('/s/:id/results', resultsPage);
route('/new', createPage);
route('/how', howPage);
route('.*', (root) => {
  document.title = 'Not found · Freely';
  page(root, h('h1', null, 'There is nothing at this address'), h('p', null, 'The link may have been typed wrong.'), h('a', { href: '/', class: 'button secondary', 'data-link': true }, 'Go to the start page'));
});

// The link in the submission form carries the judges' passcode, so nobody has to type it.
const code = new URLSearchParams(location.search).get('code');
if (code) {
  passcode.set(code);
  history.replaceState(null, '', location.pathname + location.hash);
}

start(document.getElementById('app')!);
