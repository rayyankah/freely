// Runs a whole survey through the camera path in a headless Chrome. A signed clip plays as the webcam
// (Chrome's own fake camera), so the camera, the live call, the check in ASL and sending are all real.
//   node tools/camera-check.mjs <clip.mjpeg> [base-url] [seconds of rest before the signing] [seconds of signing]
// Put the passcode in CODE when the site asks for one.
import fs from 'node:fs';
import path from 'node:path';
import { open } from './cdp.mjs';

const clip = path.resolve(process.argv[2]);
const base = process.argv[3] ?? 'http://localhost:5180';
const rest = Number(process.argv[4] ?? 15);
const signing = Number(process.argv[5] ?? 9);
fs.mkdirSync('tmp/shots', { recursive: true });
const init = `(()=>{ window.__ev=[]; const o=RTCPeerConnection.prototype.createDataChannel; RTCPeerConnection.prototype.createDataChannel=function(...a){ const d=o.apply(this,a); d.addEventListener('message',e=>{ try{ const j=JSON.parse(e.data); window.__ev.push([Math.round(performance.now()), j.type, j.status??j.state??'', (j.text??j.error?.code??'').slice(0,90)]) }catch{} }); return d; }; const g=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia=async c=>{ window.__asked=c; const s=await g(c); window.__cam=performance.now(); window.__track=s.getVideoTracks()[0]; return s; }; })()`;
const b = await open({ w: 1360, h: 760, port: 9471, init, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${clip}`] });
const click = (text) => b.js(`const x=[...document.querySelectorAll('button,a')].find(e=>e.textContent.trim().startsWith(${JSON.stringify(text)})); if(!x) throw new Error('no button: '+${JSON.stringify(text)}+' in '+document.querySelector('main').innerText.slice(0,300)); x.click(); return true`);
const until = async (what, expr, most) => { const t0 = Date.now(); while (Date.now() - t0 < most) { if (await b.js(`return !!(${expr})`)) return (Date.now() - t0) / 1000; const e = await b.js("return document.querySelector('.error')?.textContent ?? ''"); if (e) throw new Error(`${what}: ${e}`); await b.wait(150); } throw new Error(`${what}: nothing after ${most / 1000} s. ${await b.js("return document.querySelector('main').innerText.slice(0,300)")}`); };
const has = (text) => `[...document.querySelectorAll('button')].some(x=>x.textContent.trim().startsWith(${JSON.stringify(text)}))`;
let ok = false;
try {
  await b.goto(base + '/s/sample' + (process.env.CODE ? '?code=' + process.env.CODE : ''), "document.querySelector('main h1')");
  await click('Start the survey'); await b.wait(300);
  await b.js("document.querySelectorAll('input[type=radio]')[3].click(); return true");
  await click('Next question'); await b.wait(300);
  await click('Answer in ASL'); await b.wait(200);
  await click('I agree');
  console.log('ready to sign after', (await until('ready', has('Start signing'), 40000)).toFixed(1), 's; asked the browser for', await b.js('return JSON.stringify(window.__asked)'));
  const loop = Number(process.argv[6] ?? 45.28); // Chrome plays the clip again and again
  let from = 0; // a queue at Sign-Speak can make the first round pass
  const since = async () => await b.js('return (performance.now()-window.__cam)/1000');
  while ((await since()) - from > rest - 1.2) from += loop;
  const cam = async () => (await since()) - from;
  await b.wait(Math.max(0, (rest - 0.7 - (await cam())) * 1000));
  await click('Start signing');
  await b.wait(5000); await b.shot('tmp/shots/cam-signing.jpg');
  await b.wait(Math.max(0, (rest + signing + 0.4 - (await cam())) * 1000));
  await click('Done signing');
  await until('words', "document.querySelector('#answer-text')", 35000);
  console.log('words:', await b.js("return document.querySelector('#answer-text').value"));
  console.log('state:', await b.js("return document.querySelector('.state').textContent"));
  await b.shot('tmp/shots/cam-check.jpg');
  await click('Watch these words in ASL');
  const t0 = Date.now();
  await b.wait(4000); await b.shot('tmp/shots/cam-back.jpg');
  await until('avatar', "document.querySelector('.state').textContent.includes('finished')", 40000);
  console.log('avatar finished after', ((Date.now() - t0) / 1000).toFixed(1), 's');
  await click('Use these words'); await b.wait(800);
  console.log('camera after the answer:', await b.js('return window.__track.readyState'));
  console.log('next screen:', (await b.js("return document.querySelector('main').innerText")).slice(0, 120).replace(/\n+/g, ' | '));
  ok = true;
} catch (e) { console.log('FAILED', e.message); await b.shot('tmp/shots/cam-failed.jpg'); }
const ev = await b.js('return window.__ev'); let prev = '';
for (const e of ev) { const line = `${e[1]} ${e[2]} ${e[3]}`; if (line !== prev) console.log('  ', (e[0] / 1000).toFixed(1), line); prev = line; }
if (b.logs.length) console.log('console errors:', b.logs.slice(0, 8));
if (b.netlog.length) console.log('network failures:', b.netlog.slice(0, 8));
await b.close();
process.exit(ok ? 0 : 1);
