// Screenshots of every screen at a laptop and a phone size, for looking at the design.
//   SIZE=wide node tools/shots.mjs [base-url] [only-these-names...]      writes tmp/shots/*.jpg
// Leave SIZE out for both sizes, or run SIZE=wide and SIZE=phone at the same time.
import fs from 'node:fs';
import { open } from './cdp.mjs';

const base = process.argv[2] ?? 'http://localhost:5180';
const only = process.argv.slice(3);
fs.mkdirSync('tmp/shots', { recursive: true });

const say = (text) => `const t=document.querySelector('textarea'); t.value=${JSON.stringify(text)}; t.dispatchEvent(new Event('input',{bubbles:true})); return true`;
const click = (text) =>
  `const b=[...document.querySelectorAll('button,a')].find(x=>x.textContent.trim().startsWith(${JSON.stringify(text)})); if(!b) throw new Error('no button: '+${JSON.stringify(text)}); b.click(); return true`;
const pick = (n = 0) => `document.querySelectorAll('input[type=radio]')[${n}].click(); return true`;
const toQ2 = [click('Start the survey'), pick(3), click('Next question')];
const toQ5 = [
  ...toQ2,
  click('Type in English'),
  say('People talk over each other, so I miss what was decided.'),
  click('Use these words'),
  pick(1),
  click('Next question'),
  click('Type in English'),
  say('Send the agenda a day early.'),
  click('Use these words'),
];
const toReview = [...toQ5, click('Skip this question')];

const flows = [
  ['home', '/', []],
  ['survey-intro', '/s/sample', []],
  ['q1-choice', '/s/sample', [click('Start the survey'), pick(0)]],
  ['q2-ways', '/s/sample', toQ2],
  ['q2-typed', '/s/sample', [...toQ2, click('Type in English'), say('The interpreter cannot keep up when people talk over each other.')]],
  ['q2-camera-notice', '/s/sample', [...toQ2, click('Answer in ASL')]],
  ['q2-no-camera', '/s/sample', [...toQ2, click('Answer in ASL'), click('I agree')]],
  ['q5-optional', '/s/sample', toQ5],
  ['review', '/s/sample', toReview],
  ['review-marked', '/s/sample', [...toQ2, click('Type in English'), say('I am the only Deaf person here, and Maria forgets to book my interpreter.'), click('Use these words'), pick(1), click('Next question'), click('Type in English'), say('Send the agenda a day early.'), click('Use these words'), click('Skip this question')]],
  ['sent', '/s/sample', [...toReview, click('Send my answers')]],
  ['sent-signed', '/how', [`sessionStorage.setItem('freely:draft:sample', JSON.stringify({q1:{choice:3},q2:{text:'People talk over each other, so I miss what was decided.',how:'signed',confirmed:true},q3:{choice:1},q4:{text:'Send the agenda a day early.',how:'signed',confirmed:true}})); setTimeout(()=>location.href='/s/sample#check',10); return true`, 'return true', 'return true', click('Send my answers')]],
  ['reply', '/s/sample/results', [click('Post the reply'), click('See it as someone')]],
  ['results-sample', '/s/sample/results', []],
  ['how', '/how', []],
  ['new', '/new', []],
].filter(([n]) => !only.length || only.includes(n));

for (const [w, h, tag] of [
  [1360, 680, 'wide'],
  [390, 780, 'phone'],
].filter(([, , tag]) => !process.env.SIZE || process.env.SIZE === tag)) {
  const b = await open({ w, h, port: 9450 + (tag === 'wide' ? 0 : 1), mobile: tag === 'phone', scale: 1 });
  for (const [name, path, steps] of flows) {
    await b.goto(base + '/', "document.querySelector('main h1')");
    await b.js('sessionStorage.clear(); localStorage.clear(); return true');
    await b.goto(base + path, "document.querySelector('main h1, main h2')");
    await b.wait(150);
    try {
      for (const s of steps) {
        await b.js(s);
        await b.wait(200);
      }
    } catch (err) {
      console.log(tag, name, 'step failed:', err.message.split('\n')[0]);
    }
    await b.wait(350);
    await b.shot(`tmp/shots/${name}-${tag}.jpg`);
    const over = await b.js('return document.documentElement.scrollWidth - document.documentElement.clientWidth');
    if (over > 0) console.log(tag, name, 'is', over, 'px too wide');
  }
  if (b.logs.length) console.log(tag, 'console errors:', b.logs.slice(0, 5));
  await b.close();
}
console.log('done');
