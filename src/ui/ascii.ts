/**
 * Real-time ASCII rendering, in the spirit of donut.c: a torus drawn only
 * with characters (" .:-=+*#%@" by brightness), lit from above, turning
 * slowly. The ring carries the twelve notes: C at the front, then each
 * semitone a twelfth of a turn further. A note played swells the tube at its
 * place on the ring and lights it in the signal colour, more for a harder
 * strike; the light dies out in under a second.
 *
 * Decoupled from the app: give it a canvas host, call pulse(midi, velocity).
 * It costs well under 2 ms a frame (the average is kept in data-ms), pauses
 * while the tab is hidden or the object is off screen, and with reduced
 * motion it stands still, redrawn only when a note lights it.
 */
import { reducedMotion } from './kit';

const RAMP = '.:-=+*#%@';
const RAMP_CODES = Array.from(RAMP, (c) => c.charCodeAt(0));
const TAU = Math.PI * 2;
/** How long a note's light lasts (time constant, ms). */
const GLOW_MS = 520;

interface Pulse {
  angle: number;
  energy: number;
  width: number;
  born: number;
}

export interface AsciiOptions {
  /** Cell height in CSS px (the font size follows). */
  cell?: number;
  /** Turning speed, radians per second (around the two axes). */
  spin?: [number, number];
}

export class AsciiTorus {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private pulses: Pulse[] = [];
  private a = 0.9;
  private b = 0.4;
  private kick = 0;
  private raf = 0;
  private last = 0;
  private cols = 0;
  private rows = 0;
  private cw = 7;
  private ch = 12;
  private dpr = 1;
  private z = new Float32Array(0);
  private lum = new Int8Array(0);
  private lit = new Float32Array(0);
  private ink = '#f1e9d6';
  private signal = '#ffb340';
  private font = 'monospace';
  private visible = true;
  private onScreen = true;
  private costs: number[] = [];
  /** Sines and cosines of the sampled angles, rebuilt only when the size changes. */
  private trig = { nPhi: 0, nTheta: 0, cP: new Float32Array(0), sP: new Float32Array(0), cT: new Float32Array(0), sT: new Float32Array(0) };
  private ro: ResizeObserver;
  private io: IntersectionObserver | null = null;
  private stillTimer = 0;
  private readonly cell: number;
  private readonly spin: [number, number];

  constructor(private host: HTMLElement, opts: AsciiOptions = {}) {
    this.cell = opts.cell ?? 12;
    this.spin = opts.spin ?? [0.34, 0.15];
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'ascii';
    this.canvas.setAttribute('aria-hidden', 'true');
    host.append(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
    this.ro = new ResizeObserver(() => {
      this.fit();
      this.request();
    });
    this.ro.observe(host);
    if (typeof IntersectionObserver === 'function') {
      this.io = new IntersectionObserver((es) => {
        this.onScreen = es.some((e) => e.isIntersecting);
        this.request();
      });
      this.io.observe(host);
    }
    document.addEventListener('visibilitychange', this.onVisibility);
    this.refresh();
    this.fit();
    this.request();
  }

  /** Colours and font follow the theme: read again after a theme change. */
  refresh(): void {
    const cs = getComputedStyle(this.host);
    this.ink = cs.getPropertyValue('--ink').trim() || this.ink;
    this.signal = cs.getPropertyValue('--signal').trim() || this.signal;
    this.font = cs.getPropertyValue('--mono').trim() || this.font;
    this.request();
  }

  /** A note: the ring swells and lights where the note sits, by how hard it was played. */
  pulse(midi: number, velocity = 90): void {
    const e = Math.max(0.25, Math.min(1, velocity / 110));
    const octave = Math.floor(midi / 12) - 1;
    this.pulses.push({
      angle: ((midi % 12) / 12) * TAU,
      energy: e,
      // Low notes swell wide, high notes narrow and sharp.
      width: Math.max(0.16, 0.42 - (octave - 2) * 0.05),
      born: performance.now()
    });
    if (this.pulses.length > 24) this.pulses.shift();
    this.kick = Math.min(2.4, this.kick + e * 0.9);
    if (reducedMotion()) {
      this.drawStill();
      window.clearTimeout(this.stillTimer);
      this.stillTimer = window.setTimeout(() => this.drawStill(), GLOW_MS * 3);
    } else this.request();
  }

  /** A sweep of light around the ring, note after note, with a spin: the end of a session. */
  celebrate(): void {
    for (let i = 0; i <= 12; i++) window.setTimeout(() => this.pulse(60 + i, 70 + i * 3), i * 90);
  }

  /** Mean drawing cost of the last frames, in ms. */
  get cost(): number {
    return this.costs.length ? this.costs.reduce((a, b) => a + b, 0) / this.costs.length : 0;
  }

  private onVisibility = (): void => {
    this.visible = document.visibilityState === 'visible';
    this.request();
  };

  private fit(): void {
    const r = this.host.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(r.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * this.dpr));
    this.ctx.font = `${this.cell}px ${this.font}`;
    this.ch = this.cell;
    this.cw = this.ctx.measureText('M').width || this.cell * 0.6;
    this.cols = Math.max(8, Math.floor(r.width / this.cw));
    this.rows = Math.max(6, Math.floor(r.height / this.ch));
    const n = this.cols * this.rows;
    this.z = new Float32Array(n);
    this.lum = new Int8Array(n);
    this.lit = new Float32Array(n);
  }

