import type { LiveTicket } from '../api.js';
import { Transcript } from './transcript.js';

const CALLS = 'https://api.sign-speak.com/v1/realtime/calls';

export type CallState = 'connecting' | 'waiting' | 'ready' | 'signing' | 'reading' | 'ended' | 'failed';

export interface CallHandlers {
  state(state: CallState, info?: { position?: number | null }): void;
  words(t: Transcript): void;
  /** Sign Activity Detection: the person started or stopped signing toward the camera. */
  activity?(state: 'signing' | 'idle'): void;
  readBack?(phase: 'started' | 'done'): void;
  /** Seconds from the end of signing to the last locked words. */
  latency?(seconds: number): void;
  error(message: string, fatal: boolean, code?: string): void;
}

interface ServerEvent {
  type: string;
  [k: string]: unknown;
}

/**
 * One live call to Sign-Speak. The browser sends only video (no microphone); Sign-Speak sends back
 * the words while the person signs, and the avatar's video when we ask it to sign the words back.
 */
export class LiveCall {
  readonly transcript = new Transcript();
  remote: MediaStream | null = null;
  private pc: RTCPeerConnection | null = null;
  private videoTx: RTCRtpTransceiver | null = null;
  private dc: RTCDataChannel | null = null;
  private callUrl: URL | null = null;
  private secret: string;
  private admitted = false;
  private closed = false;
  private stoppedAt = 0;
  private lastWords = 0;
  private avatarRest = 0;
  private pendingCandidates: (RTCIceCandidate | null)[] = [];

  constructor(
    private ticket: LiveTicket,
    private video: MediaStreamTrack,
    private on: CallHandlers,
  ) {
    this.secret = ticket.clientSecret;
  }

  get handsFree(): boolean {
    return this.ticket.handsFree;
  }

  async open(): Promise<void> {
    this.on.state('connecting');
    const pc = new RTCPeerConnection({ iceServers: this.ticket.iceServers });
    this.pc = pc;
    const dc = pc.createDataChannel('sign-speak-events');
    this.dc = dc;
    dc.onmessage = (e) => {
      try {
        this.handle(JSON.parse(String(e.data)) as ServerEvent);
      } catch {
        /* a message we cannot read is ignored */
      }
    };
    dc.onclose = () => {
      if (!this.closed) this.end('The live call ended.');
    };
    // Sign-Speak reads audio from the first media section and video from the second, so an
    // empty audio section comes first. No microphone is ever opened.
    pc.addTransceiver('audio', { direction: 'sendrecv' });
    this.videoTx = pc.addTransceiver(this.video, { direction: 'sendrecv', streams: [new MediaStream([this.video])] });
    pc.ontrack = (e) => {
      if (e.track.kind === 'video') this.remote = e.streams[0] ?? new MediaStream([e.track]);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') this.fail('The connection to Sign-Speak failed. A network or firewall may be blocking live video. You can type your answer instead.');
    };
    pc.onicecandidate = ({ candidate }) => {
      this.pendingCandidates.push(candidate);
      if (this.callUrl) this.trickle();
    };

    await pc.setLocalDescription(await pc.createOffer());
    await this.someCandidates(pc, 1200);

    let res: Response;
    try {
      res = await fetch(CALLS, {
        method: 'POST',
        headers: { authorization: `Bearer ${this.secret}`, 'content-type': 'application/sdp' },
        body: pc.localDescription?.sdp ?? '',
      });
    } catch {
      return this.fail('Freely could not reach Sign-Speak. Check your connection, or type your answer instead.');
    }
    if (res.status !== 201) {
      const body = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
      const code = body.error?.code ?? String(res.status);
      if (res.status === 503) return this.fail('Sign-Speak is busy right now. Please try again in a minute, or type your answer.', code);
      return this.fail(`Sign-Speak did not open the call (${code}). Please try again, or type your answer.`, code);
    }
    const location = res.headers.get('location');
    if (location) this.callUrl = new URL(location, 'https://api.sign-speak.com');
    await pc.setRemoteDescription({ type: 'answer', sdp: await res.text() });
    this.trickle();
  }

