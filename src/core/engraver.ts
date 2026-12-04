import { CanvasContext, Glyph } from 'vexflow';
import { noteName, measureAt, spellOfMidi, totalBeats, type Measure, type NoteItem, type Score } from './model';

const K = 0.001036;
/** Score colors. Swapped wholesale for dark mode via setPalette(). */
export interface Palette {
  paper: string;
  ink: string;
  played: string;
  rest: string;
  restPlayed: string;
  staff: string;
  bar: string;
  accent: string;
  good: string;
  /** Too soon (an early attack, a key let go early): cool. */
  early: string;
  /** Too late (a late attack, a note held too long): warm. */
  late: string;
  bad: string;
  halo: string;
  haloBad: string;
  labelHalo: string;
}

/* Print: ink on paper, the engraved edition. The signal (amber, darkened for paper) marks the note to play. */
export const LIGHT: Palette = {
  paper: '#f2ecdf', ink: '#1b1813', played: '#bdb4a2', rest: '#2a2722', restPlayed: '#cfc7b6',
  staff: '#bfb6a3', bar: '#958c7a', accent: '#a65800', good: '#2c7343', early: '#22609f', late: '#9c2e79', bad: '#b8301c',
  halo: 'rgba(166,88,0,0.12)', haloBad: 'rgba(184,48,28,0.14)', labelHalo: 'rgba(242,236,223,0.94)'
};

/* Phosphor: the engraving in cream on a warm black; amber for what is played now. */
export const DARK: Palette = {
  paper: '#0d0c0a', ink: '#f1e9d6', played: '#5c564a', rest: '#e6ddc8', restPlayed: '#45403a',
  staff: '#4d483e', bar: '#7d7565', accent: '#ffb340', good: '#9bd38a', early: '#78bff0', late: '#e483c6', bad: '#ff6a55',
  halo: 'rgba(255,179,64,0.16)', haloBad: 'rgba(255,106,85,0.2)', labelHalo: 'rgba(13,12,10,0.94)'
};

let P: Palette = DARK;

/** Bar numbers and note names: the app's monospace when loaded, else the system's. */
const NUM_FONT = '"JetBrains Mono Variable", ui-monospace, Menlo, monospace';
const UI_FONT = '"JetBrains Mono Variable", ui-monospace, Menlo, monospace';

export function setPalette(p: Palette): void {
  P = p;
}

export function currentPalette(): Palette {
  return P;
}

/** Wait-mode feedback per note: to play now, right first time, right after mistakes, wrong key just pressed. */
export type Mark = 'current' | 'ok' | 'early' | 'late' | 'bad';

const SHARP_STEPS = [3, 0, 4, 1, 5, 2, 6];
const FLAT_STEPS = [6, 2, 5, 1, 4, 0, 3];
const PRINTED_ALTER: Record<string, number> = {
  sharp: 1, natural: 0, flat: -1, 'double-sharp': 2, 'sharp-sharp': 2,
  'double-flat': -2, 'flat-flat': -2, 'natural-sharp': 1, 'natural-flat': -1
};

interface GlyphBox { w: number; h: number; above: number; below: number; xoff: number; }
const gCache = new Map<string, GlyphBox>();

let VCTX: CanvasContext;
let RAW: CanvasRenderingContext2D;

/**
 * Glyph outlines turned into Path2D once, then filled natively each frame.
 * Re-walking VexFlow's outlines on every frame was the main cost of a redraw.
 */
const pathCache = new Map<string, Path2D>();
const HAS_PATH2D = typeof Path2D !== 'undefined';

function glyphPath(code: string, point: number): Path2D {
  const key = `${code}@${point}`;
  let p = pathCache.get(key);
  if (!p) {
    const path = new Path2D();
    const rec = {
      beginPath: () => undefined,
      fill: () => undefined,
      moveTo: (x: number, y: number) => path.moveTo(x, y),
      lineTo: (x: number, y: number) => path.lineTo(x, y),
      quadraticCurveTo: (a: number, b: number, x: number, y: number) => path.quadraticCurveTo(a, b, x, y),
      bezierCurveTo: (a: number, b: number, c: number, d: number, x: number, y: number) => path.bezierCurveTo(a, b, c, d, x, y)
    };
    Glyph.renderGlyph(rec as unknown as CanvasContext, 0, 0, point, code);
    pathCache.set(key, path);
    p = path;
  }
  return p;
}

function gbox(code: string, em: number): GlyphBox {
  const key = `${code}@${em}`;
  let b = gCache.get(key);
  if (!b) {
    const point = em / (1000 * K);
    const g = new Glyph(code, point);
    const m = g.metrics;
    const fd = m.font.getData().glyphs[code];
    const s = point * K * (m.scale ?? 1);
    const yMax = fd.y_max ?? fd.ha;
    const yMin = fd.y_min ?? 0;
    b = {
      w: (m.x_max - m.x_min) * s,
      h: (yMax - yMin) * s,
      above: yMax * s,
      below: -yMin * s,
      xoff: m.x_min * s
    };
    gCache.set(key, b);
  }
  return b;
}

function drawG(
  code: string, em: number, x: number, y: number,
  anchorY: 'b' | 't' | 'bink' | 'cink' = 'b'
): void {
  const b = gbox(code, em);
  const point = em / (1000 * K);
  let gy = y;
  if (anchorY === 't') gy = y + b.above;
  else if (anchorY === 'bink') gy = y - b.below;
  else if (anchorY === 'cink') gy = y + (b.above - b.below) / 2;
  if (!HAS_PATH2D) {
    Glyph.renderGlyph(VCTX, x - b.xoff, gy, point, code);
    return;
  }
  const path = glyphPath(code, point);
  RAW.translate(x - b.xoff, gy);
  RAW.fill(path);
  RAW.translate(-(x - b.xoff), -gy);
}

