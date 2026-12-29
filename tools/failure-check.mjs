// Switches the internet off in the middle of the job, and lets Sign-Speak fail, to see what the person is told.
//   node tools/failure-check.mjs [base-url]
import { open } from './cdp.mjs';

const base = process.argv[2] ?? 'http://localhost:5180';
const refuse = (path, status, code, message) => `if (location.search.includes('fail=${code}')) { const f = window.fetch; window.fetch = (u, o) => String(u).includes('${path}') ? Promise.resolve(new Response(JSON.stringify({ error: { code: '${code}', message: ${JSON.stringify(message)} } }), { status: ${status} })) : f(u, o); }`;
const b = await open({ w: 390, h: 780, port: 9491, mobile: true, init: refuse('/api/call', 402, 'credits', 'Freely has used up its Sign-Speak credit for now. You can type your answer instead.') });
let failed = 0;
const check = (name, got, want = true) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `got ${JSON.stringify(got)}`);
};
const click = (t) => b.js(`const x=[...document.querySelectorAll('main button,main a')].find(e=>e.textContent.trim().startsWith(${JSON.stringify(t)})); if(!x) throw new Error('no button: '+${JSON.stringify(t)}+' on '+document.querySelector('main').innerText.slice(0,200)); x.click(); return true`).then(() => b.wait(300));
const type = (sel, t) => b.js(`const x=document.querySelector(${JSON.stringify(sel)}); x.value=${JSON.stringify(t)}; x.dispatchEvent(new Event('input',{bubbles:true})); return true`);
const has = (t) => b.js(`return document.querySelector('main').innerText.includes(${JSON.stringify(t)})`);
const until = async (t) => {
  for (let i = 0; i < 80; i++) {
    if (await has(t)) return true;
    await b.wait(100);
  }
  return false;
};
const net = (offline) => b.send('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
const OFF = 'Freely could not reach its server.';

try {
  await b.send('Network.enable');
  await b.goto(`${base}/s/sample#q1`, "document.querySelector('main input[type=radio]')");
  await b.js("document.querySelectorAll('input[type=radio]')[1].click(); return true");
  await click('Next');
  await click('Type my answer');
  await type('textarea', 'The slides come too late.');
  await net(true);
  await click('Save answer');
  await click('Type my answer');
  await type('textarea', 'Send them a day early.');
  await click('Save answer');
  check('answers can be written without internet', await has('Check and send'));
  await click('Send');
  check('Send without internet says so', await until(OFF));
  check('the answers are still there', [await has('The slides come too late.'), await has('Send them a day early.')], [true, true]);
  await net(false);
  await click('Send');
  check('Send works once the internet is back', await until('Your answers are in'));

  await b.goto(`${base}/new`, "document.querySelector('#org')");
  await type('#org', 'Test office');
  await net(true);
  await click('Make the survey');
  check('making a survey without internet says so', await until(OFF));
  check('the survey is still there', await b.js("return document.querySelector('#org').value"), 'Test office');
  await net(false);

  await b.js('localStorage.clear(); sessionStorage.clear(); return true');
  await b.goto(`${base}/s/sample?fail=credits#q2`, "document.querySelector('.ways')");
  await click('Watch a demo answer');
  check('Sign-Speak without credit is explained', await until('used up its Sign-Speak credit'));
  await click('Type instead');
  check('and typing still works', await b.js("return !!document.querySelector('main textarea')"));
  await b.goto(`${base}/s/nothinghere`, "document.querySelector('main h1')");
  check('a wrong link is explained', await until('There is no survey at this link.'));
  check('no errors in the console', b.logs, []);
} finally {
  await b.close();
}
console.log(failed ? `${failed} failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
