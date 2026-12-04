import { isDark } from '../core/settings';
import type { App } from './app';
import { iconSvg, type IconName } from './icons';

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function button(label: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = h('button', cls, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

/** A button with a line icon, and a visible label unless `iconOnly`. */
export function iconButton(name: IconName, label: string, cls: string, onClick: () => void, iconOnly = false): HTMLButtonElement {
  const b = button('', `${cls}${iconOnly ? ' icon' : ' with-icon'}`, onClick);
  b.innerHTML = iconSvg(name);
  if (iconOnly) {
    b.setAttribute('aria-label', label);
    b.title = label;
  } else b.append(h('span', 'lbl', label));
  return b;
}

/** Sun/moon button that flips the theme. */
export function themeButton(app: App): HTMLButtonElement {
  const b = button('', 'btn icon theme-toggle', () => app.toggleTheme());
  let off: () => void = () => undefined;
  const sync = () => {
    // Screens are rebuilt on navigation: drop the listener once the button is gone.
    if (b.dataset.mounted && !b.isConnected) return off();
    if (b.isConnected) b.dataset.mounted = '1';
    const dark = isDark(app.settings.theme);
    b.innerHTML = iconSvg(dark ? 'sun' : 'moon');
    b.setAttribute('aria-label', dark ? 'Passer en thème clair' : 'Passer en thème sombre');
    b.title = b.getAttribute('aria-label')!;
  };
  sync();
  off = app.onTheme(sync);
  requestAnimationFrame(() => {
    if (b.isConnected) b.dataset.mounted = '1';
  });
  return b;
}

/** Keep the screen awake while the device sits on the music stand. */
export function keepAwake(): () => void {
  let lock: { release: () => Promise<void> } | null = null;
  let alive = true;
  const nav = navigator as unknown as { wakeLock?: { request: (k: string) => Promise<{ release: () => Promise<void> }> } };
  const grab = async () => {
    try {
      if (alive && nav.wakeLock && document.visibilityState === 'visible') lock = await nav.wakeLock.request('screen');
    } catch {
      lock = null;
    }
  };
  const onVis = () => void grab();
  document.addEventListener('visibilitychange', onVis);
  void grab();
  return () => {
    alive = false;
    document.removeEventListener('visibilitychange', onVis);
    void lock?.release().catch(() => undefined);
  };
}

/** Rounded down, so 94.7 % never shows as a passing 95 %. */
export const percent = (x: number): string => `${Math.floor(x * 100 + 1e-9)} %`;
export const seconds = (ms: number): string => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;

export interface StatLine {
  value: string;
  label: string;
  ok?: boolean;
}

export interface CardAction {
  label: string;
  primary?: boolean;
  onClick: () => void;
}

/** The end-of-exercise card: headline, figures, remarks, buttons. */
export function resultCard(o: { title: string; stats: StatLine[]; notes?: string[]; list?: { heading: string; items: string[] }; actions: CardAction[]; celebrate?: string }): HTMLElement {
  // The figures and remarks scroll; the way on stays at the foot.
  const card = h('div', 'card results');
  const body = h('div', 'card-body');
  const foot = h('div', 'card-foot');
  card.append(body, foot);
  body.append(h('h2', undefined, o.title));
  if (o.celebrate) body.append(h('p', 'celebrate', o.celebrate));
  if (o.stats.length) body.append(statGrid(o.stats));
  for (const n of o.notes ?? []) body.append(h('p', 'note', n));
  if (o.list && o.list.items.length) {
    const ul = h('ul', 'conf');
    for (const it of o.list.items) ul.append(h('li', undefined, it));
    body.append(h('h3', undefined, o.list.heading), ul);
  }
  const actions = h('div', 'actions');
  for (const a of o.actions) actions.append(button(a.label, a.primary ? 'btn primary big' : 'btn', a.onClick));
  foot.append(actions);
  return card;
}

/** Figures set like a score's tempo markings: a big numeral, a short line under it. */
export function statGrid(stats: StatLine[]): HTMLElement {
  const grid = h('div', 'stats');
  for (const s of stats) {
    const el = h('div', `stat${s.ok === undefined ? '' : s.ok ? ' good' : ' bad'}`);
    el.append(h('div', 'v', s.value), h('div', 'l', s.label));
    grid.append(el);
  }
  return grid;
}

/**
 * Navigation buttons live at the bottom of the screen: in full screen, the
 * iPad browser keeps a strip at the top that swallows taps.
 */
export function navDock(...buttons: HTMLElement[]): HTMLElement {
  const dock = h('nav', 'navdock');
  dock.setAttribute('aria-label', 'Navigation');
  dock.append(...buttons);
  return dock;
}

/**
 * Title bar of an inner screen (no buttons up there), plus Retour and the
 * theme toggle: floating bottom-right, or inside `dockInto` when given
 * (the exercise screen puts them in its bottom toolbar).
 */
export function topBar(app: App, title: string, onBack: () => void, extra?: HTMLElement, dockInto?: HTMLElement): HTMLElement {
  const bar = h('header', 'topbar');
  bar.append(h('div', 'tb-title', title));
  if (extra) bar.append(extra);
  const back = iconButton('back', 'Retour', 'btn back', onBack);
  back.setAttribute('aria-label', 'Retour');
  if (dockInto) dockInto.append(themeButton(app), back);
  else bar.append(navDock(themeButton(app), back));
  return bar;
}

/**
 * "Piano déconnecté · Reconnecter": shows itself whenever the browser has MIDI
 * but no piano is connected, so a dropped connection is fixed on the spot,
 * without leaving the exercise (or the day's session).
 */
export function reconnectButton(app: App, cls = ''): HTMLElement {
  const el = h('div', `reconnect ${cls}`);
  const floating = cls.includes('floating');
  el.setAttribute('role', 'status');
  const text = h('span', 'rc-text');
  const btn = button('Reconnecter', 'btn primary small', () => void app.midi.reconnect());
  btn.setAttribute('data-role', 'reconnect');
  el.append(h('span', 'ps-dot'), text, btn);
  let off: () => void = () => undefined;
  const sync = () => {
    if (el.dataset.mounted && !el.isConnected) return off();
    if (el.isConnected) el.dataset.mounted = '1';
    const s = app.midi.status;
    // Floating (any screen): only once a piano was there and got lost.
    const show = s.state !== 'unsupported' && !app.midi.connected && (!floating || app.midi.everConnected);
    el.hidden = !show;
    if (!show) return;
    el.dataset.state = s.state;
    const lost = app.midi.everConnected;
    text.textContent = s.state === 'asking' ? 'Connexion au piano…' : s.state === 'denied' ? 'Accès MIDI refusé' : lost ? 'Piano déconnecté' : 'Piano non connecté';
    btn.textContent = lost ? 'Reconnecter' : 'Connecter';
    btn.hidden = s.state === 'asking';
  };
  sync();
  off = app.midi.onChange(sync);
  requestAnimationFrame(sync);
  return el;
}