interface Cluster {
  staff: number;
  voice: number;
  beat: number;
  x: number;
  primary: NoteItem;
  members: NoteItem[];
  rest: boolean;
  grace: boolean;
  base: number;
  dur: number;
  end: number;
  state: number;
  mark?: Mark;
}

export interface DrawState {
  beat: number;
  lookahead: number;
  names: boolean;
  zoom: number;
  /** Horizontal space per beat, in staff spaces (default 11). */
  pxPerBeat?: number;
  /** Cursor position as a fraction of the width (default 0.3). */
  anchor?: number;
  marks?: ReadonlyMap<NoteItem, Mark>;
  /** Force the staff space (tiles of a scrolling view). */
  sp?: number;
  /** Beat used to grey out played notes (default: beat). */
  stateBeat?: number;
  /** Pin clefs on the left once bar 1 has scrolled away (default true). */
  pin?: boolean;
  /** Fit this many beats in the width, starting at beat 0 (static sheet). */
  fitBeats?: number;
  /** Draw the vertical play-position line (default true). */
  cursor?: boolean;
  /** Draw suggested fingers (default true). */
  fingers?: boolean;
  /** Notes whose name is shown even when `names` is off (hints). */
  labels?: ReadonlySet<NoteItem>;
  /** Notes let go too early ("short") or held into the next one ("long"): drawn on the stem. */
  holdFlags?: ReadonlyMap<NoteItem, HoldFlag>;
  /** A wrong key played for this note: a red ghost head at the pitch actually played. */
  ghosts?: ReadonlyMap<NoteItem, number>;
  /** Space kept free above and below the staves (px), e.g. for the timing lanes. */
  margin?: number;
  /** Bar numbers above the staff (default true; the scrolling view shows the bar elsewhere). */
  barNumbers?: boolean;
  /** Overlay only: horizontal spans (px) where the staff lines are redrawn above the music. */
  staffSpans?: [number, number][];
  /** Repaint only this horizontal band (CSS px), leaving the rest of the canvas as it is. */
  region?: [number, number];
}

export type HoldFlag = 'short' | 'long';

export interface ViewGeom {
  anchorX: number;
  lead: number;
  pxQ: number;
}

function idxOf(n: NoteItem): number {
  return n.spell.octave * 7 + n.spell.step;
}

function stateOf(beat: number, end: number, t: number, lookahead: number): number {
  if (end <= t + 1e-9) return 0;
  if (t >= beat - 1e-9 && t < end) return 2;
  if (beat > t && beat <= t + lookahead) return 1;
  return 3;
}

function colorOf(state: number, hand: number, rest: boolean): string {
  void hand;
  if (rest) return state === 0 ? P.restPlayed : P.rest;
  if (state === 0) return P.played;
  return P.ink;
}

function clusterColor(c: Cluster, staff: number): string {
  if (c.mark && !c.rest) {
    return c.mark === 'current' ? P.ink : c.mark === 'ok' ? P.good : c.mark === 'early' ? P.early : c.mark === 'late' ? P.late : P.bad;
  }
  return colorOf(c.state, staff, c.rest);
}

function accGlyph(alter: number): string {
  if (alter === 2) return 'accidentalDoubleSharp';
  if (alter === -2) return 'accidentalDoubleFlat';
  if (alter === 1) return 'accidentalSharp';
  if (alter === -1) return 'accidentalFlat';
  return 'accidentalNatural';
}

function keyAlter(fifths: number, step: number): number {
  if (fifths > 0) {
    const i = SHARP_STEPS.indexOf(step);
    return i >= 0 && i < fifths ? 1 : 0;
  }
  if (fifths < 0) {
    const i = FLAT_STEPS.indexOf(step);
    return i >= 0 && i < -fifths ? -1 : 0;
  }
  return 0;
}

export class ScoreRenderer {
  private ctx: CanvasRenderingContext2D;
  private vctx: CanvasContext;
  private w = 0;
  private h = 0;
  lastView: ViewGeom = { anchorX: 0, lead: 0, pxQ: 110 };

  constructor(private canvas: HTMLCanvasElement, opaque = true) {
    // Opaque canvas: we paint the paper ourselves, so the browser can skip alpha blending.
    // Overlays (pinned clefs over a moving score) need transparency.
    const c = canvas.getContext('2d', { alpha: !opaque });
    if (!c) throw new Error('Canvas 2D unavailable');
    this.ctx = c;
    this.vctx = new CanvasContext(c);
  }

  beatAt(xCss: number, currentBeat: number): number {
    const { anchorX, lead, pxQ } = this.lastView;
    return currentBeat + (xCss - anchorX - lead) / pxQ;
  }

