/**
 * Keeps the words of one answer as they arrive from a live call. In continuous mode each phrase
 * moves from tentative to finalizing to final; otherwise an utterance is tentative until it is done.
 * Each update replaces the phrases of its utterance; nothing is appended twice.
 */

export type SegmentStatus = 'tentative' | 'finalizing' | 'final';

export interface LiveSegment {
  id?: string;
  text: string;
  status: SegmentStatus;
}

export interface Utterance {
  id: string;
  segments: LiveSegment[];
  done: boolean;
  confidence: number | null;
}

interface WireSegment {
  id?: string;
  text?: string;
  status?: string;
}

export interface DeltaEvent {
  item_id?: string;
  text?: string;
  segments?: WireSegment[];
}

export interface DoneEvent extends DeltaEvent {
  confidence?: number | null;
}

function asStatus(s: string | undefined, fallback: SegmentStatus): SegmentStatus {
  return s === 'final' || s === 'finalizing' || s === 'tentative' ? s : fallback;
}

function tidy(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export class Transcript {
  items: Utterance[] = [];

  private item(id: string): Utterance {
    let it = this.items.find((x) => x.id === id);
    if (!it) {
      it = { id, segments: [], done: false, confidence: null };
      this.items.push(it);
    }
    return it;
  }

  delta(ev: DeltaEvent): void {
    const it = this.item(ev.item_id ?? `item-${this.items.length}`);
    if (it.done) return;
    const segs = (ev.segments ?? []).filter((s) => s && typeof s.text === 'string' && s.text.trim());
    if (segs.length) {
      it.segments = segs.map((s) => ({ id: s.id, text: tidy(s.text ?? ''), status: asStatus(s.status, 'tentative') }));
    } else if (typeof ev.text === 'string') {
      it.segments = ev.text.trim() ? [{ text: tidy(ev.text), status: 'tentative' }] : [];
    }
  }

  done(ev: DoneEvent): void {
    const it = this.item(ev.item_id ?? `item-${this.items.length}`);
    const segs = (ev.segments ?? []).filter((s) => s && typeof s.text === 'string' && s.text.trim());
    it.segments = segs.length
      ? segs.map((s) => ({ id: s.id, text: tidy(s.text ?? ''), status: 'final' as const }))
      : typeof ev.text === 'string' && ev.text.trim()
        ? [{ text: tidy(ev.text), status: 'final' }]
        : [];
    it.done = true;
    it.confidence = typeof ev.confidence === 'number' ? ev.confidence : null;
  }

  /** Every phrase in order, for display. */
  segments(): LiveSegment[] {
    return this.items.flatMap((it) => it.segments);
  }

  /** The whole answer so far, locked or not. */
  text(): string {
    return tidy(this.segments().map((s) => s.text).join(' '));
  }

  /** Only what is locked. */
  finalText(): string {
    return tidy(this.items.filter((i) => i.done).flatMap((i) => i.segments.map((s) => s.text)).join(' '));
  }

  pending(): boolean {
    return this.items.some((i) => !i.done && i.segments.length > 0);
  }

  segmentIds(): string[] {
    return this.items.filter((i) => i.done).flatMap((i) => i.segments.map((s) => s.id).filter((x): x is string => Boolean(x)));
  }

  /** The lowest confidence of any finished utterance. Sign-Speak says the score is relative, not a probability. */
  lowestConfidence(): number | null {
    const c = this.items.filter((i) => i.done && i.confidence !== null).map((i) => i.confidence as number);
    return c.length ? Math.min(...c) : null;
  }

  isEmpty(): boolean {
    return this.text() === '';
  }

  reset(): void {
    this.items = [];
  }
}
