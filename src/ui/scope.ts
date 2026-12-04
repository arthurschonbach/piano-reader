/**
 * The oscilloscope band between the score and the keys: a fine trace that
 * lives with what is played. The piano makes its own sound, so the trace is
 * drawn from the notes themselves: one sine per held note, its pitch setting
 * how many cycles cross the band, its velocity the height, decaying like a
 * piano string and fading fast once let go. The previous frame fades instead
 * of being wiped, which gives the phosphor persistence.
 *
 * It only runs while something sounds, stops when the trace has died, and
 * draws nothing on the frame a note arrives that the note itself waits for.
 */
import type { NoteBus } from '../input/bus';
import { reducedMotion } from './kit';

interface Voice {
  midi: number;
  amp: number;
  on: number;
  off: number | null;
  phase: number;
}

/** Held: a piano string decays, then sustains low. Released: gone in about 150 ms. */
const DECAY_MS = 900;
const RELEASE_MS = 120;

export class Scope {
  readonly el: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private voices = new Map<number, Voice>();
  private raf = 0;
  private quietSince = 0;
  private color = '#ffb340';
  private glow = true;
  private dpr = 1;
  private offBus: () => void;
  private ro: ResizeObserver;

  constructor(parent: HTMLElement, bus: NoteBus) {
    this.el = document.createElement('div');
    this.el.className = 'scope';
    this.el.setAttribute('aria-hidden', 'true');
    this.canvas = document.createElement('canvas');
    this.el.append(this.canvas);
    parent.append(this.el);
    this.ctx = this.canvas.getContext('2d')!;
    this.offBus = bus.on((e) => {
      const now = performance.now();
      if (e.on) this.voices.set(e.midi, { midi: e.midi, amp: Math.max(0.25, e.velocity / 127), on: now, off: null, phase: Math.random() * Math.PI * 2 });
      else {
        const v = this.voices.get(e.midi);
        if (v && v.off === null) v.off = now;
      }
      this.wake();
    });
    this.ro = new ResizeObserver(() => this.fit());
    this.ro.observe(this.el);
    this.fit();
  }

  /** Colours follow the theme: read again after a theme change. */
  refresh(): void {
    const cs = getComputedStyle(this.el);
    this.color = cs.getPropertyValue('--signal').trim() || this.color;
    this.glow = document.documentElement.dataset.theme !== 'light';
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.drawFlat();
  }

  private fit(): void {
    const r = this.el.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * this.dpr));
    const h = Math.max(1, Math.round(r.height * this.dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.refresh();
  }

  private wake(): void {
    if (this.raf) return;
    // Never in the note's own handler: the trace is drawn with the next frame.
    this.raf = requestAnimationFrame(reducedMotion() ? this.still : this.frame);
  }

  private still = (): void => {
    this.raf = 0;
    this.drawStatic();
  };

  private frame = (now: number): void => {
    this.raf = 0;
    const alive = this.draw(now);
    if (alive) this.quietSince = 0;
    else if (!this.quietSince) this.quietSince = now;
    // Keep fading the last trace for a moment, then stop until the next note.
    if (alive || now - this.quietSince < 400) this.raf = requestAnimationFrame(this.frame);
    else this.drawFlat();
  };

  private level(v: Voice, now: number): number {
    const held = now - v.on;
    let a = v.amp * (0.28 + 0.72 * Math.exp(-held / DECAY_MS));
    if (v.off !== null) a *= Math.exp(-(now - v.off) / RELEASE_MS);
    return a;
  }

  /** One frame of trace. Returns false once every voice has died out. */
  private draw(now: number): boolean {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    // Phosphor persistence: the last frames fade rather than vanish.
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';

    const live: { cycles: number; amp: number; phase: number }[] = [];
    let total = 0;
    for (const v of this.voices.values()) {
      const a = this.level(v, now);
      if (a < 0.01) {
        this.voices.delete(v.midi);
        continue;
      }
      const f = 440 * Math.pow(2, (v.midi - 69) / 12);
      // C2 = 1 cycle across the band, C4 = 4, C6 = 16; a slow drift keeps it alive.
      live.push({ cycles: f / 65.41, amp: a, phase: v.phase + (now - v.on) * 0.0018 * (f / 261.6) });
      total += a;
    }
    if (!live.length) return false;
    const norm = Math.max(1, total);
    const pad = 16 * this.dpr;
    const span = W - 2 * pad;
    const step = 2 * this.dpr;
    const mid = H / 2;
    const swing = H * 0.42;
    ctx.beginPath();
    for (let x = 0; x <= span; x += step) {
      const t = x / span;
      let y = 0;
      for (const l of live) y += l.amp * Math.sin(2 * Math.PI * l.cycles * t + l.phase);
      // The ends are tied down, like a trace that starts and ends on the axis.
      const edge = Math.sin(Math.PI * t);
      const py = mid - (y / norm) * swing * edge;
      if (x === 0) ctx.moveTo(pad + x, py);
      else ctx.lineTo(pad + x, py);
    }
    ctx.strokeStyle = this.color;
    if (this.glow) {
      ctx.globalAlpha = 0.14;
      ctx.lineWidth = 4 * this.dpr;
      ctx.stroke();
    }
    ctx.globalAlpha = 0.95;
    ctx.lineWidth = 1.2 * this.dpr;
    ctx.stroke();
    ctx.globalAlpha = 1;
    return true;
  }

  /** The resting trace: a faint flat line on the axis. */
  private drawFlat(): void {
    const { ctx, canvas } = this;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const pad = 16 * this.dpr;
    ctx.strokeStyle = this.color;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 1 * this.dpr;
    ctx.beginPath();
    ctx.moveTo(pad, canvas.height / 2);
    ctx.lineTo(canvas.width - pad, canvas.height / 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /** Reduced motion: one still trace per change, no animation. */
  private drawStatic(): void {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (!this.draw(performance.now())) this.drawFlat();
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.offBus();
    this.ro.disconnect();
    this.el.remove();
  }
}