  /** `maxScale` caps the pixel density (a very wide canvas must stay within browser limits). */
  resize(w: number, h: number, maxScale = 2): void {
    // Resizing a canvas reallocates it: skip when nothing changed.
    if (Math.abs(w - this.w) < 0.5 && Math.abs(h - this.h) < 0.5) return;
    const dpr = Math.min(maxScale, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.w = w;
    this.h = h;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private measureWidths(SP: number, m0: Measure): { clefW: number; timeW: number; keyW: number } {
    const clefW = Math.max(gbox('gClef', 4 * SP).w, gbox('fClef', 4 * SP).w);
    const timeW = m0.time ? digitWidth(m0.time[0], SP) + digitWidth(m0.time[1], SP) + 0.6 * SP : 0;
    const keyW = Math.abs(m0.key) * 1.08 * SP + 0.9 * SP;
    return { clefW, timeW, keyW };
  }

  /** Layout shared by draw() and drawOverlay(). */
  private geom(score: Score, s: DrawState) {
    const { w, h } = this;
    const U = s.zoom;
    const single = (score.staves ?? 2) < 2;
    let SP = 10 * U;
    // A lone staff still needs room for ledger lines and note names below it.
    const mg = 2 * (s.margin ?? 0);
    // Staves plus about two ledger lines of room on each side.
    const maxSP = single ? (h - 8 - mg) / 10 : (h - 8 - mg) / 19;
    if (SP > maxSP) SP = Math.max(4, maxSP);
    // Narrow screens (phone in portrait): keep a few notes of look-ahead visible.
    SP = Math.max(4, Math.min(SP, w / 26));
    // Tiles of a scrolling view must share the visible canvas's size.
    if (s.sp) SP = s.sp;
    const staffH = 4 * SP;
    const gap = 6.5 * SP;
    const contentTotal = single ? staffH : staffH * 2 + gap;
    const trebleTop = Math.max(2.4 * SP + (s.margin ?? 0), Math.round((h - contentTotal) / 2));
    const trebleBottom = trebleTop + staffH;
    const bassTop = trebleBottom + gap;
    const bassBottom = bassTop + staffH;
    const staffTop = [trebleTop, bassTop];
    const staffBottom = [trebleBottom, bassBottom];
    // Lowest staff line as a diatonic index: E4 for a treble staff, G2 for a bass staff.
    const clefsArr = score.clefs ?? ['G', 'F'];
    const bottomIdx = [0, 1].map((st) => ((clefsArr[st] ?? (st ? 'F' : 'G')) === 'F' ? 18 : 30));
    const yIdxFor = (st: number) => (idx: number) => staffBottom[st] - (idx - bottomIdx[st]) * (SP / 2);

    const m0 = score.measures[0];
    const lead = m0 ? (() => {
      const mw = this.measureWidths(SP, m0);
      return mw.clefW + mw.keyW + mw.timeW + 3 * SP;
    })() : 2 * SP;

    // Sheet view: fit the whole (short) score in the width instead of scrolling.
    const pxQ = s.fitBeats ? Math.max(2 * SP, (w - lead - 1.5 * SP) / s.fitBeats) : (s.pxPerBeat ?? 11) * SP;
    const anchorX = s.fitBeats ? 0 : w * (s.anchor ?? 0.3);
    this.lastView = { anchorX, lead, pxQ };
    const xOf = (b: number) => anchorX + lead + (b - s.beat) * pxQ;
    return {
      U, single, SP, trebleTop, trebleBottom, bassBottom, staffTop, staffBottom, bottomIdx, yIdxFor,
      m0, lead, pxQ, anchorX, xOf, stCount: single ? 1 : 2
    };
  }

  /** Staff space, left margin and spacing this renderer would use. */
  layout(score: Score, s: DrawState): { SP: number; lead: number; pxQ: number; anchorX: number; bottom: number; staffTop: number[]; staffBottom: number[] } {
    const g = this.geom(score, s);
    const n = g.stCount;
    return {
      SP: g.SP, lead: g.lead, pxQ: g.pxQ, anchorX: g.anchorX, bottom: g.single ? g.trebleBottom : g.bassBottom,
      staffTop: g.staffTop.slice(0, n), staffBottom: g.staffBottom.slice(0, n)
    };
  }

  /** Right edge (px) of the pinned clefs and key, once bar 1 has scrolled away; null before. */
  pinEdge(score: Score, s: DrawState): number | null {
    const g = this.geom(score, s);
    if (!g.m0 || g.xOf(g.m0.startBeat) - g.lead >= 0) return null;
    const cur = score.measures[measureAt(score, Math.max(0, s.beat))] ?? g.m0;
    const clefW = Math.max(gbox('gClef', 4 * g.SP).w, gbox('fClef', 4 * g.SP).w);
    const pinW = 1.0 * g.SP + clefW + 0.4 * g.SP + Math.abs(cur.key) * 1.08 * g.SP + 0.9 * g.SP;
    return Math.round(pinW + 0.6 * g.SP);
  }

  /** Only the parts that move with the view: pinned clefs and the cursor. */
  drawOverlay(score: Score, s: DrawState, clear = false): void {
    if (this.w < 2 || this.h < 2) return;
    if (clear) this.ctx.clearRect(0, 0, this.w, this.h);
    VCTX = this.vctx;
    RAW = this.ctx;
    this.overlay(score, s, this.geom(score, s));
  }

  draw(score: Score, s: DrawState): void {
    const { ctx, w, h } = this;
    // Several renderers can live on one page (sheet view): point the glyph helpers at ours.
    VCTX = this.vctx;
    RAW = ctx;
    if (w < 2 || h < 2) return;
    const [rx0, rx1] = s.region ?? [0, w];
    ctx.save();
    if (s.region) {
      ctx.beginPath();
      ctx.rect(rx0, 0, rx1 - rx0, h);
      ctx.clip();
    }
    ctx.fillStyle = P.paper;
    // One pixel of bleed: a canvas a fraction of a pixel taller than h would
    // otherwise keep a dark unpainted row at its edge.
    ctx.fillRect(rx0 - 1, -1, rx1 - rx0 + 2, h + 2);

    const g = this.geom(score, s);
    const { U, single, SP, trebleTop, trebleBottom, bassBottom, staffTop, staffBottom, bottomIdx, yIdxFor, lead, pxQ, anchorX, xOf } = g;

    const leftBeat = s.beat + (rx0 - anchorX - lead) / pxQ;
    const rightBeat = s.beat + (rx1 - anchorX - lead) / pxQ;
    const mi0 = Math.max(0, measureAt(score, leftBeat) - 1);
    const visible: number[] = [];
    for (let i = mi0; i < score.measures.length; i++) {
      const m = score.measures[i];
      if (m.startBeat > rightBeat) break;
      visible.push(i);
    }

    // progression wash removed — sobre: plain paper

    ctx.strokeStyle = P.staff;
    ctx.lineWidth = 1;
    const stCount = single ? 1 : 2;
    for (let st = 0; st < stCount; st++) {
      for (let l = 0; l < 5; l++) {
        const y = staffTop[st] + l * SP;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    }

    const measureClusters: Cluster[][] = [];
    const pad = 0.65 * SP;
    for (const i of visible) {
      const list = buildClusters(score.measures[i], xOf, s.stateBeat ?? s.beat, s.lookahead, pad);
      if (s.marks) for (const c of list) c.mark = c.members.map((n) => s.marks!.get(n)).find((m) => m);
      measureClusters.push(list);
    }

    for (let j = 0; j < visible.length; j++) {
      const m = score.measures[visible[j]];
      const bx = xOf(m.startBeat);
      // Bar 1 opens the system: its line sits before the clef, not on the first note.
      const lineX = m.number === 1 ? bx - lead : bx;
      ctx.strokeStyle = P.bar;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(lineX, trebleTop);
      ctx.lineTo(lineX, single ? trebleBottom : bassBottom);
      ctx.stroke();
      if (s.barNumbers !== false) {
        ctx.fillStyle = P.bar;
        ctx.font = `${Math.max(9, 0.85 * SP)}px ${NUM_FONT}`;
        ctx.textAlign = 'left';
        ctx.fillText(String(m.label ?? m.number), lineX + 0.3 * SP, trebleTop - 0.7 * SP);
      }
      this.drawMeasureHeader(score, m, m.number === 1 ? lineX : bx, SP, staffTop, bottomIdx, yIdxFor, single);
      if (m.dynamic) {
        // Below a lone staff, or between the two staves of a grand staff.
        // Clear of a middle C on its ledger line (one space under the staff).
        const dy = single ? trebleBottom + 4.4 * SP : (trebleBottom + staffTop[1]) / 2 + 0.9 * SP;
        ctx.fillStyle = P.ink;
        drawG(m.dynamic === 'p' ? 'dynamicPiano' : 'dynamicForte', 3.4 * SP, bx + 0.4 * SP, dy);
      }
    }
    if (!score.infinite && score.measures.length) {
      const fx = xOf(totalBeats(score));
      ctx.strokeStyle = P.ink;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(fx - 4.5 * U, trebleTop);
      ctx.lineTo(fx - 4.5 * U, single ? trebleBottom : bassBottom);
      ctx.moveTo(fx, trebleTop);
      ctx.lineTo(fx, single ? trebleBottom : bassBottom);
      ctx.stroke();
      ctx.fillStyle = P.ink;
      ctx.fillRect(fx + 1.6 * U, trebleTop, 3.4 * U, (single ? trebleBottom : bassBottom) - trebleTop);
    }

    const headW0 = gbox('noteheadBlack', 4 * SP).w;
    for (const list of measureClusters) {
      for (const c of list) {
        if (c.mark !== 'current' && c.mark !== 'bad') continue;
        const yIdx = yIdxFor(c.staff);
        ctx.fillStyle = c.mark === 'bad' ? P.haloBad : P.halo;
        ctx.strokeStyle = c.mark === 'bad' ? P.bad : P.accent;
        ctx.lineWidth = Math.max(1.4, 0.14 * SP);
        for (const n of c.members) {
          // A faint disc and a signal ring: the note to play now, the one lit thing on the page.
          ctx.beginPath();
          ctx.arc(c.x + headW0 / 2, yIdx(idxOf(n)), 1.45 * SP, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 0.9;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }
    }

    const accStates = visible.map(() => [new Map<number, number>(), new Map<number, number>()]);
    // Compound time (6/8…): eighths are beamed by three.
    const beamUnit = score.measures.find((m) => m.time)?.time?.[1] === 8 ? 1.5 : 1;
    for (let st = 0; st < stCount; st++) {
      for (let j = 0; j < visible.length; j++) {
        const m = score.measures[visible[j]];
        const acc = accStates[j][st];
        seedKey(acc, m.key);
        const list = measureClusters[j].filter((c) => c.staff === st);
        if (!list.length) continue;
        const voices = [...new Set(list.map((c) => c.voice))];
        for (const v of voices) {
          const voiceDir = voices.length > 1 ? (v === Math.min(...voices) ? 1 : -1) : 0;
          drawStream(ctx, list.filter((c) => c.voice === v), {
            voiceDir,
            st, SP, staffTop, staffBottom, bottomIdx, yIdx: yIdxFor(st), midIdx: bottomIdx[st] + 8,
            acc, fingers: s.fingers !== false, beamUnit, barStart: m.startBeat, barLen: m.length, pxQ, holdFlags: s.holdFlags, ghosts: s.ghosts
          });
        }
      }
    }

    for (let j = 0; j < visible.length; j++) {
      for (const c of measureClusters[j]) {
        for (const n of c.members) {
          if (!n.tieStart || !n.tieTarget || n.grace) continue;
          const st = c.staff;
          const yIdx = yIdxFor(st);
          const multi = measureClusters[j].some((o) => o.staff === st && o.voice !== c.voice);
          // One voice: the tie curves away from the stem. Two: the upper voice's above, the lower's below.
          const top = c.voice === Math.min(...measureClusters[j].filter((o) => o.staff === st).map((o) => o.voice));
          const dir = multi ? (top ? -1 : 1) : avgUp(c, bottomIdx[st] + 8) ? 1 : -1;
          const headW = gbox('noteheadBlack', 4 * SP).w;
          const x1 = c.x + headW * 0.72;
          const y1 = yIdx(idxOf(n)) + dir * 0.9 * SP;
          const x2 = xOf(n.tieTarget.beat) + pad - 0.18 * SP;
          const y2 = yIdx(idxOf(n.tieTarget)) + dir * 0.9 * SP;
          ctx.strokeStyle = clusterColor(c, st);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.bezierCurveTo(x1 + (x2 - x1) * 0.4, y1 + dir * 0.85 * SP, x1 + (x2 - x1) * 0.62, y2 + dir * 0.85 * SP, x2, y2);
          ctx.stroke();
        }
      }
    }

    if (s.names || s.labels?.size) {
      ctx.textAlign = 'center';
      ctx.font = `560 ${Math.max(9, 1.05 * SP)}px ${UI_FONT}`;
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = P.labelHalo;
      for (let j = 0; j < visible.length; j++) {
        for (const c of measureClusters[j]) {
          if (c.rest || c.grace) continue;
          if (!s.names && !c.members.some((n) => s.labels?.has(n))) continue;
          ctx.fillStyle = clusterColor(c, c.staff);
          const nx = c.x + gbox('noteheadBlack', 4 * SP).w / 2;
          const ny = staffBottom[c.staff] + Math.max(15, 2.9 * SP);
          const name = noteName(c.primary.spell);
          ctx.strokeText(name, nx, ny);
          ctx.fillText(name, nx, ny);
        }
      }
    }

    this.overlay(score, s, g);
    ctx.restore();
  }

  private overlay(score: Score, s: DrawState, g: ReturnType<ScoreRenderer['geom']>): void {
    const { ctx } = this;
    const { SP, trebleTop, trebleBottom, bassBottom, staffTop, bottomIdx, yIdxFor, m0, lead, xOf, single, stCount } = g;
    // Once bar 1 has scrolled away, keep clefs and key signature pinned on the left.
    if (s.pin !== false && m0 && xOf(m0.startBeat) - lead < 0) {
      const cur = score.measures[measureAt(score, Math.max(0, s.beat))] ?? m0;
      const clefW = Math.max(gbox('gClef', 4 * SP).w, gbox('fClef', 4 * SP).w);
      const pinW = 1.0 * SP + clefW + 0.4 * SP + Math.abs(cur.key) * 1.08 * SP + 0.9 * SP;
      // Fully opaque and full height: a semi-transparent fade over the moving score
      // composites a shade darker on some screens and shows as a band.
      const edge = Math.round(pinW + 0.6 * SP);
      ctx.fillStyle = P.paper;
      ctx.fillRect(0, 0, edge, this.h);
      ctx.strokeStyle = P.staff;
      ctx.lineWidth = 1;
      for (let st = 0; st < stCount; st++) {
        for (let l = 0; l < 5; l++) {
          const y = staffTop[st] + l * SP;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(edge, y);
          ctx.stroke();
        }
      }
      this.drawMeasureHeader(score, { ...cur, number: 1, keyChange: true, time: null }, 0, SP, staffTop, bottomIdx, yIdxFor, single);
    }

    if (s.staffSpans?.length) {
      ctx.strokeStyle = P.staff;
      ctx.lineWidth = 1;
      for (const [a, b] of s.staffSpans) {
        for (let st = 0; st < stCount; st++) {
          for (let l = 0; l < 5; l++) {
            const y = staffTop[st] + l * SP;
            ctx.beginPath();
            ctx.moveTo(a, y);
            ctx.lineTo(b, y);
            ctx.stroke();
          }
        }
      }
    }

    if (s.cursor === false) return;
    // The playhead: a fine rule with a small mark at each end, in the signal colour.
    const px = Math.round(xOf(s.beat)) + 0.5;
    const top = trebleTop - 1.1 * SP;
    const bottom = (single ? trebleBottom : bassBottom) + 1.1 * SP;
    ctx.save();
    ctx.strokeStyle = P.accent;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, top);
    ctx.lineTo(px, bottom);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = P.accent;
    const t = 0.42 * SP;
    ctx.beginPath();
    ctx.moveTo(px - t, top - t * 1.2);
    ctx.lineTo(px + t, top - t * 1.2);
    ctx.lineTo(px, top);
    ctx.closePath();
    ctx.moveTo(px - t, bottom + t * 1.2);
    ctx.lineTo(px + t, bottom + t * 1.2);
    ctx.lineTo(px, bottom);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawMeasureHeader(
    score: Score, m: Measure, bx: number, SP: number,
    staffTop: number[], bottomIdx: number[],
    yIdxFor: (st: number) => (idx: number) => number, single: boolean
  ): void {
    const clefs = score.clefs ?? ['G', 'F'];
    const staves = single ? 1 : 2;
    // Clefs, key and time signatures in full ink: beginners read them.
    this.ctx.fillStyle = P.ink;
    const isFirst = m.number === 1;
    const wantClef = isFirst || m.number % 10 === 1;
    const wantKey = m.keyChange && !isFirst;
    const wantTime = m.time !== null;
    if (!wantClef && !wantKey && !wantTime) return;

    const clefW = Math.max(gbox('gClef', 4 * SP).w, gbox('fClef', 4 * SP).w);
    const keyW = Math.abs(m.key) * 1.08 * SP + 0.9 * SP;
    const timeW = m.time ? digitWidth(m.time[0], SP) + digitWidth(m.time[1], SP) + 0.6 * SP : 0;

    const drawClef = (st: number, x: number) => {
      const yIdx = yIdxFor(st);
      if (clefs[st] === 'F') drawG('fClef', 4 * SP, x, yIdx(bottomIdx[st] + 6), 'b');
      else drawG('gClef', 4 * SP, x, yIdx(bottomIdx[st] + 2), 'b');
    };
    const drawKey = (st: number, x: number, fifths: number) => {
      const yIdx = yIdxFor(st);
      const bass = clefs[st] === 'F';
      const idxPos = fifths >= 0 ? (bass ? BASS_POS : TREBLE_POS) : (bass ? BASS_POS_FLAT : TREBLE_POS_FLAT);
      for (let i = 0; i < Math.abs(fifths); i++) {
        const code = fifths > 0 ? 'accidentalSharp' : 'accidentalFlat';
        // SMuFL accidentals are drawn from their origin, which sits on the
        // line/space they apply to. Centring the box put flats half a space low.
        drawG(code, 4 * SP, x + i * 1.08 * SP, yIdx(idxPos[i]), 'b');
      }
    };
    const drawTime = (x: number, t: [number, number]) => {
      const mid = staffTop[0] + 2 * SP;
      drawDigits(String(t[0]), x, mid - SP, SP);
      drawDigits(String(t[1]), x, mid + SP, SP);
    };

    if (isFirst) {
      let x = bx + 1.0 * SP;
      for (let st = 0; st < staves; st++) {
        if (wantClef) {
          drawClef(st, x);
        }
        drawKey(st, x + clefW + 0.4 * SP, m.key);
      }
      if (wantTime && m.time) drawTime(x + clefW + keyW + 0.6 * SP, m.time);
      return;
    }

    const totalW = (wantClef ? clefW + 0.4 * SP : 0) + (wantKey ? keyW : 0) + (wantTime ? timeW : 0);
    let x = bx - 0.5 * SP - totalW;
    for (let st = 0; st < staves; st++) {
      let cx = x;
      if (wantClef) {
        drawClef(st, cx);
        cx += clefW + 0.4 * SP;
      }
      if (wantKey) drawKey(st, cx, m.key);
    }
    if (wantTime && m.time) drawTime(x + totalW - timeW, m.time);
  }
}

const TREBLE_POS = [38, 35, 39, 36, 33, 37, 34];
const BASS_POS = [24, 21, 25, 22, 19, 23, 20];
const TREBLE_POS_FLAT = [34, 37, 33, 36, 32, 35, 31];
const BASS_POS_FLAT = [20, 23, 19, 22, 18, 21, 17];

function digitWidth(n: number, SP: number): number {
  return String(n).length * gbox('timeSig4', 4 * SP).w;
}

function drawDigits(str: string, x: number, y: number, SP: number): void {
  const gw = gbox('timeSig4', 4 * SP).w;
  for (let i = 0; i < str.length; i++) {
    drawG(`timeSig${str[i]}`, 4 * SP, x + i * gw, y, 'cink');
  }
}

function seedKey(state: Map<number, number>, fifths: number): void {
  state.clear();
  for (let step = 0; step < 7; step++) state.set(step, keyAlter(fifths, step));
}

function buildClusters(m: Measure, xOf: (b: number) => number, t: number, lookahead: number, pad: number): Cluster[] {
  const list = [...m.notes].sort((a, b) => a.beat - b.beat);
  const out: Cluster[] = [];
  for (const n of list) {
    const end = Math.max(n.tieEnd, n.beat + n.dur);
    if (n.chord && !n.rest && out.length) {
      const prev = out[out.length - 1];
      if (!prev.grace && !prev.rest && prev.beat === n.beat && prev.staff === n.staff && prev.voice === n.voice) {
        prev.members.push(n);
        continue;
      }
    }
    const c: Cluster = {
      staff: n.staff,
      voice: n.voice,
      beat: n.beat,
      x: xOf(n.beat) + pad,
      primary: n,
      members: [n],
      rest: n.rest,
      grace: n.grace,
      base: n.base,
      dur: n.dur,
      end,
      state: stateOf(n.beat, end, t, lookahead)
    };
    out.push(c);
  }
  return out;
}

/** Two voices on a staff: the first stems up, the others down. Else by position. */
function stemUp(c: Cluster, e: StreamEnv): boolean {
  if (e.voiceDir) return e.voiceDir > 0;
  return avgUp(c, e.midIdx);
}

function avgUp(c: Cluster, midIdx: number): boolean {
  let a = 0;
  for (const n of c.members) a += idxOf(n);
  a /= c.members.length;
  return a < midIdx;
}

interface StreamEnv {
  st: number;
  SP: number;
  staffTop: number[];
  staffBottom: number[];
  bottomIdx: number[];
  yIdx: (idx: number) => number;
  midIdx: number;
  acc: Map<number, number>;
  fingers: boolean;
  holdFlags?: ReadonlyMap<NoteItem, HoldFlag>;
  ghosts?: ReadonlyMap<NoteItem, number>;
  /** Forced stem direction (several voices on the staff): 1 up, -1 down. */
  voiceDir?: number;
  /** Beams group notes within this many beats from the bar start (1, or 1.5 in 6/8). */
  beamUnit: number;
  barStart: number;
  /** Bar length (beats) and horizontal space per beat, to centre a whole-bar rest. */
  barLen: number;
  pxQ: number;
}

function drawStream(ctx: CanvasRenderingContext2D, list: Cluster[], e: StreamEnv): void {
  const { SP, yIdx, acc, st } = e;
  const bIdx = e.bottomIdx[st];
  const headW = gbox('noteheadBlack', 4 * SP).w;

  const beamed: Cluster[][] = [];
  let run: Cluster[] = [];
  for (const c of list) {
    const beamable = !c.rest && !c.grace && c.base > 0 && c.base < 1;
    const prev = run[run.length - 1];
    const group = (b: number) => Math.floor((b - e.barStart) / e.beamUnit + 1e-9);
    if (beamable && prev && Math.abs(prev.beat + prev.dur - c.beat) < 1e-6 && group(prev.beat) === group(c.beat)) {
      run.push(c);
    } else {
      if (run.length >= 2) beamed.push(run);
      run = beamable ? [c] : [];
    }
  }
  if (run.length >= 2) beamed.push(run);
  const inBeam = new Set<Cluster>();
  for (const g of beamed) for (const c of g) inBeam.add(c);

  for (const c of list) {
    const color = clusterColor(c, st);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;

    if (c.rest) {
      // A rest filling the whole bar sits in the middle of it, as in print.
      const whole = c.base >= 4 && Math.abs(c.beat - e.barStart) < 1e-6 && c.dur >= e.barLen - 1e-6;
      const rx = whole ? c.x - 0.65 * SP + (e.barLen * e.pxQ) / 2 - gbox('restWhole', 4 * SP).w / 2 : c.x;
      drawRest(ctx, { ...c, x: rx }, e.staffTop[st], SP, color);
      // A dotted rest keeps its dot (whole-bar rests are written without one).
      for (let d = 0; d < c.primary.dots && c.base < 4; d++) {
        drawG('augmentationDot', 2.7 * SP, c.x + 1.35 * SP + d * 0.8 * SP, e.staffTop[st] + 1.5 * SP, 'cink');
      }
      continue;
    }

    for (const n of c.members) {
      const idx = idxOf(n);
      const y = yIdx(idx);
      const onLine = (idx - e.midIdx) % 2 === 0;
      const em = 4 * SP * (c.grace ? 0.72 : 1);
      const code = c.base >= 4 ? 'noteheadWhole' : c.base >= 2 ? 'noteheadHalf' : 'noteheadBlack';
      const hw = gbox(code, em).w;
      for (let L = bIdx + 10; L <= idx; L += 2) drawLedger(ctx, c.x, yIdx(L), SP, hw);
      for (let L = bIdx - 2; L >= idx; L -= 2) drawLedger(ctx, c.x, yIdx(L), SP, hw);
      const gx = c.grace ? c.x - 1.4 * SP : c.x;
      drawG(code, em, gx, y, 'cink');
      const printed = n.printed ? PRINTED_ALTER[n.printed] : null;
      let accDraw: number | null = null;
      if (printed !== null && printed !== undefined) {
        if (acc.get(n.spell.step) !== printed) {
          accDraw = printed;
          acc.set(n.spell.step, printed);
        }
      } else if (n.spell.alter !== acc.get(n.spell.step)) {
        accDraw = n.spell.alter;
        acc.set(n.spell.step, n.spell.alter);
      }
      if (accDraw !== null) {
        const g = accGlyph(accDraw);
        drawG(g, 4 * SP, gx - 0.3 * SP - gbox(g, 4 * SP).w, y, 'b');
      }
      if (e.fingers && n.finger && !c.grace) {
        // Opposite the stem, close to the note head; whole notes: right hand above, left hand below.
        const up = stemUp(c, e);
        const above = c.base < 4 ? !up : st === 0;
        const fy = y + (above ? -1.75 : 1.75) * SP;
        ctx.save();
        ctx.font = `600 ${1.12 * SP}px ${UI_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(n.finger), gx + hw / 2, fy);
        ctx.restore();
      }
      for (let d = 0; d < n.dots; d++) {
        const dy = onLine ? y - SP / 2 : y;
        drawG('augmentationDot', 2.7 * SP, gx + hw + 0.35 * SP + d * 0.8 * SP, dy, 'cink');
      }
    }

    if (c.base < 4 && !inBeam.has(c)) {
      const up = stemUp(c, e);
      const sx = up ? c.x + headW - 0.8 : c.x + 0.8;
      const [near, far] = headSpan(c, yIdx, up);
      // Three and a half spaces past the nearest head, and at least to the middle line.
      const mid = yIdx(e.midIdx);
      const tip = up ? Math.min(near - 3.4 * SP, mid) : Math.max(near + 3.4 * SP, mid);
      stemStyle(ctx, c, e, color);
      ctx.beginPath();
      ctx.moveTo(sx, far);
      ctx.lineTo(sx, tip);
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'butt';
      if (c.grace) {
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(sx - headW * 0.5, tip + 2.4 * SP);
        ctx.lineTo(sx + headW * 0.7, tip - 0.9 * SP);
        ctx.stroke();
      } else {
        const fc = flagCodeFor(c.base, up);
        if (fc) drawG(fc, 4 * SP, sx - 0.15 * SP, tip, 'b');
      }
    }
  }

  for (const g of beamed) drawBeamGroup(ctx, g, e);
  for (const c of list) {
    if (c.rest) continue;
    // A whole note has no stem: the hold gets a stem-like stroke of its own.
    if (c.base >= 4 && holdOf(c, e)) {
      const up = stemUp(c, e);
      const sx = up ? c.x + headW + 0.1 * SP : c.x - 0.1 * SP;
      const yAvg = avgY(c, yIdx);
      stemStyle(ctx, c, e, clusterColor(c, st));
      ctx.beginPath();
      ctx.moveTo(sx, yAvg + (up ? -0.6 : 0.6) * SP);
      ctx.lineTo(sx, yAvg + (up ? -3.3 : 3.3) * SP);
      ctx.stroke();
    }
    if (e.ghosts?.size) for (const n of c.members) {
      const g = e.ghosts.get(n);
      if (g !== undefined) drawGhost(ctx, c, n, g, e);
    }
  }
}

function holdOf(c: Cluster, e: StreamEnv): HoldFlag | undefined {
  return e.holdFlags?.size ? c.members.map((n) => e.holdFlags!.get(n)).find((f) => f) : undefined;
}

/**
 * The stem tells the hold, the head tells the attack: a note let go too soon
 * gets a thick blue stem, one held into the next note a thick orange stem.
 */
function stemStyle(ctx: CanvasRenderingContext2D, c: Cluster, e: StreamEnv, color: string): void {
  const flag = holdOf(c, e);
  ctx.strokeStyle = flag === 'short' ? P.early : flag === 'long' ? P.late : color;
  ctx.lineWidth = flag ? Math.max(3, 0.32 * e.SP) : 1.6;
  ctx.lineCap = flag ? 'round' : 'butt';
}

/**
 * The key actually pressed instead of this note: a red ring on its own line
 * or space, so "one line too high" or "wrong octave" shows without words.
 */
function drawGhost(ctx: CanvasRenderingContext2D, c: Cluster, n: NoteItem, midi: number, e: StreamEnv): void {
  const { SP, yIdx } = e;
  const sp = spellOfMidi(midi, n.spell.alter < 0);
  const idx = sp.octave * 7 + sp.step;
  const headW = gbox('noteheadBlack', 4 * SP).w;
  // Just right of the written note, never on it (a neighbour line would overlap).
  const x = c.x + 1.45 * headW;
  const y = yIdx(idx);
  const b = e.bottomIdx[e.st];
  ctx.save();
  ctx.strokeStyle = P.bad;
  for (let L = b + 10; L <= idx; L += 2) drawLedger(ctx, x, yIdx(L), SP, headW);
  for (let L = b - 2; L >= idx; L -= 2) drawLedger(ctx, x, yIdx(L), SP, headW);
  ctx.lineWidth = Math.max(2, 0.22 * SP);
  ctx.beginPath();
  ctx.ellipse(x + headW / 2, y, headW * 0.56, 0.62 * SP, -0.35, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawRest(ctx: CanvasRenderingContext2D, c: Cluster, staffTopY: number, SP: number, color: string): void {
  ctx.fillStyle = color;
  let code = 'restQuarter';
  let y = staffTopY + 2 * SP;
  if (c.base >= 4) {
    code = 'restWhole';
    y = staffTopY + SP;
  } else if (c.base >= 2) {
    code = 'restHalf';
  } else if (c.base < 0.5 - 1e-9) {
    code = 'rest16th';
  } else if (c.base < 1) {
    code = 'rest8th';
  }
  drawG(code, 4 * SP, c.x, y, 'b');
}

function flagCodeFor(base: number, up: boolean): string | null {
  if (base >= 1 || base <= 0) return null;
  const n = Math.round(-Math.log2(base));
  const map: Record<number, [string, string]> = {
    1: ['flag8thUp', 'flag8thDown'],
    2: ['flag16thUp', 'flag16thDown'],
    3: ['flag32ndUp', 'flag32ndDown']
  };
  const pair = map[Math.min(3, Math.max(1, n))];
  return pair ? pair[up ? 0 : 1] : null;
}

function avgY(c: Cluster, yIdx: (i: number) => number): number {
  let s = 0;
  for (const n of c.members) s += yIdx(idxOf(n));
  return s / c.members.length;
}

/** Heads of a cluster: [nearest the stem tip, furthest from it] (y). */
function headSpan(c: Cluster, yIdx: (i: number) => number, up: boolean): [number, number] {
  const ys = c.members.map((n) => yIdx(idxOf(n)));
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  return up ? [top, bottom] : [bottom, top];
}

/**
 * A beamed group as engraved: the beam follows the contour of the notes,
 * gently (one staff space of slope at most), flat when an inner note is the
 * extreme, and every stem keeps a comfortable length.
 */
function drawBeamGroup(ctx: CanvasRenderingContext2D, group: Cluster[], e: StreamEnv): void {
  const { SP, yIdx, st } = e;
  const headW = gbox('noteheadBlack', 4 * SP).w;
  const up = stemUp(group[0], e);
  const xs = group.map((c) => (up ? c.x + headW - 0.8 : c.x + 0.8));
  const spans = group.map((c) => headSpan(c, yIdx, up));
  const near = spans.map((sp) => sp[0]);
  const counts = group.map((c) => Math.max(1, Math.round(-Math.log2(c.base))));
  const layers = Math.max(...counts);
  const beamH = 0.5 * SP;
  const gap = 0.25 * SP;
  const n = group.length;
  const dx = xs[n - 1] - xs[0] || 1;
  // Slope from the outer notes, unless an inner note goes further out.
  const outer = (y: number) => (up ? -y : y);
  const ends = Math.max(outer(near[0]), outer(near[n - 1]));
  const innerExtreme = near.slice(1, -1).some((y) => outer(y) > ends + 1e-6);
  let rise = innerExtreme ? 0 : near[n - 1] - near[0];
  rise = Math.max(-SP, Math.min(SP, rise * 0.5));
  if (Math.abs(rise) < 0.12 * SP) rise = 0;
  const slope = rise / dx;
  // Shortest stem: three spaces, a little more for each extra beam.
  const minLen = 3 * SP + (layers - 1) * 0.5 * SP;
  let b = up ? Infinity : -Infinity;
  for (let j = 0; j < n; j++) {
    const v = near[j] + (up ? -minLen : minLen) - slope * (xs[j] - xs[0]);
    b = up ? Math.min(b, v) : Math.max(b, v);
  }
  // Notes far outside the staff: the beam still reaches the middle line.
  const mid = yIdx(e.midIdx);
  const at = (x: number) => b + slope * (x - xs[0]);
  if (up && at(xs[0]) > mid && at(xs[n - 1]) > mid) b -= Math.min(at(xs[0]), at(xs[n - 1])) - mid;
  if (!up && at(xs[0]) < mid && at(xs[n - 1]) < mid) b += mid - Math.max(at(xs[0]), at(xs[n - 1]));

  group.forEach((c, j) => {
    stemStyle(ctx, c, e, clusterColor(c, st));
    ctx.beginPath();
    ctx.moveTo(xs[j], spans[j][1]);
    ctx.lineTo(xs[j], at(xs[j]) + (up ? 0.2 : -0.2) * SP);
    ctx.stroke();
  });
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'butt';
  // Beams in the group's colour when its notes agree, else in ink.
  const colours = new Set(group.map((c) => clusterColor(c, st)));
  ctx.fillStyle = colours.size === 1 ? [...colours][0] : P.ink;
  ctx.strokeStyle = ctx.fillStyle;
  const stub = 1.1 * SP;
  for (let i = 0; i < layers; i++) {
    const off = up ? i * (beamH + gap) : -i * (beamH + gap) - beamH;
    for (let j = 0; j < n; j++) {
      if (counts[j] <= i) continue;
      let x1 = xs[j];
      let x2: number;
      if (j + 1 < n && counts[j + 1] > i) x2 = xs[j + 1];
      else if (j > 0 && counts[j - 1] > i) continue;
      else if (j + 1 < n) x2 = x1 + stub;
      else {
        x2 = x1;
        x1 = x1 - stub;
      }
      const y1 = at(x1) + off;
      const y2 = at(x2) + off;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2, y2 + beamH);
      ctx.lineTo(x1, y1 + beamH);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawLedger(ctx: CanvasRenderingContext2D, x: number, y: number, SP: number, headW: number): void {
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x - 0.4 * SP, y);
  ctx.lineTo(x + headW + 0.4 * SP, y);
  ctx.stroke();
}