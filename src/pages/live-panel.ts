import { ApiError } from '../api.js';
import { h, replace } from '../dom.js';
import type { CallState } from '../live/call.js';
import type { LiveSession, Mode } from '../live/session.js';
import { CameraError } from '../live/sources.js';
import type { Transcript } from '../live/transcript.js';
import { passcode } from '../local.js';

export interface LiveAnswer {
  text: string;
  segmentIds: string[];
  how: 'signed' | 'sample';
  /** The reading as it came back, before any edit. */
  reading: string;
  seconds: number | null;
}

interface Options {
  session: LiveSession;
  mode: Mode;
  org: string;
  sample?: { file: string; text: string };
  handsFree: boolean;
  onDone(answer: LiveAnswer): void;
  onType(): void;
  onSample?(): void;
  onCancel(): void;
}

/** Measured on 27 December 2026: 3.6 to 9.9 seconds, usually about 7, from the end of the signing to the last words. */
const READING_LAST = 'Reading the last words. This can take 10 seconds…';

const noWords = () => h('span', { class: 'empty' }, 'Your words appear here.');

/** The part of the question screen where a person signs an answer and checks the words. */
export function livePanel(o: Options): { el: HTMLElement; dispose(): void } {
  const el = h('div', { class: 'live' });
  const cam = h('div', { class: 'cam' });
  const stateDot = h('span', { class: 'dot' });
  const stateText = h('span', null, 'Getting ready…');
  const state = h('p', { class: 'state', role: 'status', 'aria-live': 'polite' }, stateDot, stateText);
  const words = h('div', { class: 'words', 'aria-live': 'polite', 'aria-label': 'The words Sign-Speak is reading' }, noWords());
  const controls = h('div', { class: 'actions' });
  const note = h('div');
  el.append(cam, h('div', null, state, words, note, controls));

  let disposed = false;
  let seconds: number | null = null;
  let finished = false;
  let manualSigning = false;
  let readyShown = false;
  let sampleStarted = false;
  /** The signing has stopped, so the next reading is the last one. */
  let stopped = false;

  const setState = (text: string, live = false) => {
    stateText.textContent = text;
    stateDot.hidden = !text;
    stateDot.classList.toggle('on', live);
  };

  function showPreview() {
    const stream = o.session.source?.preview;
    if (!stream) return;
    const v = h('video', { muted: true, playsInline: true, autoplay: true, class: o.mode === 'camera' ? 'mirror' : '' }) as HTMLVideoElement;
    v.muted = true;
    v.srcObject = stream;
    replace(
      cam,
      v,
      h('span', { class: 'tag' }, o.mode === 'camera' ? `${o.org} can't see this` : 'Demo'),
    );
    void v.play().catch(() => undefined);
  }

  function renderWords(t: Transcript) {
    const segs = t.segments();
    // A first guess can turn out to be nothing. It must not stay on the screen as if it were read.
    if (!segs.length) {
      replace(words, noWords());
      return;
    }
    replace(
      words,
      ...segs.flatMap((s, i) => [i ? ' ' : '', h('span', { class: s.status }, s.text)]),
    );
  }

  function buttons(...b: HTMLElement[]) {
    replace(controls, ...b);
  }

  const typeInstead = () => h('button', { type: 'button', class: 'link', onclick: () => o.onType() }, 'Type instead');
  const otherWay = () => h('button', { type: 'button', class: 'link', onclick: () => o.onCancel() }, 'Back');

  function ready() {
    readyShown = true;
    if (o.mode === 'sample') {
      if (sampleStarted) {
        if (stopped) failed("Sign-Speak couldn't read the demo this time.");
        return;
      }
      sampleStarted = true;
      setState('Sign-Speak is reading this live.', true);
      buttons();
      void playSample();
      return;
    }
    if (o.handsFree) {
      setState('Sign when you are ready. Rest your hands to stop.', true);
      buttons(checkButton(), otherWay());
      return;
    }
    setState(stopped ? "No signing was read. Keep your face and hands in the picture and try again." : '');
    stopped = false;
    const startBtn = h(
      'button',
      {
        type: 'button',
        onclick: () => {
          manualSigning = true;
          o.session.call?.startSigning();
          setState('Reading your signing…', true);
          buttons(h('button', { type: 'button', onclick: stop }, 'Done signing'));
        },
      },
      'Start signing',
    );
    buttons(startBtn, otherWay());
    startBtn.focus();
  }

  function stop() {
    manualSigning = false;
    stopped = true;
    o.session.call?.stopSigning();
    setState(READING_LAST, true);
    buttons();
  }

  async function playSample() {
    const sample = o.session.sample();
    const call = o.session.call;
    if (!sample || !call) return;
    call.startSigning();
    await sample.play();
    await sample.ended;
    if (disposed) return;
    stopped = true;
    call.stopSigning();
    setState(READING_LAST, true);
  }

  function checkButton() {
    return h('button', { type: 'button', onclick: () => review() }, 'Check my words');
  }

  function review() {
    const call = o.session.call;
    if (!call) return;
    const t = call.transcript;
    const reading = t.text();
    if (!reading) {
      setState('No signing was read yet.');
      return;
    }
    finished = true;
    setState('');
    const box = h('textarea', { id: 'answer-text', 'aria-describedby': 'answer-hint' }) as HTMLTextAreaElement;
    box.value = reading;
    const low = t.lowestConfidence();
    const hint = h(
      'p',
      { id: 'answer-hint', class: 'field-hint' },
      low !== null && low < 0.35 ? 'The reading was unsure here. Fix anything it got wrong.' : 'Fix anything it got wrong.',
    );
    const signBack = h(
      'button',
      {
        type: 'button',
        class: 'secondary',
        onclick: () => {
          const remote = call.remote;
          if (!remote) return;
          const v = h('video', { autoplay: true, playsInline: true, muted: true, 'aria-label': 'The avatar signing your words back' }) as HTMLVideoElement;
          v.muted = true;
          v.srcObject = remote;
          replace(cam, v, h('span', { class: 'tag' }, 'Your words in ASL'));
          void v.play().catch(() => undefined);
          call.readBack(box.value);
          setState('Is this what you meant?', true);
        },
      },
      'Watch it in ASL',
    );
    replace(words, h('label', { class: 'field', for: 'answer-text' }, 'Your answer'), hint, box);
    buttons(
      h(
        'button',
        {
          type: 'button',
          onclick: () => {
            const text = box.value.replace(/\s+/g, ' ').trim();
            if (!text) {
              box.focus();
              return;
            }
            o.onDone({ text, reading, segmentIds: t.segmentIds(), how: o.mode === 'sample' ? 'sample' : 'signed', seconds });
          },
        },
        'Save answer',
      ),
      signBack,
      h(
        'button',
        {
          type: 'button',
          class: 'link',
          onclick: () => {
            finished = false;
            seconds = null;
            readyShown = false;
            sampleStarted = false;
            stopped = false;
            call.stopReadBack();
            call.transcript.reset();
            replace(words, noWords());
            showPreview();
            ready();
          },
        },
        'Sign again',
      ),
    );
  }

  /** Without a call there are no words to wait for, so only the message and the ways on are shown. */
  function noCall(on: boolean) {
    state.hidden = on;
    words.hidden = on;
  }

  function failed(message: string) {
    noCall(true);
    replace(note, h('div', { class: 'error', role: 'alert' }, message));
    buttons(h('button', { type: 'button', onclick: () => void begin() }, 'Try again'), typeInstead());
  }

  function askPasscode(message: string) {
    const input = h('input', { type: 'password', id: 'passcode', autocomplete: 'off' }) as HTMLInputElement;
    replace(
      note,
      h(
        'div',
        { class: 'note' },
        h('p', null, message),
        h('label', { class: 'field', for: 'passcode' }, 'Passcode'),
        input,
        h(
          'div',
          { class: 'actions' },
          h(
            'button',
            {
              type: 'button',
              onclick: () => {
                passcode.set(input.value.trim());
                replace(note);
                void begin();
              },
            },
            'Continue',
          ),
          o.onSample ? h('button', { type: 'button', class: 'secondary', onclick: () => o.onSample?.() }, 'Watch a demo answer') : null,
          typeInstead(),
        ),
      ),
    );
    noCall(true);
    buttons();
    input.focus();
  }

  o.session.attach({
    state(s: CallState, info) {
      if (disposed || finished) return;
      if (s === 'connecting') setState('Connecting…', true);
      else if (s === 'waiting') setState(info?.position ? `Sign-Speak is busy. You are number ${info.position} in line.` : 'Sign-Speak is busy. Waiting for a place…', true);
      else if (s === 'ready') {
        if (manualSigning) return;
        if (!o.session.call?.transcript.isEmpty() && o.mode === 'camera' && !o.handsFree) {
          review();
          return;
        }
        if (o.session.call?.transcript.isEmpty() || o.handsFree) ready();
      } else if (s === 'signing') setState('Reading your signing…', true);
      else if (s === 'reading') setState(READING_LAST, true);
    },
    words(t) {
      if (disposed || finished) return;
      renderWords(t);
      const last = t.items[t.items.length - 1];
      if (o.mode === 'sample' && last?.done && !t.pending()) review();
      else if (o.handsFree && last?.done) buttons(checkButton(), typeInstead());
    },
    latency(s) {
      seconds = s;
    },
    readBack(phase) {
      if (phase === 'done') setState('Is this what you meant?');
    },
    error(message, fatal) {
      if (disposed) return;
      if (fatal) failed(message || 'The connection dropped.');
      else if (message) replace(note, h('p', { class: 'muted small' }, message));
    },
  });

  async function begin() {
    replace(note);
    noCall(false);
    // The browser may be asking for the camera, or Sign-Speak may be slow: there is always a way out.
    buttons(otherWay());
    finished = false;
    sampleStarted = false;
    stopped = false;
    try {
      await o.session.open(o.mode, { sampleFile: o.sample?.file, handsFree: o.handsFree, onStep: (t) => setState(t, true) });
      if (disposed) return;
      showPreview();
      if (o.session.call?.isReady() && !readyShown) ready();
    } catch (err) {
      if (disposed) return;
      if (err instanceof ApiError && err.code === 'passcode') return askPasscode(err.message);
      if (err instanceof CameraError || err instanceof ApiError || err instanceof Error) return failed(err.message);
      failed("The camera couldn't start. You can type instead.");
    }
  }

  void begin();
  return {
    el,
    dispose() {
      disposed = true;
      o.session.detach();
    },
  };
}
