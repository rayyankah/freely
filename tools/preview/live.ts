// A design preview of the signing screen, for working on its layout without a key or a camera.
// It is not part of the site: the words below are made-up events, not a reading by Sign-Speak.
//   npx vite --port 5181, then open /tools/preview/live.html#ready | #signing | #check | #back | #empty
import '../../src/styles.css';
import { h } from '../../src/dom.js';
import type { LiveSession } from '../../src/live/session.js';
import { Transcript } from '../../src/live/transcript.js';
import { livePanel } from '../../src/pages/live-panel.js';

const canvas = h('canvas', { width: 640, height: 480 });
const ctx = canvas.getContext('2d')!;
const paint = () => {
  ctx.fillStyle = '#8b8678';
  ctx.fillRect(0, 0, 640, 480);
  ctx.fillStyle = '#fff';
  ctx.font = '28px sans-serif';
  ctx.fillText('camera picture', 225, 250);
  requestAnimationFrame(paint);
};
paint();
const preview = canvas.captureStream(10);

const transcript = new Transcript();
type Sink = Parameters<LiveSession['attach']>[0];
let sink: Sink = {};
const call = { transcript, remote: preview, isReady: () => true, startSigning: () => sink.state?.('signing'), stopSigning: () => sink.state?.('reading'), readBack: () => sink.readBack?.('started'), stopReadBack: () => undefined };
const session = { call, source: { preview, stop: () => undefined }, attach: (s: Sink) => (sink = s), detach: () => undefined, open: async () => sink.state?.('ready'), sample: () => null };

const panel = livePanel({ session: session as unknown as LiveSession, mode: 'camera', org: 'Alder Street Library', handsFree: false, onDone: () => undefined, onType: () => undefined, onCancel: () => undefined });
document.getElementById('app')!.append(
  h('main', { id: 'main' }, h('div', { class: 'survey-head' }, h('p', { class: 'org' }, 'Alder Street Library · Staff survey 2027')), h('h1', { class: 'qtext' }, 'What is one thing that makes team meetings hard for you?'), h('div', { class: 'qgrid signing' }, h('div', { class: 'asl' }, h('p', { class: 'asl-status' }, 'The signed question plays here.')), panel.el)),
);

const press = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === text)?.click();
const stage = location.hash.slice(1);
const phrases = ['People talk over each other,', 'so the interpreter cannot keep up', 'and I miss'];
setTimeout(() => {
  if (stage === 'ready') return;
  press('Start signing');
  if (stage === 'empty') {
    press('Done signing');
    sink.state?.('ready');
    return;
  }
  transcript.delta({ item_id: 'a', segments: phrases.map((text, i) => ({ text, status: (['final', 'finalizing', 'tentative'] as const)[i] })) });
  sink.words?.(transcript);
  if (stage === 'signing') return;
  press('Done signing');
  transcript.done({ item_id: 'a', segments: [{ id: 'seg_a', text: 'People talk over each other, so the interpreter cannot keep up and I miss what was decided.' }], confidence: 0.6 });
  sink.latency?.(1.2);
  sink.state?.('ready');
  if (stage === 'back') press('Watch these words in ASL');
}, 500);
