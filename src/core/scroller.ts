import { ScoreRenderer, type DrawState } from './engraver';
import type { NoteItem, Score } from './model';

/** Everything that changes the picture, except the scroll position. */
export type ViewOptions = Omit<DrawState, 'beat' | 'sp' | 'stateBeat' | 'pin' | 'fitBeats' | 'anchor'> & { anchor: number };

/** Width of one painted piece of the score (CSS px). */
const CHUNK = 768;
/** Pieces kept painted on each side of the screen. */
const AHEAD = 1;
/** Soft edge where played notes slide under the pinned clefs (staff spaces). */
const FADE_SP = 1.6;

interface Chunk {
  canvas: HTMLCanvasElement;
  r: ScoreRenderer;
  painted: boolean;
}

/**
 * A scrolling score that moves at the screen's own refresh rate, always sharp.
 *
 * The score lives on a wide "strip" moved by a CSS transform animated by the
 * compositor (Web Animations), so it doesn't depend on the page's frame rate.
 * The strip is painted in pieces of a screen or so, at the screen's full pixel
 * density, only around what is visible: a long piece stays as sharp as a short
 * one, and memory stays small. When a note changes (colour, a mark), only a
 * narrow band around it is repainted.
 *
 * The cursor and the pinned clefs live on a fixed overlay canvas. Played notes
 * fade out where they slide under the clefs, and the look-ahead curtain is a
 * veil: the notes vanish but the staff lines run on.
 */
export class ScrollStrip {
  private view: HTMLDivElement;
  private strip: HTMLDivElement;
  private chunks = new Map<number, Chunk>();
  private overlayCanvas: HTMLCanvasElement;
  private overlay: ScoreRenderer;
  private probe: ScoreRenderer;
  private w = 0;
  private h = 0;
  private stripW = 0;
  private geo: { SP: number; lead: number; pxQ: number; anchorX: number; bottom: number; staffTop: number[]; staffBottom: number[] } | null = null;
  private anim: Animation | null = null;
  private overlayKey = '';
  private overlayDirty = true;
  /** Bands to repaint, in strip CSS px. */
  private dirty: [number, number][] = [];
  /** Beat the strip shows (or is gliding to) when not playing. */
  private restBeat = 0;
  private maskBeats = 0;
  private peeking = false;
  private maskKey = '';

  constructor(stage: HTMLElement, private score: Score, private opts: ViewOptions) {
    this.view = document.createElement('div');
    this.view.className = 'strip-view';
    this.strip = document.createElement('div');
    this.strip.className = 'strip';
    this.view.append(this.strip);
    this.overlayCanvas = document.createElement('canvas');
    this.overlayCanvas.className = 'strip-overlay';
    stage.append(this.view, this.overlayCanvas);
    this.overlay = new ScoreRenderer(this.overlayCanvas, false);
    // Off-screen renderer, only used to compute the layout at the stage size.
    this.probe = new ScoreRenderer(document.createElement('canvas'));
  }

  resize(w: number, h: number): void {
    if (Math.abs(w - this.w) < 0.5 && Math.abs(h - this.h) < 0.5) return;
    this.w = w;
    this.h = h;
    this.probe.resize(w, h);
    this.geo = this.probe.layout(this.score, { ...this.opts, beat: 0 });
    this.overlay.resize(w, h, 3);
    // Room for every beat, plus a screen's width so the end can scroll to the cursor.
    const { lead, pxQ } = this.geo;
    const last = this.score.measures[this.score.measures.length - 1];
    this.stripW = Math.ceil(lead + (last ? last.startBeat + last.length : 0) * pxQ + w + 40);
    this.strip.style.width = `${this.stripW}px`;
    this.strip.style.height = `${h}px`;
    for (const c of this.chunks.values()) c.canvas.remove();
    this.chunks.clear();
    this.overlayDirty = true;
    this.maskKey = '';
    if (!this.anim) this.place(this.restBeat, false);
  }

  setOptions(o: Partial<ViewOptions>): void {
    this.opts = { ...this.opts, ...o };
    this.invalidateAll();
  }

  invalidateAll(): void {
    for (const c of this.chunks.values()) c.painted = false;
    this.dirty = [];
    this.overlayDirty = true;
  }

  /** Something changed on these notes (colour, label): repaint around them. */
  invalidateNotes(notes: Iterable<NoteItem>): void {
    if (!this.geo) return;
    const { lead, pxQ, SP } = this.geo;
    for (const n of notes) {
      const x = lead + n.beat * pxQ;
      this.dirty.push([x - 4 * SP, x + 5 * SP]);
    }
  }

