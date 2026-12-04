/**
 * Reactions drawn over the score, on their own canvas, only for a few frames:
 * a right note crystallises with a short burst of ASCII sparks thrown back,
 * away from the notes still to read; a wrong one makes the ringed note glitch
 * (colour channels split, two scanlines) for about 120 ms. Nothing here stays
 * over a note to read, and nothing runs when there is nothing to show.
 * With reduced motion, both are skipped: the colours on the score say it all.
 */
import { reducedMotion } from './kit';

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  life: number;
  ch: string;
  color: string;
}

interface Glitch {
  x: number;
  y: number;
  r: number;
  born: number;
}

const RAMP = '.:-=+*#';
const GLITCH_MS = 120;

export class Fx {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private sparks: Spark[] = [];
  private glitches: Glitch[] = [];
  private raf = 0;
  private dpr = 1;
  private bad = '#ff6a55';
  private tones: Record<'good' | 'early' | 'late', string> = { good: '#9bd38a', early: '#78bff0', late: '#e483c6' };
  private font = 'monospace';
  private ro: ResizeObserver;

  constructor(private parent: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'fx';
    this.canvas.setAttribute('aria-hidden', 'true');
    parent.append(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
    this.refresh();
    // Sized ahead of time, so the first reaction never pays for a layout or a canvas allocation.
    this.ro = new ResizeObserver(() => this.fit());
    this.ro.observe(parent);
  }

  refresh(): void {
    const cs = getComputedStyle(this.parent);
    this.bad = cs.getPropertyValue('--bad').trim() || this.bad;
    for (const k of ['good', 'early', 'late'] as const) this.tones[k] = cs.getPropertyValue(`--${k}`).trim() || this.tones[k];
    this.font = cs.getPropertyValue('--mono').trim() || this.font;
  }

  private fit(): void {
    const r = this.parent.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * this.dpr));
    const h = Math.max(1, Math.round(r.height * this.dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  /** Sparks from a note just played right, at (x, y) in CSS pixels of the stage. */
  burst(x: number, y: number, tone: 'good' | 'early' | 'late'): void {
    if (reducedMotion()) return;
    const color = this.tones[tone];
    const now = performance.now();
    for (let i = 0; i < 12; i++) {
      // Thrown back and up: the half-plane behind the cursor, where nothing is left to read.
      const a = Math.PI * (0.6 + Math.random() * 0.85);
      const speed = 70 + Math.random() * 110;
      this.sparks.push({ x, y, vx: Math.cos(a) * speed, vy: -Math.abs(Math.sin(a)) * speed * (Math.random() < 0.5 ? 1 : -0.6), born: now, life: 260 + Math.random() * 160, ch: RAMP[(Math.random() * RAMP.length) | 0], color });
    }
    this.wake();
  }

  /** The ringed note glitches: a wrong key was pressed. */
  glitch(x: number, y: number, r: number): void {
    if (reducedMotion()) return;
    this.glitches.push({ x, y, r, born: performance.now() });
    this.wake();
  }

  private wake(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (now: number): void => {
    this.raf = 0;
    const { ctx, dpr } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.sparks = this.sparks.filter((s) => now - s.born < s.life);
    if (this.sparks.length) {
      ctx.font = `700 12px ${this.font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const s of this.sparks) {
        const t = (now - s.born) / 1000;
        const k = (now - s.born) / s.life;
        ctx.globalAlpha = 1 - k * k;
        ctx.fillStyle = s.color;
        // Characters cool down the ramp as they fly: # → * → . like a dying ember.
        const ch = RAMP[Math.max(0, RAMP.indexOf(s.ch) - Math.floor(k * 4))] ?? '.';
        ctx.fillText(ch, s.x + s.vx * t, s.y + s.vy * t + 60 * t * t);
      }
    }

    this.glitches = this.glitches.filter((g) => now - g.born < GLITCH_MS);
    for (const g of this.glitches) {
      const k = (now - g.born) / GLITCH_MS;
      const jitter = (Math.random() - 0.5) * 6;
      ctx.lineWidth = 2;
      // Split channels: a red ring one way, a cyan ring the other.
      ctx.globalAlpha = 0.85 * (1 - k);
      ctx.strokeStyle = 'rgba(255,40,60,1)';
      ctx.beginPath();
      ctx.arc(g.x + 3 + jitter, g.y, g.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(40,220,255,1)';
      ctx.beginPath();
      ctx.arc(g.x - 3 - jitter, g.y, g.r, 0, Math.PI * 2);
      ctx.stroke();
      // Two scanlines through the note, offset sideways.
      ctx.fillStyle = this.bad;
      ctx.globalAlpha = 0.5 * (1 - k);
      for (let i = 0; i < 2; i++) {
        const sy = g.y - g.r + Math.random() * 2 * g.r;
        ctx.fillRect(g.x - g.r * 1.8 + (Math.random() - 0.5) * 10, sy, g.r * 3.6, 1.5);
      }
    }
    ctx.globalAlpha = 1;
    if (this.sparks.length || this.glitches.length) this.raf = requestAnimationFrame(this.frame);
    else ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  };

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.canvas.remove();
  }
}