  private request(): void {
    if (reducedMotion()) {
      this.drawStill();
      return;
    }
    if (this.raf || !this.visible || !this.onScreen) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (now: number): void => {
    this.raf = 0;
    if (!this.visible || !this.onScreen || !this.canvas.isConnected) return;
    const dt = Math.min(64, now - this.last) / 1000;
    this.last = now;
    const speed = 1 + this.kick;
    this.a += this.spin[0] * dt * speed;
    this.b += this.spin[1] * dt * speed;
    this.kick *= Math.exp(-dt / 0.8);
    const t0 = performance.now();
    this.render(now);
    this.costs.push(performance.now() - t0);
    if (this.costs.length > 60) this.costs.shift();
    if (this.costs.length % 30 === 0) this.canvas.dataset.ms = this.cost.toFixed(2);
    this.raf = requestAnimationFrame(this.frame);
  };

  private drawStill(): void {
    if (!this.cols) return;
    this.render(performance.now());
  }

  private render(now: number): void {
    const { cols, rows, z, lum, lit } = this;
    z.fill(0);
    lum.fill(-1);
    lit.fill(0);
    this.pulses = this.pulses.filter((p) => now - p.born < GLOW_MS * 5);

    const cA = Math.cos(this.a), sA = Math.sin(this.a);
    const cB = Math.cos(this.b), sB = Math.sin(this.b);
    const R1 = 1, R2 = 2, K2 = 5.2;
    // Fit the ring in the box, cells being about twice as tall as wide.
    const aspect = this.ch / this.cw;
    const K1 = Math.min((cols * K2 * 0.4) / (R1 + R2), (rows * aspect * K2 * 0.41) / (R1 + R2));
    const K1y = K1 / aspect;
    const cx = cols / 2, cy = rows / 2;

    // Sample the surface just densely enough to fill every cell it covers:
    // about two samples per cell along the ring and around the tube.
    const ringCells = (TAU * (R2 + R1) * K1) / K2;
    const nPhi = Math.ceil(ringCells * 1.9);
    const nTheta = Math.ceil(((TAU * R1 * K1) / K2) * 2.2) + 8;
    const tr = this.trig;
    if (tr.nPhi !== nPhi || tr.nTheta !== nTheta) {
      tr.nPhi = nPhi;
      tr.nTheta = nTheta;
      tr.cP = new Float32Array(nPhi);
      tr.sP = new Float32Array(nPhi);
      tr.cT = new Float32Array(nTheta);
      tr.sT = new Float32Array(nTheta);
      for (let i = 0; i < nPhi; i++) {
        tr.cP[i] = Math.cos((i / nPhi) * TAU);
        tr.sP[i] = Math.sin((i / nPhi) * TAU);
      }
      for (let j = 0; j < nTheta; j++) {
        tr.cT[j] = Math.cos((j / nTheta) * TAU);
        tr.sT[j] = Math.sin((j / nTheta) * TAU);
      }
    }
    const swell = new Float32Array(nPhi);
    for (let i = 0; i < nPhi; i++) {
      const phi = (i / nPhi) * TAU;
      let s = 0;
      for (const p of this.pulses) {
        let d = Math.abs(phi - p.angle) % TAU;
        if (d > Math.PI) d = TAU - d;
        s += p.energy * Math.exp(-(now - p.born) / GLOW_MS) * Math.exp(-(d * d) / (2 * p.width * p.width));
      }
      swell[i] = Math.min(1.4, s);
    }

    const { cP: CP, sP: SP, cT: CT, sT: ST } = tr;
    // Only the box the ring covers is turned into text.
    let x0 = cols, x1 = -1, y0 = rows, y1 = -1;
    // Per ring angle, the parts of the rotation that don't depend on the tube angle.
    for (let j = 0; j < nTheta; j++) {
      const cT = CT[j], sT = ST[j];
      for (let i = 0; i < nPhi; i++) {
        const cP = CP[i], sP = SP[i];
        const sw = swell[i];
        const r1 = R1 * (1 + 0.32 * sw);
        const circX = R2 + r1 * cT;
        const circY = r1 * sT;
        const x = circX * (cB * cP + sA * sB * sP) - circY * cA * sB;
        const y = circX * (sB * cP - sA * cB * sP) + circY * cA * cB;
        const ooz = 1 / (K2 + cA * circX * sP + circY * sA);
        const xp = (cx + K1 * ooz * x) | 0;
        const yp = (cy - K1y * ooz * y) | 0;
        if (xp < 0 || xp >= cols || yp < 0 || yp >= rows) continue;
        const k = yp * cols + xp;
        if (ooz <= z[k]) continue;
        z[k] = ooz;
        if (xp < x0) x0 = xp;
        if (xp > x1) x1 = xp;
        if (yp < y0) y0 = yp;
        if (yp > y1) y1 = yp;
        const L = cP * cT * sB - cA * cT * sP - sA * sT + cB * (cA * sT - cT * sA * sP);
        // Lit notes glow even on the shaded side, so a note is always seen.
        const l = Math.max(L / 1.42, sw * 0.7);
        lum[k] = l > 0 ? Math.min(RAMP.length - 1, (l * RAMP.length) | 0) : 0;
        lit[k] = sw;
      }
    }

    const { ctx, dpr } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = `${this.cell}px ${this.font}`;
    ctx.textBaseline = 'top';
    const ox = (this.canvas.width / dpr - cols * this.cw) / 2;
    const oy = (this.canvas.height / dpr - rows * this.ch) / 2;
    if (x1 < 0) return;
    // One string per row and per layer: ink for the body, signal for what a note lit.
    const w = x1 - x0 + 1;
    const baseCodes = new Uint16Array(w);
    const hotCodes = new Uint16Array(w);
    const left = ox + x0 * this.cw;
    const hotRows: [number, string][] = [];
    ctx.fillStyle = this.ink;
    ctx.globalAlpha = 0.86;
    for (let r = y0; r <= y1; r++) {
      let hasHot = false;
      for (let c = 0; c < w; c++) {
        const k = r * cols + x0 + c;
        const v = lum[k];
        const code = v < 0 ? 32 : RAMP_CODES[v];
        if (v >= 0 && lit[k] > 0.22) {
          hotCodes[c] = code;
          baseCodes[c] = 32;
          hasHot = true;
        } else {
          baseCodes[c] = code;
          hotCodes[c] = 32;
        }
      }
      ctx.fillText(String.fromCharCode.apply(null, baseCodes as unknown as number[]), left, oy + r * this.ch);
      if (hasHot) hotRows.push([r, String.fromCharCode.apply(null, hotCodes as unknown as number[])]);
    }
    if (hotRows.length) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = this.signal;
      for (const [r, line] of hotRows) ctx.fillText(line, left, oy + r * this.ch);
    }
    ctx.globalAlpha = 1;
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    window.clearTimeout(this.stillTimer);
    this.ro.disconnect();
    this.io?.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.canvas.remove();
  }
}
