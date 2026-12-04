/**
 * Small parts of the instrument, shared by every screen: dot-matrix
 * readouts, LEDs, front-panel switches.
 */
import { h } from './dom';

/**
 * A dot-matrix figure. The unlit cells stay faintly visible behind the lit
 * ones (every digit shown as an 8), like a real display.
 */
export function dm(text: string, cls = ''): HTMLSpanElement {
  const el = h('span', `dm${cls ? ` ${cls}` : ''}`);
  setDm(el, text);
  return el;
}

/** Update a readout; touches the DOM only when the figure changes. */
export function setDm(el: HTMLElement, text: string): void {
  if (el.textContent === text) return;
  el.textContent = text;
  el.dataset.ghost = text.replace(/[0-9]/g, '8');
}

/** Two digits at least: "03". */
export const pad2 = (n: number): string => String(Math.max(0, Math.round(n))).padStart(2, '0');

/** A silkscreen label next to its figure. */
export function readout(label: string, figure: HTMLElement, cls = ''): HTMLElement {
  const el = h('span', `readout${cls ? ` ${cls}` : ''}`);
  el.append(h('span', 'lbl-ss', label), figure);
  return el;
}

export function led(cls = ''): HTMLElement {
  const el = h('i', `led${cls ? ` ${cls}` : ''}`);
  el.setAttribute('aria-hidden', 'true');
  return el;
}

/** Marks a toggle button as a switch for assistive tech, in step with its look. */
export function syncSwitch(b: HTMLElement, on: boolean): void {
  b.setAttribute('role', 'switch');
  b.setAttribute('aria-checked', String(on));
  b.classList.toggle('on', on);
}

const motionQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
/** Read live (the setting can change while the app is open), from one shared query. */
export const reducedMotion = (): boolean => !!motionQuery?.matches;

/** Arrow keys move along the rows, Enter opens: like a sample browser. */
export function arrowNav(list: HTMLElement, selector: string, keys: [string, string] = ['ArrowUp', 'ArrowDown']): void {
  list.addEventListener('keydown', (e) => {
    if (e.key !== keys[0] && e.key !== keys[1] && e.key !== 'Home' && e.key !== 'End') return;
    const items = [...list.querySelectorAll<HTMLElement>(selector)];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    e.preventDefault();
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : Math.max(0, Math.min(items.length - 1, i + (e.key === keys[1] ? 1 : -1)));
    items[next].focus();
    items[next].scrollIntoView({ block: 'nearest' });
  });
}

/**
 * A sparkline in Unicode braille: each character holds two values as bars of
 * up to four dots, filled from the bottom. Values are 0..1; text, so it takes
 * the colour and size of the line it sits in.
 */
export function braille(values: number[], minCells = 0): string {
  const left = [0x40, 0x04, 0x02, 0x01];
  const right = [0x80, 0x20, 0x10, 0x08];
  const dots = (v: number) => (v <= 0 ? 0 : Math.max(1, Math.min(4, Math.round(v * 4))));
  let out = '';
  for (let i = 0; i < values.length; i += 2) {
    let code = 0x2800;
    for (let k = 0; k < dots(values[i]); k++) code |= left[k];
    if (i + 1 < values.length) for (let k = 0; k < dots(values[i + 1]); k++) code |= right[k];
    out += String.fromCharCode(code);
  }
  while (out.length < minCells) out = '⠀' + out;
  return out;
}
