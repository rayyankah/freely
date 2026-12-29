// Puts ordinary words, nonsense and single letters into every text field, and leaves every screen open for ten seconds.
//   node tools/field-check.mjs [base-url] [answers|form|still1|still2]     the parts can run at the same time
import { open } from './cdp.mjs';

const base = process.argv[2] ?? 'http://localhost:5180';
const parts = ['answers', 'form', 'still1', 'still2'];
const only = process.argv[3];
if (only && !parts.includes(only)) throw new Error(`no part ${only}, there are ${parts.join(', ')}`);
const part = (p) => !only || only === p;
const b = await open({ w: 390, h: 780, port: 9492 + parts.indexOf(only) + 1, mobile: true });
let failed = 0;
const check = (name, got, want = true) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `got ${JSON.stringify(got)}`);
};
const click = (t) => b.js(`const x=[...document.querySelectorAll('main button,main a')].find(e=>e.textContent.trim().startsWith(${JSON.stringify(t)})); if(!x) throw new Error('no button: '+${JSON.stringify(t)}+' on '+document.querySelector('main').innerText.slice(0,200)); x.click(); return true`).then(() => b.wait(300));
const type = (sel, t) => b.js(`const x=document.querySelector(${JSON.stringify(sel)}); x.value=${JSON.stringify(t)}; x.dispatchEvent(new Event('input',{bubbles:true})); return true`);
const has = (t) => b.js(`return document.querySelector('main').innerText.includes(${JSON.stringify(t)})`);
const until = async (t, tries = 100) => {
  for (let i = 0; i < tries; i++) {
    if (await has(t)) return true;
    await b.wait(100);
  }
  return false;
};
const fits = () => b.js('return document.documentElement.scrollWidth <= innerWidth');
const alert = () => b.js("return document.querySelector('main [role=alert]')?.innerText ?? ''");
const LONG = 'w'.repeat(260);
const TAG = '<img src=x onerror="window.broken=1"><b>bold</b>';

try {
  if (part('answers')) {
  for (const [name, words] of [['one letter', 'I'], ['nonsense', 'asdf qwer zxcv'], ['signs', '👋🏽 ?!… ñ 手話'], ['a tag', TAG], ['one endless word', LONG]]) {
    await b.goto(`${base}/`, "document.querySelector('main h1')");
    await b.js('localStorage.clear(); sessionStorage.clear(); return true');
    await b.goto(`${base}/s/sample#q1`, "document.querySelector('main input[type=radio]')");
    await b.js("document.querySelectorAll('input[type=radio]')[1].click(); return true");
    await click('Next');
    for (let q = 0; q < 2; q++) {
      await click('Type my answer');
      await type('main textarea', words);
      await click('Save answer');
    }
    const review = [await has(words), await fits()];
    await click('Send');
    const sent = [await until('Your answers are in'), await fits()];
    await b.goto(`${base}/s/sample/results`, "document.querySelector('main h1')");
    check(`answer, ${name}: review, ending and results show it and fit`, [review, sent, [await has(words), await fits()], await b.js('return window.broken ?? 0')], [[true, true], [true, true], [true, true], 0]);
  }

  await type('#reply', '   ');
  await click('Post the reply');
  check('a reply of spaces is refused', await until('Write the reply first.', 20));
  }

  if (part('form')) {
  await b.goto(`${base}/new`, "document.querySelector('#org')");
  const tryMake = async () => {
    await click('Make the survey');
    for (let i = 0; i < 60 && !(await alert()); i++) await b.wait(100);
    return alert();
  };
  await type('#org', '   ');
  check('an organisation of spaces is refused', await tryMake(), 'Please fill in the organisation.');
  await type('#org', 'X');
  for (const t of ['', '2', '999', '-4']) {
    await type('#threshold', t);
    check(`"${t}" answers needed is refused`, (await tryMake()).startsWith('Results must stay hidden until at least 3'));
  }
  await type('#threshold', '3');
  await type('#title', '');
  check('an empty title is refused', await tryMake(), 'Please fill in the title.');
  await type('#title', TAG);
  const choices = await b.js("return document.querySelector('[id^=qc]').id");
  const kept = await b.js(`return document.querySelector('#${choices}').value`);
  await type(`#${choices}`, 'Yes');
  check('one choice alone is refused', (await tryMake()).includes('needs at least two choices'));
  await type(`#${choices}`, kept);
  await type('#qt1', '');
  check('an empty question is refused', await tryMake(), 'Please fill in question 2.');
  await type('#qt1', LONG);
  await type('#intro', '');
  check('the form fits with an endless word', await fits());
  await click('Make the survey');
  for (let i = 0; i < 150 && !(await b.js('return location.pathname')).startsWith('/s/'); i++) await b.wait(100);
  check('strange but complete input makes a survey', [await until('0 of 3 answers'), await has(TAG), await fits()], [true, true, true]);
  const id = (await b.js('return location.pathname')).split('/')[2];
  for (const hash of ['', '#q1', '#q2', '#check']) {
    await b.goto(`${base}/s/${id}${hash}`, "document.querySelector('main h1')");
    check(`and people can open it${hash ? ` at ${hash}` : ''}`, [await fits(), await b.js('return window.broken ?? 0')], [true, 0]);
  }

  await b.goto(`${base}/s/${id}/results`, "document.querySelector('main h1')");
  check('and the owner page fits', await fits());
  }

  // Nothing may vanish, jump or fail while a screen is only looked at.
  const screens = { still1: ['/', '/how', '/new', '/s/sample'], still2: ['/s/sample#q1', '/s/sample#q2', '/s/sample#check', '/s/sample/results'] };
  for (const path of Object.keys(screens).filter(part).flatMap((p) => screens[p])) {
    await b.goto(base + path, "document.querySelector('main h1')");
    await b.wait(1500);
    const before = await b.js("return document.querySelector('main').innerText");
    await b.wait(10000);
    check(`${path} is the same after ten seconds`, (await b.js("return document.querySelector('main').innerText")) === before);
  }
  check('no errors in the console', b.logs, []);
} finally {
  await b.close();
}
console.log(failed ? `${failed} failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
