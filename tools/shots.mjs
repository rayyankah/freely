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
const toQ2 = [click('Start'), pick(2), click('Next')];
const type = (text) => [click('Type'), say(text), click('Save answer')];
const toReview = [...toQ2, ...type('People talk at the same time and I miss what was decided.'), ...type('Send the agenda a day early.')];

const flows = [
  ['home', '/', []],
  ['survey-intro', '/s/sample', []],
  ['q1-choice', '/s/sample', [click('Start'), pick(0)]],
  ['q2-ways', '/s/sample', toQ2],
  ['q2-typed', '/s/sample', [...toQ2, click('Type'), say('The interpreter cannot keep up when people talk over each other.')]],
  ['q2-camera-notice', '/s/sample', [...toQ2, click('Answer in ASL')]],
  ['q2-no-camera', '/s/sample', [...toQ2, click('Answer in ASL'), click('I agree')]],
  ['review', '/s/sample', toReview],
  ['review-marked', '/s/sample', [...toQ2, ...type('I am the only Deaf person here, and Maria forgets to book my interpreter.'), ...type('Send the agenda a day early.')]],
  ['sent', '/s/sample', [...toReview, click('Send')]],
  ['sent-later', '/s/sample', [...toReview, click('Send'), 'return new Promise(r=>setTimeout(r,3800))']],
  ['reply', '/s/sample/results', [click('Post the reply'), click('See the reply')]],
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
    if (process.env.FULL) {
      const tall = await b.js('return document.documentElement.scrollHeight');
      await b.send('Emulation.setDeviceMetricsOverride', { width: w, height: Math.min(tall, 3000), deviceScaleFactor: 1, mobile: tag === 'phone' });
      await b.wait(700);
      await b.shot(`tmp/shots/${name}-${tag}-full.jpg`);
      await b.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: tag === 'phone' });
    }
    const over = await b.js('return document.documentElement.scrollWidth - document.documentElement.clientWidth');
    if (over > 0) console.log(tag, name, 'is', over, 'px too wide');
  }
  if (b.logs.length) console.log(tag, 'console errors:', b.logs.slice(0, 5));
  await b.close();
}
console.log('done');