  /** Repaint everything between two beats. */
  invalidateSpan(fromBeat: number, toBeat: number): void {
    if (!this.geo) return;
    const { lead, pxQ, SP } = this.geo;
    this.dirty.push([lead + fromBeat * pxQ - 4 * SP, lead + toBeat * pxQ + 5 * SP]);
  }

  /**
   * Hide the notes from the current beat to `beats` ahead (0 = no curtain),
   * so they have to be read before they arrive. The curtain is fixed: the
   * music slides under it.
   */
  setMask(beats: number): void {
    this.maskBeats = beats;
    this.view.dataset.veil = String(beats);
    this.maskKey = '';
  }

  get maskedBeats(): number {
    return this.maskBeats;
  }

  /** Lift the curtain for a moment (a hint after mistakes). */
  peek(on: boolean): void {
    this.peeking = on;
    this.maskKey = '';
  }

  /** Where the cursor meets the music: its x, the y just under the lowest staff, and each staff's top and bottom. */
  cursorPoint(): { x: number; below: number; SP: number; staffTop: number[]; staffBottom: number[] } | null {
    if (!this.geo) return null;
    const { anchorX, lead, SP, bottom, staffTop, staffBottom } = this.geo;
    return { x: anchorX + lead + 1.25 * SP, below: bottom, SP, staffTop, staffBottom };
  }

  private offset(beat: number): number {
    return this.geo ? this.geo.anchorX - beat * this.geo.pxQ : 0;
  }

  /** Move to a beat: instantly, or with a short native glide (wait mode). */
  place(beat: number, glide: boolean): void {
    this.stopAnimation();
    this.restBeat = beat;
    this.strip.style.transition = glide ? 'transform 280ms cubic-bezier(0.22, 0.8, 0.24, 1)' : 'none';
    this.strip.style.transform = `translate3d(${this.offset(beat)}px, 0, 0)`;
  }

  /**
   * Scroll at constant speed: `fromBeat` is shown at performance time `atMs`,
   * then one beat every `msPerBeat`, until `toBeat`. Runs on the compositor.
   */
  play(fromBeat: number, atMs: number, msPerBeat: number, toBeat: number): void {
    this.stopAnimation();
    this.strip.style.transition = 'none';
    this.strip.style.transform = `translate3d(${this.offset(fromBeat)}px, 0, 0)`;
    if (typeof this.strip.animate !== 'function') return;
    const keyframes = [
      { transform: `translate3d(${this.offset(fromBeat)}px, 0, 0)` },
      { transform: `translate3d(${this.offset(toBeat)}px, 0, 0)` }
    ];
    const duration = Math.max(1, (toBeat - fromBeat) * msPerBeat);
    this.anim = this.strip.animate(keyframes, { duration, easing: 'linear', fill: 'forwards' });
    // The document timeline and performance.now() share the same origin.
    this.anim.startTime = atMs;
  }

  stopAnimation(): void {
    this.anim?.cancel();
    this.anim = null;
  }

  /** The piece of strip at index i, created on demand. */
  private chunk(i: number): Chunk {
    let c = this.chunks.get(i);
    if (!c) {
      const canvas = document.createElement('canvas');
      canvas.className = 'strip-chunk';
      canvas.style.left = `${i * CHUNK}px`;
      canvas.style.width = `${CHUNK}px`;
      canvas.style.height = `${this.h}px`;
      const r = new ScoreRenderer(canvas);
      r.resize(CHUNK, this.h, 3);
      this.strip.append(canvas);
      c = { canvas, r, painted: false };
      this.chunks.set(i, c);
    }
    return c;
  }

  /** Paint a piece (or a band of it, in strip px) with the music it shows. */
  private paint(i: number, c: Chunk, band?: [number, number]): void {
    if (!this.geo) return;
    const x0 = i * CHUNK;
    const region: [number, number] | undefined = band ? [Math.max(0, band[0] - x0), Math.min(CHUNK, band[1] - x0)] : undefined;
    if (region && region[1] <= region[0]) return;
    c.r.draw(this.score, {
      ...this.opts,
      // The piece starting at strip x0 is the score seen from beat x0 / pxQ.
      beat: x0 / this.geo.pxQ,
      anchor: 0,
      sp: this.geo.SP,
      stateBeat: -1e9,
      pin: false,
      cursor: false,
      barNumbers: false,
      region
    });
    if (!band) c.painted = true;
  }

  /** Pieces on screen at this beat, widened by `margin` pieces either side. */
  private wanted(beat: number, margin = AHEAD): [number, number] {
    const left = -this.offset(beat);
    const first = Math.max(0, Math.floor(left / CHUNK) - margin);
    const last = Math.min(Math.floor((this.stripW - 1) / CHUNK), Math.floor((left + this.w) / CHUNK) + margin);
    return [first, last];
  }