  private someCandidates(pc: RTCPeerConnection, ms: number): Promise<void> {
    if (pc.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise((resolve) => {
      const t = setTimeout(resolve, ms);
      pc.addEventListener('icegatheringstatechange', () => {
        if (pc.iceGatheringState === 'complete') {
          clearTimeout(t);
          resolve();
        }
      });
    });
  }

  /** Sends the candidates gathered after the offer, as an SDP fragment (the WHIP convention). */
  private trickle(): void {
    if (!this.callUrl || !this.pc || !this.pendingCandidates.length) return;
    const byMid = new Map<string, string[]>();
    let done = false;
    for (const c of this.pendingCandidates.splice(0)) {
      if (!c || !c.candidate) {
        done = true;
        continue;
      }
      const mid = c.sdpMid ?? '0';
      if (!byMid.has(mid)) byMid.set(mid, []);
      byMid.get(mid)!.push(`a=${c.candidate}`);
    }
    const lines: string[] = [];
    for (const [mid, cands] of byMid) {
      const kind = this.pc.getTransceivers().find((t) => t.mid === mid)?.receiver.track.kind ?? 'audio';
      lines.push(`m=${kind} 9 UDP/TLS/RTP/SAVPF 0`, `a=mid:${mid}`, ...cands);
    }
    if (done) lines.push('a=end-of-candidates');
    if (!lines.length) return;
    void fetch(this.callUrl, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${this.secret}`, 'content-type': 'application/trickle-ice-sdpfrag' },
      body: lines.join('\r\n') + '\r\n',
    }).catch(() => undefined);
  }

  private send(event: Record<string, unknown>): void {
    if (this.dc?.readyState !== 'open') return;
    this.dc.send(JSON.stringify({ event_id: crypto.randomUUID(), ...event }));
  }

  private handle(ev: ServerEvent): void {
    switch (ev.type) {
      case 'session.waiting':
        this.on.state('waiting', { position: (ev.queue_position as number | null | undefined) ?? null });
        break;
      case 'session.admitted':
        this.admitted = true;
        this.on.state('ready');
        break;
      case 'slr.started':
        this.on.state('signing');
        break;
      case 'slr.transcript.delta':
        this.transcript.delta(ev as never);
        this.on.words(this.transcript);
        break;
      case 'slr.transcript.done':
        window.clearTimeout(this.lastWords);
        this.transcript.done(ev as never);
        // The time goes first: the last words open the check step, which shows it.
        if (this.stoppedAt) {
          this.on.latency?.((performance.now() - this.stoppedAt) / 1000);
          this.stoppedAt = 0;
        }
        this.on.words(this.transcript);
        if (!this.handsFree) this.on.state('ready');
        break;
      case 'sign_activity_detection.activity':
      case 'hotsign.activity': {
        const state = ev.state === 'signing' ? 'signing' : 'idle';
        if (state === 'idle') this.stoppedAt = performance.now();
        this.on.activity?.(state);
        this.on.state(state === 'signing' ? 'signing' : 'ready');
        break;
      }
      case 'slg.render.started':
        window.clearTimeout(this.avatarRest);
        this.on.readBack?.('started');
        break;
      case 'slg.render.done':
        // The avatar reports each sentence. It has finished when no new sentence starts.
        window.clearTimeout(this.avatarRest);
        if (ev.status !== 'canceled') this.avatarRest = window.setTimeout(() => this.on.readBack?.('done'), 1500);
        break;
      case 'error': {
        const e = (ev.error ?? {}) as { code?: string; message?: string };
        const fatal = Boolean(ev.fatal);
        const said: Record<string, string> = {
          quota_exceeded: 'Freely has used its Sign-Speak allowance for now. You can type your answer instead.',
          insufficient_credits: 'Freely has used up its Sign-Speak credit for now. You can type your answer instead.',
          waiting_timeout: 'The queue for a live reading was too long. Please try again later, or type your answer.',
          session_expired: 'The live call reached its time limit. Start it again to go on.',
        };
        const message = said[e.code ?? ''] ?? (fatal ? `The live call stopped (${e.code ?? 'error'}). Please start it again.` : '');
        if (fatal) this.fail(message, e.code);
        else if (message) this.on.error(message, false, e.code);
        break;
      }
      case 'session.ended':
        if (!this.closed) this.end(ev.reason === 'hung_up' ? '' : 'The live call ended.');
        break;
    }
  }

  isReady(): boolean {
    return this.admitted && !this.closed;
  }

  /** Swaps the video going into the call (camera or a signed sample) without opening a new call. */
  async replaceVideo(track: MediaStreamTrack): Promise<void> {
    if (!this.videoTx) throw new Error('The call has no video to replace.');
    await this.videoTx.sender.replaceTrack(track);
    this.video = track;
  }

  startSigning(): void {
    this.stoppedAt = 0;
    this.send({ type: 'slr.start', preroll_frames: 10 });
  }

  stopSigning(): void {
    this.stoppedAt = performance.now();
    this.on.state('reading');
    this.send({ type: 'slr.stop' });
    this.lastWords = window.setTimeout(() => {
      // Words that were already read are worth keeping: the person checks them anyway.
      if (!this.transcript.isEmpty()) this.on.state('ready');
      else this.fail('Sign-Speak did not send the last words. Please try again, or type your answer.', 'no_final');
    }, 30_000);
  }

  /** The avatar signs the words back in the same call, so the signer can check them in ASL. */
  readBack(text: string): void {
    const t = text.trim().slice(0, 10_000);
    if (t) this.send({ type: 'slg.render', text: t });
  }

  stopReadBack(): void {
    this.send({ type: 'slg.cancel' });
  }

  private fail(message: string, code?: string): void {
    this.on.error(message, true, code);
    this.on.state('failed');
    void this.hangUp();
  }

  private end(message: string): void {
    if (message) this.on.error(message, true);
    this.on.state('ended');
    void this.hangUp();
  }

  async hangUp(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    window.clearTimeout(this.lastWords);
    window.clearTimeout(this.avatarRest);
    const url = this.callUrl;
    if (url) await fetch(url, { method: 'DELETE', headers: { authorization: `Bearer ${this.secret}` } }).catch(() => undefined);
    try {
      this.dc?.close();
      this.pc?.close();
    } catch {
      /* already closed */
    }
  }
}
