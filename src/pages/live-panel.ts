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

/** The part of the question screen where a person signs an answer and checks the words. */
export function livePanel(o: Options): { el: HTMLElement; dispose(): void } {
  const el = h('div', { class: 'live' });
  const cam = h('div', { class: 'cam' });
  const stateDot = h('span', { class: 'dot' });
  const stateText = h('span', null, 'Getting ready…');
  const state = h('p', { class: 'state', role: 'status', 'aria-live': 'polite' }, stateDot, stateText);
  const words = h('div', { class: 'words', 'aria-live': 'polite', 'aria-label': 'The words Sign-Speak is reading' }, h('span', { class: 'empty' }, 'The words will appear here while you sign.'));
  const controls = h('div', { class: 'actions' });
  const note = h('div');
  el.append(cam, state, words, controls, note);

  let disposed = false;
  let seconds: number | null = null;
  let finished = false;
  let manualSigning = false;
  let readyShown = false;
  let sampleStarted = false;

  const setState = (text: string, live = false) => {
    stateText.textContent = text;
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
      h('span', { class: 'tag' }, o.mode === 'camera' ? 'Only you can see this' : "Sample: Sign-Speak's avatar is signing"),
    );
    void v.play().catch(() => undefined);
  }

  function renderWords(t: Transcript) {
    const segs = t.segments();
    if (!segs.length) return;
    replace(
      words,
      ...segs.flatMap((s, i) => [i ? ' ' : '', h('span', { class: s.status }, s.text)]),
    );
  }

  function buttons(...b: HTMLElement[]) {
    replace(controls, ...b);
  }

  const typeInstead = () => h('button', { type: 'button', class: 'quiet', onclick: () => o.onType() }, 'Type instead');

  function ready() {
    readyShown = true;
    if (o.mode === 'sample') {
      if (sampleStarted) return;
      sampleStarted = true;
      setState('Playing the signed sample. Watch the words lock in.', true);
      buttons();
      void playSample();
      return;
    }
    if (o.handsFree) {
      setState('Sign when you are ready. Freely starts reading when you sign toward the camera, and stops when you rest your hands.', true);
      buttons(checkButton(), typeInstead());
      return;
    }
    setState('Ready. Press Start, then sign your answer. Take as long as you need.');
    const startBtn = h(
      'button',
      {
        type: 'button',
        onclick: () => {
          manualSigning = true;
          o.session.call?.startSigning();
          setState('Reading your signing. Press Done when you finish.', true);
          buttons(h('button', { type: 'button', onclick: stop }, 'Done signing'));
        },
      },
      'Start signing',
    );
    buttons(startBtn, typeInstead());
    startBtn.focus();
  }

  function stop() {
    manualSigning = false;
    o.session.call?.stopSigning();
    setState('Reading the last words…', true);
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
    call.stopSigning();
    setState('Reading the last words…', true);
  }

  function checkButton() {
    return h('button', { type: 'button', onclick: () => review() }, 'Check the words');
  }

  function review() {
    const call = o.session.call;
    if (!call) return;
    const t = call.transcript;
    const reading = t.text();
    if (!reading) {
      setState("Sign-Speak didn't see any signing yet. Sign toward the camera, or type your answer.");
      return;
    }
    finished = true;
    setState(seconds !== null ? `Done. The last words locked ${seconds.toFixed(1)} seconds after the signing stopped.` : 'Done.');
    const box = h('textarea', { id: 'answer-text', 'aria-describedby': 'answer-hint' }) as HTMLTextAreaElement;
    box.value = reading;
    const low = t.lowestConfidence();
    const hint = h(
      'p',
      { id: 'answer-hint', class: 'field-hint' },
      `This is exactly what ${o.org} will get. Fix any word that is wrong.`,
      low !== null && low < 0.35 ? ' Sign-Speak was less sure about this one, so check it carefully.' : '',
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
          replace(cam, v, h('span', { class: 'tag' }, 'The avatar signs your words back'));
          void v.play().catch(() => undefined);
          call.readBack(box.value);
          setState('The avatar is signing your words back, so you can check them in ASL.', true);
        },
      },
      'Watch it signed back',
    );
    replace(words, h('label', { class: 'field', for: 'answer-text' }, `What ${o.org} will get`), hint, box);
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
        'Use these words',
      ),
      signBack,
      h(
        'button',
        {
          type: 'button',
          class: 'quiet',
          onclick: () => {
            finished = false;
            seconds = null;
            readyShown = false;
            sampleStarted = false;
            call.stopReadBack();
            call.transcript.reset();
            replace(words, h('span', { class: 'empty' }, 'The words will appear here while you sign.'));
            showPreview();
            ready();
          },
        },
        'Sign it again',
      ),
    );
  }

  function failed(message: string) {
    setState('');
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
            'Use the passcode',
          ),
          o.onSample ? h('button', { type: 'button', class: 'secondary', onclick: () => o.onSample?.() }, 'Use the signed sample') : null,
          typeInstead(),
        ),
      ),
    );
    setState('');
    buttons();
    input.focus();
  }

  o.session.attach({
    state(s: CallState, info) {
      if (disposed || finished) return;
      if (s === 'connecting') setState('Connecting to Sign-Speak…', true);
      else if (s === 'waiting') setState(info?.position ? `Waiting for a free reader at Sign-Speak. You are number ${info.position} in the queue.` : 'Waiting for a free reader at Sign-Speak…', true);
      else if (s === 'ready') {
        if (manualSigning) return;
        if (!o.session.call?.transcript.isEmpty() && o.mode === 'camera' && !o.handsFree) {
          review();
          return;
        }
        if (o.session.call?.transcript.isEmpty() || o.handsFree) ready();
      } else if (s === 'signing') setState('Reading your signing…', true);
      else if (s === 'reading') setState('Reading the last words…', true);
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
      if (phase === 'done') setState('The avatar finished. If the meaning is right, use these words.');
    },
    error(message, fatal) {
      if (disposed) return;
      if (fatal) failed(message || 'The live call stopped.');
      else if (message) replace(note, h('p', { class: 'muted small' }, message));
    },
  });

  async function begin() {
    replace(note);
    finished = false;
    try {
      await o.session.open(o.mode, { sampleFile: o.sample?.file, handsFree: o.handsFree, onStep: (t) => setState(t, true) });
      if (disposed) return;
      showPreview();
      if (o.session.call?.isReady() && !readyShown) ready();
    } catch (err) {
      if (disposed) return;
      if (err instanceof ApiError && err.code === 'passcode') return askPasscode(err.message);
      if (err instanceof CameraError || err instanceof ApiError || err instanceof Error) return failed(err.message);
      failed('The live reading could not start. You can type your answer instead.');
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
