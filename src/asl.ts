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

/**
 * A signed clip with the controls signers asked for in ASL survey studies: play again and slower.
 * The written text is always shown next to it, so the clip is never the only way to get the question.
 */
export function aslPlayer(ref: AslRef | undefined, label: string, opts: { autoplay?: boolean; loop?: boolean; hideMissing?: boolean } = {}): HTMLElement {
  const box = h('div', { class: 'asl' });
  const status = h('p', { class: 'asl-status', role: 'status' }, 'Loading the signed version…');
  box.append(status);
  // Without a clip the box shrinks to one line, so the written text takes the space.
  const missing = (text: string) => {
    status.textContent = text;
    box.classList.add('asl-missing');
    if (opts.hideMissing) box.hidden = true;
  };
  if (!ref) {
    missing('There is no signed version of this yet.');
    return box;
  }
  void aslUrl(ref, (s) => (status.textContent = `The avatar is getting ready to sign this… ${Math.round(s)} s`)).then((url) => {
    if (!url) {
      missing('The signed version is not available right now.');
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
    video.addEventListener('error', () => {
      missing('The signed version is not available right now.');
      video.remove();
      controls.remove();
      box.prepend(status);
    });
    const again = h('button', { type: 'button', class: 'quiet small', onclick: () => ((video.currentTime = 0), void video.play()) }, 'Play again');
    const slow = h(
      'button',
      {
        type: 'button',
        class: 'quiet small',
        'aria-pressed': 'false',
        onclick: () => {
          const slower = video.playbackRate === 1;
          video.playbackRate = slower ? 0.75 : 1;
          slow.setAttribute('aria-pressed', String(slower));
          slow.textContent = slower ? 'Normal speed' : 'Slower';
        },
      },
      'Slower',
    );
    const controls = h('div', { class: 'asl-controls' }, again, slow);
    status.remove();
    box.append(video, controls);
  }).catch(() => missing('The signed version is not available right now.'));
  return box;
}
