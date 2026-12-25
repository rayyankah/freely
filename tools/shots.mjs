// Screenshots of every screen at a laptop and a phone size, for looking at the design.
//   node tools/shots.mjs [base-url] [only-these-names...]      writes tmp/shots/*.jpg
import fs from 'node:fs';
import { open } from './cdp.mjs';

const base = process.argv[2] ?? 'http://localhost:5180';
const only = process.argv.slice(3);
fs.mkdirSync('tmp/shots', { recursive: true });

const click = (text) =>
  `const b=[...document.querySelectorAll('button,a')].find(x=>x.textContent.trim().startsWith(${JSON.stringify(text)})); if(!b) throw new Error('no button: '+${JSON.stringify(text)}); b.click(); return true`;
const pick = (n = 0) => `document.querySelectorAll('input[type=radio]')[${n}].click(); return true`;
const type = (text) => `const t=document.querySelector('textarea'); t.value=${JSON.stringify(text)}; return true`;
const toQ2 = [click('Start the survey'), pick(3), click('Next question')];
const answerAll = [
  ...toQ2,
  click('Type instead'),
  type('People talk over each other, so I miss what was decided.'),
  click('Use these words'),
  click('Next question'),
  pick(1),
  click('Next question'),
  click('Type instead'),
  type('Send the agenda a day early.'),
  click('Use these words'),
  click('Next question'),
];

const flows = [
  ['home', '/', []],
  ['survey-intro', '/s/sample', []],
  ['q1-choice', '/s/sample', [click('Start the survey'), pick(0)]],
  ['q2-ways', '/s/sample', toQ2],
  ['q2-typed', '/s/sample', [...toQ2, click('Type instead'), type('The interpreter cannot keep up when people talk over each other.')]],
  ['q2-confirmed', '/s/sample', [...toQ2, click('Type instead'), type('The interpreter cannot keep up when people talk over each other.'), click('Use these words')]],
  ['q5-optional', '/s/sample', answerAll],
  ['review', '/s/sample', [...answerAll, click('Check my answers')]],
  ['sent', '/s/sample', [...answerAll, click('Check my answers'), click('Send my answers')]],
  ['results-sample', '/s/sample/results', []],
  ['how', '/how', []],
  ['new', '/new', []],
].filter(([n]) => !only.length || only.includes(n));

for (const [w, h, tag] of [
  [1360, 680, 'wide'],
  [390, 780, 'phone'],
]) {
  const b = await open({ w, h, port: 9450 + (tag === 'wide' ? 0 : 1), mobile: tag === 'phone', scale: 1 });
  for (const [name, path, steps] of flows) {
    await b.goto(base + '/', "document.querySelector('main h1')");
    await b.js('sessionStorage.clear(); localStorage.clear(); return true');
    await b.goto(base + path, "document.querySelector('main h1, main h2')");
    await b.wait(400);
    try {
      for (const s of steps) {
        await b.js(s);
        await b.wait(450);
      }
    } catch (err) {
      console.log(tag, name, 'step failed:', err.message.split('\n')[0]);
    }
    await b.wait(600);
    await b.shot(`tmp/shots/${name}-${tag}.jpg`);
  }
  if (b.logs.length) console.log(tag, 'console errors:', b.logs.slice(0, 5));
  await b.close();
}
console.log('done');
