import type { AslRef } from '../shared/types.js';
import { api } from './api.js';
import { h } from './dom.js';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Finds a playable address for a signed version, waiting for the avatar if it is still being made. */
export async function aslUrl(ref: AslRef | undefined, onWait?: (seconds: number) => void, maxSeconds = 120): Promise<string | null> {
  if (!ref) return null;
  if (ref.file) return ref.file;
  if (!ref.generationId) return null;
  const started = Date.now();
  for (;;) {
    const s = await api.signStatus(ref.generationId);
    if (s.status === 'completed' && s.url) return s.url;
    if (s.status === 'failed' || s.status === 'canceled') return null;
    const seconds = (Date.now() - started) / 1000;
    if (seconds > maxSeconds) return null;
    onWait?.(seconds);
    await wait(2500);
  }
}

/** The avatar signs faster than most people do. At this rate its 40 frames a second still look smooth. */
const CALM = 0.75;

/**
 * A signed clip with the controls signers asked for in ASL survey studies: play again and another speed.
 * The written text is always shown next to it, so the clip is never the only way to get the question.
 */
export function aslPlayer(ref: AslRef | undefined, label: string, opts: { autoplay?: boolean; loop?: boolean; hideMissing?: boolean; plain?: boolean } = {}): HTMLElement {
  const box = h('div', { class: 'asl' });
  const status = h('p', { class: 'asl-status', role: 'status' }, 'Loading…');
  box.append(status);
  // Without a clip the box shrinks to one line, so the written text takes the space.
  const missing = (text: string) => {
    status.textContent = text;
    box.classList.add('asl-missing');
    if (opts.hideMissing) box.hidden = true;
  };
  if (!ref) {
    missing('Not signed yet.');
    return box;
  }
  void aslUrl(ref, (s) => (status.textContent = `Making the ASL version… ${Math.round(s)} s`)).then((url) => {
    if (!url) {
      missing('The ASL version is not available right now.');
      return;
    }
    const video = h('video', {
      src: url,
      muted: true,
      playsInline: true,
      autoplay: opts.autoplay !== false,
      loop: Boolean(opts.loop),
      preload: 'auto',
      'aria-label': label,
    }) as HTMLVideoElement;
    video.muted = true;
    video.defaultPlaybackRate = CALM;
    video.playbackRate = CALM;
    video.addEventListener('error', () => {
      missing('The ASL version is not available right now.');
      video.remove();
      controls.remove();
      box.prepend(status);
    });
    const again = h('button', { type: 'button', class: 'quiet small', onclick: () => ((video.currentTime = 0), void video.play()) }, 'Replay');
    const speed = h(
      'button',
      {
        type: 'button',
        class: 'quiet small',
        onclick: () => {
          const faster = video.playbackRate !== 1;
          video.playbackRate = faster ? 1 : CALM;
          speed.textContent = faster ? 'Slower' : 'Faster';
        },
      },
      'Faster',
    );
    const controls = h('div', { class: 'asl-controls' }, again, speed);
    status.remove();
    box.append(video);
    if (!opts.plain) box.append(controls);
  }).catch(() => missing('The ASL version is not available right now.'));
  return box;
}