  /** The fades and the veil, as a mask on the (fixed) view that holds the strip. */
  private syncMask(pinEdge: number | null): [number, number][] {
    const spans: [number, number][] = [];
    if (!this.geo) return spans;
    const { SP, lead, pxQ, anchorX } = this.geo;
    const stops: string[] = [];
    if (pinEdge !== null) {
      const f = Math.round(FADE_SP * SP);
      stops.push(`transparent ${pinEdge}px`, `#000 ${pinEdge + f}px`);
      spans.push([0, pinEdge + f]);
    }
    const veil = this.maskBeats > 0 && !this.peeking;
    if (veil) {
      // Noteheads sit 0.65 SP after their beat; leave room for an accidental on either side.
      const noteX = anchorX + lead + 0.65 * SP;
      const a = Math.round(noteX - 1.6 * SP);
      const b = Math.round(Math.max(a + SP, noteX + this.maskBeats * pxQ - 1.7 * SP));
      const soft = Math.round(0.5 * SP);
      const dissolve = Math.round(1.4 * SP);
      stops.push(`#000 ${a - soft}px`, `transparent ${a}px`, `transparent ${b - dissolve}px`, `#000 ${b}px`);
      spans.push([a - soft, b]);
    }
    const key = stops.join(',');
    if (key !== this.maskKey) {
      this.maskKey = key;
      const img = stops.length ? `linear-gradient(to right, #000 0px, ${stops.join(', ')}, #000 100%)` : 'none';
      this.view.style.maskImage = img;
      this.view.style.setProperty('-webkit-mask-image', img);
      this.overlayDirty = true;
    }
    return spans;
  }

  /**
   * Call every frame with the current beat. Paints what comes on screen,
   * repaints what changed, and keeps the overlay up to date. `manual` moves
   * the strip from here (no Web Animations support).
   */
  update(beat: number, manual = false): void {
    if (!this.geo || this.w < 2) return;
    // In wait mode the strip glides to restBeat: keep both ends painted.
    const [a, b] = this.wanted(beat);
    const [ra, rb] = this.anim ? [a, b] : this.wanted(this.restBeat);
    const lo = Math.min(a, ra);
    const hi = Math.max(b, rb);
    for (const [i, c] of this.chunks) {
      if (i < lo - 1 || i > hi + 1) {
        c.canvas.remove();
        this.chunks.delete(i);
      }
    }
    // Repaint bands first (they may touch pieces about to be fully painted anyway).
    if (this.dirty.length) {
      const bands = this.dirty.sort((x, y) => x[0] - y[0]);
      this.dirty = [];
      for (const band of bands) {
        const i0 = Math.max(lo, Math.floor(band[0] / CHUNK));
        const i1 = Math.min(hi, Math.floor(band[1] / CHUNK));
        for (let i = i0; i <= i1; i++) {
          const c = this.chunks.get(i);
          if (c?.painted) this.paint(i, c, band);
        }
      }
    }
    // Everything on screen now, then at most one piece ahead per frame.
    const [va, vb] = this.wanted(beat, 0);
    const [wa, wb] = this.anim ? [va, vb] : this.wanted(this.restBeat, 0);
    let budget = 1;
    for (let i = lo; i <= hi; i++) {
      const c = this.chunk(i);
      if (c.painted) continue;
      const onScreen = (i >= va && i <= vb) || (i >= wa && i <= wb);
      if (onScreen || budget-- > 0) this.paint(i, c);
    }

    const off = this.offset(beat);
    if (manual && !this.anim) this.strip.style.transform = `translate3d(${off}px, 0, 0)`;

    // Pinned clefs show once bar 1 has gone; their key follows the current bar.
    const pinBeat = Math.max(0, beat);
    const edge = this.overlay.pinEdge(this.score, { ...this.opts, beat: pinBeat, sp: this.geo.SP } as DrawState);
    const spans = this.syncMask(edge);
    const bar = edge !== null ? this.score.measures.find((m) => m.startBeat <= beat && beat < m.startBeat + m.length) : undefined;
    const key = `${edge}:${bar?.key ?? ''}:${this.maskKey}`;
    if (key !== this.overlayKey || this.overlayDirty) {
      this.overlayKey = key;
      this.overlayDirty = false;
      this.overlay.drawOverlay(this.score, { ...this.opts, beat: edge !== null ? beat : Math.min(beat, 0), staffSpans: spans } as DrawState, true);
    }
  }

  get animated(): boolean {
    return this.anim !== null;
  }

  destroy(): void {
    this.stopAnimation();
    this.view.remove();
    this.overlayCanvas.remove();
  }
}
