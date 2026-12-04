import type { NoteBus } from './bus';
import { noteName, spellOfMidi } from '../core/model';
import { reducedMotion } from '../ui/kit';

const BLACK = new Set([1, 3, 6, 8, 10]);
/** How long a key keeps glowing after it is let go. */
const AFTERGLOW_MS = 420;

export interface KeyboardHandle {
  /** Unmount. */
  (): void;
  /** Mark the keys the score asks for (only with the Names help). */
  hint(midis: number[]): void;
}

/**
 * On-screen piano keys. Played by touch when no MIDI piano is connected
 * (iPad, or the phone without its cable); as a slim `mirror` they only show
 * what the real piano plays. Either way a key lights up the moment the note
 * reaches the bus, brighter the harder it is struck, and keeps a phosphor
 * afterglow for a moment after it is let go.
 */
export function mountKeyboard(root: HTMLElement, bus: NoteBus, lo: number, hi: number, opts: { mirror?: boolean } = {}): KeyboardHandle {
  const mirror = !!opts.mirror;
  const wrap = document.createElement('div');
  wrap.className = mirror ? 'kbd mirror' : 'kbd';
  if (mirror) wrap.setAttribute('aria-hidden', 'true');
  const whites: number[] = [];
  for (let m = lo; m <= hi; m++) if (!BLACK.has(m % 12)) whites.push(m);
  const ww = 100 / whites.length;
  const keys = new Map<number, { key: HTMLElement; glow: HTMLElement }>();
  const pointers = new Map<number, number>();

  // Lit straight from the bus: the same path for touch and MIDI, no frame of delay.
  const light = (midi: number, velocity: number) => {
    const k = keys.get(midi);
    if (!k) return;
    k.glow.style.transition = 'none';
    k.glow.style.opacity = String(0.4 + 0.6 * Math.min(1, velocity / 110));
    k.key.classList.add('down');
  };
  const unlight = (midi: number) => {
    const k = keys.get(midi);
    if (!k) return;
    k.glow.style.transition = reducedMotion() ? 'none' : `opacity ${AFTERGLOW_MS}ms cubic-bezier(0.2, 0.6, 0.3, 1)`;
    k.glow.style.opacity = '0';
    k.key.classList.remove('down');
  };
  const offBus = bus.on((e) => (e.on ? light(e.midi, e.velocity) : unlight(e.midi)));

  const release = (pointer: number) => {
    const midi = pointers.get(pointer);
    if (midi === undefined) return;
    pointers.delete(pointer);
    bus.emit({ midi, on: false, velocity: 0, time: performance.now() });
  };

  for (let m = lo; m <= hi; m++) {
    const black = BLACK.has(m % 12);
    const key: HTMLElement = document.createElement(mirror ? 'div' : 'button');
    if (key instanceof HTMLButtonElement) key.type = 'button';
    key.className = black ? 'key black' : 'key white';
    key.dataset.midi = String(m);
    const glow = document.createElement('span');
    glow.className = 'glow';
    const hint = document.createElement('span');
    hint.className = 'hint';
    key.append(glow, hint);
    if (!mirror) key.setAttribute('aria-label', noteName(spellOfMidi(m)));
    if (!black) {
      const i = whites.indexOf(m);
      key.style.left = `${i * ww}%`;
      key.style.width = `${ww}%`;
      // Octave numbers on the Cs, so C4 (middle C) is easy to find.
      if (m % 12 === 0) {
        const lab = document.createElement('span');
        lab.className = 'lab';
        lab.textContent = `C${m / 12 - 1}`;
        key.append(lab);
      }
    } else {
      const i = whites.indexOf(m - 1);
      key.style.left = `${(i + 1) * ww - ww * 0.3}%`;
      key.style.width = `${ww * 0.6}%`;
    }
    if (!mirror) {
      key.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        try {
          key.setPointerCapture?.(ev.pointerId);
        } catch {
          // synthetic or already-gone pointer: the press still counts
        }
        // Struck near the fingertip end, a key sounds louder: a touch has a velocity too.
        const r = key.getBoundingClientRect();
        const depth = r.height > 0 ? Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height)) : 0.6;
        pointers.set(ev.pointerId, m);
        bus.emit({ midi: m, on: true, velocity: Math.round(40 + 80 * depth), time: performance.now() });
      });
      key.addEventListener('pointerup', (ev) => release(ev.pointerId));
      key.addEventListener('pointercancel', (ev) => release(ev.pointerId));
    }
    keys.set(m, { key, glow });
    wrap.append(key);
  }
  // Keys already held when the keyboard appears (a piano reconnecting mid-chord).
  for (const m of bus.held) light(m, 80);
  root.append(wrap);

  let hinted: number[] = [];
  const handle = (() => {
    for (const p of [...pointers.keys()]) release(p);
    offBus();
    wrap.remove();
  }) as KeyboardHandle;
  handle.hint = (midis: number[]) => {
    if (midis.length === hinted.length && midis.every((m, i) => m === hinted[i])) return;
    for (const m of hinted) keys.get(m)?.key.classList.remove('hinted');
    hinted = [...midis];
    for (const m of hinted) keys.get(m)?.key.classList.add('hinted');
  };
  return handle;
}
