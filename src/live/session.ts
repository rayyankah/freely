import { api } from '../api.js';
import { passcode } from '../local.js';
import { LiveCall, type CallHandlers } from './call.js';
import { cameraSource, sampleSource, type SampleSource, type SigningSource } from './sources.js';

export type Mode = 'camera' | 'sample';

/**
 * Keeps one live call for the whole survey, so a person who answers several questions in ASL
 * does not wait for a new connection each time. The view that is on screen receives the events.
 */
export class LiveSession {
  call: LiveCall | null = null;
  source: SigningSource | null = null;
  mode: Mode | null = null;
  private sampleFile = '';
  private sink: Partial<CallHandlers> = {};
  private lastState: Parameters<CallHandlers['state']> | null = null;

  private dispatch: CallHandlers = {
    state: (s, info) => {
      this.lastState = [s, info];
      this.sink.state?.(s, info);
    },
    words: (t) => this.sink.words?.(t),
    activity: (s) => this.sink.activity?.(s),
    readBack: (p) => this.sink.readBack?.(p),
    latency: (s) => this.sink.latency?.(s),
    error: (m, f, c) => this.sink.error?.(m, f, c),
  };

  constructor(private surveyId: string) {}

  attach(sink: Partial<CallHandlers>): void {
    this.sink = sink;
    if (this.lastState && this.call?.isReady()) sink.state?.(...this.lastState);
  }

  detach(): void {
    this.sink = {};
  }

  reusable(mode: Mode, sampleFile = ''): boolean {
    return Boolean(this.call?.isReady() && this.mode === mode && (mode === 'camera' || this.sampleFile === sampleFile));
  }

  async open(mode: Mode, opts: { sampleFile?: string; handsFree?: boolean; onStep?: (text: string) => void } = {}): Promise<void> {
    if (this.reusable(mode, opts.sampleFile)) {
      this.call!.transcript.reset();
      this.dispatch.state('ready');
      return;
    }
    // A call without hands-free start can take another video at once: swap the camera or the
    // sample in, instead of waiting for a new connection.
    const swap = this.call?.isReady() && !this.call.handsFree && !opts.handsFree;
    if (swap) {
      opts.onStep?.(mode === 'camera' ? 'Starting your camera. Your browser may ask you to allow it.' : 'Loading the signed sample…');
      const source = mode === 'camera' ? await cameraSource() : await sampleSource(opts.sampleFile ?? '');
      try {
        await this.call!.replaceVideo(source.track);
        this.source?.stop();
        this.source = source;
        this.mode = mode;
        this.sampleFile = opts.sampleFile ?? '';
        this.call!.transcript.reset();
        this.dispatch.state('ready');
        return;
      } catch {
        source.stop();
      }
    }
    await this.close();
    opts.onStep?.(mode === 'camera' ? 'Starting your camera. Your browser may ask you to allow it.' : 'Loading the signed sample…');
    const source = mode === 'camera' ? await cameraSource() : await sampleSource(opts.sampleFile ?? '');
    try {
      opts.onStep?.('Connecting to Sign-Speak…');
      const ticket = await api.call(this.surveyId, mode, Boolean(opts.handsFree), passcode.get() || undefined);
      const call = new LiveCall(ticket, source.track, this.dispatch);
      this.call = call;
      this.source = source;
      this.mode = mode;
      this.sampleFile = opts.sampleFile ?? '';
      await call.open();
    } catch (err) {
      source.stop();
      this.call = null;
      this.source = null;
      this.mode = null;
      throw err;
    }
  }

  sample(): SampleSource | null {
    return this.mode === 'sample' ? (this.source as SampleSource) : null;
  }

  async close(): Promise<void> {
    const call = this.call;
    const source = this.source;
    this.call = null;
    this.source = null;
    this.mode = null;
    this.lastState = null;
    source?.stop();
    await call?.hangUp();
  }
}
