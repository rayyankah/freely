// Makes a survey through the page, answers it three times by typing, and screenshots the owner page.
//   node tools/owner-check.mjs [base-url]
import fs from 'node:fs';
import { open } from './cdp.mjs';

const base = process.argv[2] ?? 'http://localhost:5180';
fs.mkdirSync('tmp/shots', { recursive: true });
const b = await open({ w: 1360, h: 900, port: 9480 });
const click = (text) =>
  b.js(`const x=[...document.querySelectorAll('button,a')].find(e=>e.textContent.trim().startsWith(${JSON.stringify(text)})); if(!x) throw new Error('no button: '+${JSON.stringify(text)}); x.click(); return true`);

await b.goto(base + '/new', "document.querySelector('main h1')");
await b.js(`document.querySelector('#org').value='Riverside Deaf Services (made up)'; return true`);
await click('Make the survey');
await b.wait(1500);
const url = await b.js('return location.href');
console.log('owner page:', url);
await b.shot('tmp/shots/owner-locked.jpg');
const id = url.split('/s/')[1].split('/')[0];
for (let i = 0; i < 3; i++) {
  await b.goto(`${base}/s/${id}`, "document.querySelector('main h2')");
  await b.js('sessionStorage.clear(); return true');
  await b.goto(`${base}/s/${id}`, "document.querySelector('main h2')");
  await click('Start the survey');
  await b.wait(300);
  await b.js(`document.querySelectorAll('input[type=radio]')[${i % 4}].click(); return true`);
  await click('Next question');
  await b.wait(300);
  await click('Type instead');
  await b.js(`document.querySelector('textarea').value='Answer number ${i + 1}'; return true`);
  await click('Use these words');
  await b.wait(200);
  await click('Check my answers');
  await b.wait(300);
  await click('Send my answers');
  await b.wait(1200);
}
await b.shot('tmp/shots/owner-sent.jpg');
await b.goto(`${base}/s/${id}/results`, "document.querySelector('main h1')");
await b.wait(800);
await b.shot('tmp/shots/owner-open.jpg');
const text = await b.js("return document.querySelector('main').innerText.slice(0, 1500)");
console.log(text);
if (b.logs.length) console.log('console errors:', b.logs.slice(0, 5));
await b.close();
