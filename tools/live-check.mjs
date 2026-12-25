// Runs the real live path in a headless Chrome: the sample survey, question 2, the signed sample
// answer streamed into a live Sign-Speak call. Needs a running Freely with a key and the sample clips.
//   node tools/live-check.mjs [base-url]       prints the words and saves tmp/shots/live-*.jpg
import fs from 'node:fs';
import { open } from './cdp.mjs';

const base = process.argv[2] ?? 'http://localhost:5180';
fs.mkdirSync('tmp/shots', { recursive: true });
const b = await open({ w: 1360, h: 760, port: 9470 });
const click = (text) =>
  b.js(`const x=[...document.querySelectorAll('button,a')].find(e=>e.textContent.trim().startsWith(${JSON.stringify(text)})); if(!x) throw new Error('no button: '+${JSON.stringify(text)}); x.click(); return true`);

await b.goto(base + '/', "document.querySelector('main h1')");
await b.js('sessionStorage.clear(); localStorage.clear(); return true');
await b.goto(base + '/s/sample', "document.querySelector('main h2')");
await click('Start the survey');
await b.wait(400);
await b.js("document.querySelectorAll('input[type=radio]')[3].click(); return true");
await click('Next question');
await b.wait(600);
const t0 = Date.now();
await click('Watch a signed sample answer');
let words = '';
let shot = 0;
for (let i = 0; i < 120; i++) {
  await b.wait(1000);
  const s = await b.js(`return { state: document.querySelector('.state')?.textContent ?? '', words: document.querySelector('.words')?.textContent ?? '', box: document.querySelector('#answer-text')?.value ?? '', error: document.querySelector('.error')?.textContent ?? '' }`);
  if (i % 4 === 0 && shot < 6) await b.shot(`tmp/shots/live-${shot++}.jpg`);
  if (s.error) {
    console.log('ERROR:', s.error);
    break;
  }
  if (s.box) {
    words = s.box;
    console.log(`Words after ${((Date.now() - t0) / 1000).toFixed(1)} s: ${words}`);
    console.log('State:', s.state);
    break;
  }
  if (i % 5 === 0) console.log(`${i} s: ${s.state} | ${s.words.slice(0, 120)}`);
}
await b.shot('tmp/shots/live-final.jpg');
if (b.logs.length) console.log('console errors:', b.logs.slice(0, 8));
if (b.netlog.length) console.log('network failures:', b.netlog.slice(0, 8));
await b.close();
process.exit(words ? 0 : 1);
