import { currentLesson, currentPiece, dailyPlan, lessonDone, type Activity } from '../curriculum/coach';
import { LESSONS, MASTERY, type Lesson } from '../curriculum/lessons';
import { PIECE_STAGES, PIECES } from '../curriculum/pieces';
import { DRILLS } from '../curriculum/technique';
import { EAR_LEVELS } from '../curriculum/ear';
import type { MidiStatus } from '../input/midi';
import { practisedToday, streak, validatedDays, weakestNotes } from '../progress/store';
import type { App } from './app';
import { button, h, iconButton, navDock, percent, themeButton, topBar } from './dom';
import { iconSvg } from './icons';
import { AsciiTorus } from './ascii';
import { arrowNav, dm, led, pad2, readout, reducedMotion, setDm } from './kit';
import { activityKey, doneToday, kindLabel, minutesOf } from './session-log';
import { nameOct, nameOf } from './player';

function pianoStatus(app: App, s: MidiStatus, el: HTMLElement): void {
  el.innerHTML = '';
  el.dataset.state = s.state === 'ready' ? (s.devices.length ? 'connected' : 'empty') : s.state;
  const text = h('span', 'ps-text');
  el.append(h('span', 'ps-dot'), text);
  switch (s.state) {
    case 'unsupported':
      text.textContent = 'No MIDI in this browser: on-screen keys. On the iPad, open the site in MIDIWeb Browser.';
      break;
    case 'idle':
      text.textContent = 'Piano not connected.';
      el.append(button('Connect the piano', 'btn primary small', () => void app.midi.request()));
      break;
    case 'asking':
      text.textContent = 'Allow access to MIDI devices…';
      break;
    case 'denied':
      text.textContent = 'MIDI access denied. Allow “MIDI devices” in the site settings, then:';
      el.append(button('Try again', 'btn small', () => void app.midi.request()));
      break;
    case 'ready':
      text.textContent = s.devices.length
        ? `${s.devices.join(', ')} connected`
        : 'No piano found: check Bluetooth or the cable. On-screen keys meanwhile.';
      break;
  }
}

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const BOOT_KEY = 'piano-reader:booted';

/** "Fri 4 Dec". */
function today(): string {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date());
}

/** A key of the front panel: what it is, a figure, where you are, how far along. */
function tile(kicker: string, figure: string, line: string, progress: number, go: () => void, cls = ''): HTMLElement {
  const t = button('', `tile ${cls}`, go);
  const k = h('span', 'tile-kicker');
  k.append(h('span', undefined, kicker));
  k.insertAdjacentHTML('beforeend', iconSvg('arrow', 16));
  const bar = h('span', 'tile-bar');
  const fill = h('span');
  fill.style.width = `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`;
  bar.append(fill);
  const title = h('span', 'tile-title');
  title.append(dm(figure));
  t.append(k, title, h('span', 'tile-line', line), bar);
  return t;
}

/** Today's session as tracker rows: number, type, what, minutes, state. */
function tracker(plan: Activity[], done: Set<string>): HTMLElement {
  const ol = h('ol', 'tracker plan-steps');
  ol.setAttribute('aria-label', 'Today’s session');
  const head = h('li', 'trk-row trk-head');
  head.setAttribute('aria-hidden', 'true');
  for (const c of ['#', 'Type', 'Part', 'Min', 'State']) head.append(h('span', undefined, c));
  ol.append(head);
  const next = plan.findIndex((a) => !done.has(activityKey(a)));
  plan.forEach((a, i) => {
    const cut = a.label.indexOf(' · ');
    const raw = cut > 0 && a.kind !== 'piece' ? a.label.slice(cut + 3) : a.label;
    const what = raw.charAt(0).toUpperCase() + raw.slice(1);
    const state = done.has(activityKey(a)) ? 'done' : i === next ? 'next' : 'todo';
    const li = h('li', `trk-row plan-step ${state}`);
    li.dataset.state = state;
    const st = h('span', 'trk-state');
    // Never colour alone: a filled square, an arrow, a dot, and words for screen readers.
    st.append(h('span', 'trk-glyph', state === 'done' ? '■' : state === 'next' ? '▸' : '·'), h('span', 'trk-word', state === 'done' ? 'done' : state === 'next' ? 'next' : 'to do'));
    li.append(h('span', 'trk-n step-num', String(i + 1).padStart(2, '0')), h('span', 'trk-kind', kindLabel(a)), h('span', 'trk-what step-label', what), h('span', 'trk-min', `${String(minutesOf(a)).padStart(2, '0')}′`), st);
    ol.append(li);
  });
  return ol;
}

/**
 * First visit only, under two seconds, skipped by any tap, key or note: the
 * instrument powers on and lands on the level test.
 */
function bootSequence(app: App, onDone: () => void): () => void {
  const box = h('div', 'boot');
  box.setAttribute('role', 'status');
  const pre = h('pre', 'boot-text');
  box.append(pre, h('p', 'boot-skip', 'tap or press any key to skip'));
  document.body.append(box);
  const s = app.midi.status;
  const midi = s.state === 'ready' && s.devices.length ? s.devices[0] : s.state === 'unsupported' ? 'none · on-screen keys' : 'not connected';
  const lines = [
    'PIANO READER  ·  PHOSPHOR',
    '─────────────────────────',
    `MIDI IN ...... ${midi}`,
    'KEYS ......... 88',
    'SCORE ........ engraved',
    'EAR .......... open',
    'LEVEL TEST ... ready',
    '',
    '▸ READY_'
  ];
  let i = 0;
  let ended = false;
  const timers: number[] = [];
  const end = () => {
    if (ended) return;
    ended = true;
    for (const t of timers) window.clearTimeout(t);
    try {
      localStorage.setItem(BOOT_KEY, '1');
    } catch {
      // shown again next time: harmless
    }
    off();
    box.remove();
    onDone();
  };
  const step = () => {
    pre.textContent = lines.slice(0, ++i).join('\n');
    if (i < lines.length) timers.push(window.setTimeout(step, 170));
    else timers.push(window.setTimeout(end, 380));
  };
  timers.push(window.setTimeout(step, 80));
  const skip = (e: Event) => {
    e.preventDefault();
    end();
  };
  box.addEventListener('pointerdown', skip);
  window.addEventListener('keydown', skip);
  const offBus = app.bus.on((e) => e.on && end());
  const off = () => {
    window.removeEventListener('keydown', skip);
    offBus();
  };
  return () => {
    if (!ended) {
      ended = true;
      for (const t of timers) window.clearTimeout(t);
      off();
      box.remove();
    }
  };
}

export function renderHome(root: HTMLElement, app: App): () => void {
  const p = app.progress;
  const page = h('div', 'page home');
  const practised = practisedToday(p);
  const plan = dailyPlan(p);
  const done = doneToday();
  const allDone = plan.every((a) => done.has(activityKey(a)));

  // --- Status strip: nothing to tap up here (the iPad's top band swallows taps) ---
  const top = h('header', 'home-top');
  const s = streak(p);
  const midiLed = led();
  const midiName = h('span', 'midi-name');
  const midiBox = h('span', 'midi-led');
  midiBox.append(midiLed, midiName);
  top.append(h('span', 'wordmark', 'Piano Reader'), h('span', 'kicker', today()), readout('Streak', dm(pad2(s)), 'streak'), midiBox);
  const gear = iconButton('gear', 'Settings', 'btn', () => app.go('#/settings'), true);
  page.append(navDock(themeButton(app), gear), top);

  // --- The live object: a ring of twelve notes that answers the keys ---
  const panel = h('section', 'ascii-panel');
  const stageEl = h('div', 'ascii-stage');
  const noteFig = dm('--');
  const velFig = dm('---');
  const caption = h('div', 'ascii-caption');
  caption.append(h('span', 'lbl-ss', 'Twelve-note ring · play to light it'), readout('In', noteFig), readout('Vel', velFig));
  panel.append(stageEl, caption);
  page.append(panel);
  const torus = new AsciiTorus(stageEl);

  // --- First visit: find the right level ---
  if (!p.onboarded) {
    const card = h('section', 'card hero');
    card.append(
      h('h2', undefined, 'Find your level'),
      h('p', undefined, 'A few notes to read and play, harder and harder, so the path starts in the right place. About five minutes.'),
      button('Take the level test', 'btn primary big', () => app.go('#/test')),
      button('Start from the beginning', 'btn', () => {
        app.setProgress({ ...app.progress, onboarded: true });
        app.refresh();
      })
    );
    page.append(card);
  }

  // --- Today's session: tracker rows, one action ---
  const section = h('section', `today${allDone ? ' done' : ''}`);
  const n = plan.length;
  const minutes = plan.reduce((t, a) => t + minutesOf(a), 0);
  const head = h('div', 'today-head');
  head.append(
    h('h2', 'sect', 'Today'),
    h('p', 'greet-sub', allDone ? 'Today’s session is done. The rest of the time is yours, and your pieces’.' : `${WORDS[n] ?? n} parts, about ${minutes} minutes.`)
  );
  const go = h('div', 'today-go');
  const started = plan.some((a) => done.has(activityKey(a)));
  go.append(button(allDone ? 'Another session' : started ? 'Resume the session' : 'Start the session', 'btn primary big', () => app.go('#/session')));
  // The piano, right where it's needed: before playing.
  const status = h('div', 'piano-status');
  const drawStatus = (st: MidiStatus) => {
    pianoStatus(app, st, status);
    const on = st.state === 'ready' && st.devices.length > 0;
    midiLed.className = `led${on ? ' good' : ''}`;
    midiName.textContent = on ? st.devices[0] : st.state === 'unsupported' ? 'On-screen keys' : 'No piano';
  };
  drawStatus(app.midi.status);
  const offMidi = app.midi.onChange(drawStatus);
  const offBus = app.bus.on((e) => {
    if (!e.on) return;
    torus.pulse(e.midi, e.velocity);
    setDm(noteFig, `${nameOf(e.midi).replace('♯', '#').replace('♭', 'b')}${Math.floor(e.midi / 12) - 1}`);
    setDm(velFig, String(e.velocity).padStart(3, '0'));
    const t = status.querySelector('.ps-text');
    if (t && app.midi.connected && app.midi.status.state === 'ready') t.textContent = `${app.midi.status.devices[0]} connected · ${nameOf(e.midi)}`;
  });
  go.append(status);
  section.append(head, tracker(plan, done), go);
  page.append(section);
  void practised;

  // --- The front panel: one key per part of the practice ---
  const tiles = h('section', 'tiles');
  tiles.setAttribute('aria-label', 'Practice');
  const cur = currentLesson(p);
  const mastered = LESSONS.filter((l) => lessonDone(p, l)).length;
  const rec = cur ? p.lessons[cur.id] : undefined;
  tiles.append(
    tile(
      'Path',
      `${pad2(mastered)}/${LESSONS.length}`,
      cur ? `Lesson ${cur.number} · ${cur.title}${rec?.sessions.length ? ` · ${validatedDays(rec)} / ${MASTERY.days} days` : ''}` : `All ${LESSONS.length} lessons mastered.`,
      mastered / LESSONS.length,
      () => app.go('#/path'),
      'path'
    )
  );
  const piece = currentPiece(p);
  const stage = piece ? p.pieces[piece.id]?.stage ?? 0 : 0;
  tiles.append(
    tile(
      'Pieces',
      piece ? `${pad2(Math.min(stage + 1, PIECE_STAGES.length))}/${pad2(PIECE_STAGES.length)}` : `${PIECES.length}`,
      piece ? `${piece.title} · ${PIECE_STAGES[stage]?.label ?? 'learnt'}` : `${PIECES.length} pieces waiting for you.`,
      piece ? stage / PIECE_STAGES.length : 0,
      () => app.go(piece ? `#/piece/${piece.id}` : '#/library'),
      'pieces-tile'
    )
  );
  const reached = Object.values(p.technique).filter((r) => r.reached).length;
  tiles.append(tile('Technique', `${pad2(reached)}/${DRILLS.length}`, 'Scales, arpeggios and chords at full tempo', reached / DRILLS.length, () => app.go('#/technique')));
  tiles.append(tile('Ear', `${pad2(p.ear.level)}/${pad2(EAR_LEVELS.length)}`, `Level ${p.ear.level} · ${EAR_LEVELS[p.ear.level - 1]?.title ?? ''}`, (p.ear.level - 1) / EAR_LEVELS.length, () => app.go('#/ear')));
  page.append(tiles);

  // --- Quiet links ---
  const links = h('nav', 'links');
  links.append(
    button('Progress', 'btn quiet', () => app.go('#/progress')),
    button('Library', 'btn quiet', () => app.go('#/library')),
    button(p.placement ? 'Retake the level test' : 'Level test', 'btn quiet', () => app.go('#/test'))
  );
  page.append(links);

  root.append(page);
  const offTheme = app.onTheme(() => torus.refresh());

  // A new player: the instrument powers on once, then the level test is one tap away.
  let stopBoot: () => void = () => undefined;
  let booted = true;
  try {
    booted = !!localStorage.getItem(BOOT_KEY);
  } catch {
    booted = true;
  }
  if (!p.onboarded && !booted && !reducedMotion()) {
    stopBoot = bootSequence(app, () => {
      torus.celebrate();
      page.querySelector<HTMLButtonElement>('.hero .btn.primary')?.focus();
    });
  }
  return () => {
    stopBoot();
    offMidi();
    offBus();
    offTheme();
    torus.destroy();
    page.remove();
  };
}

/**
 * The path as a circuit board: one trace that snakes from row to row, one
 * station per lesson. Reading lessons are round pads, lessons played in time
 * square ones. Mastered stations and the trace up to the current lesson are
 * lit; the current one pulses. Stations are buttons: tap, or arrow keys and
 * Enter.
 */
function pathMap(app: App, cur: Lesson | null | undefined): { el: HTMLElement; destroy: () => void } {
  const p = app.progress;
  const box = h('div', 'pathmap');
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'The path, lesson by lesson');
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'pm-traces');
  svg.setAttribute('aria-hidden', 'true');
  box.append(svg);
  const stations = LESSONS.map((l) => {
    const done = lessonDone(p, l);
    const started = !!p.lessons[l.id]?.sessions.length;
    const state = done ? 'done' : l === cur ? 'current' : started ? 'started' : 'ahead';
    const b = button('', `station ${state} ${l.mode === 'rhythm' ? 'rhythm' : 'wait'}`, () => app.go(`#/lesson/${l.id}`));
    b.setAttribute('aria-label', `Lesson ${l.number}: ${l.title}${done ? ', mastered' : l === cur ? ', up next' : started ? ', started' : ''}`);
    b.title = l.title;
    b.append(h('span', 'st-pad'), h('span', 'st-n', pad2(l.number)), h('span', 'st-t', l.title.replace(' · ', ', ')));
    box.append(b);
    return b;
  });
  const curIndex = cur ? LESSONS.indexOf(cur) : LESSONS.length;

  const layout = () => {
    const w = box.clientWidth;
    if (!w) return;
    const cols = w >= 900 ? 7 : w >= 600 ? 5 : 4;
    const rowH = w >= 600 ? 104 : 96;
    const padX = 34;
    const cellW = (w - 2 * padX) / (cols - 1);
    const rows = Math.ceil(LESSONS.length / cols);
    const height = rows * rowH + 8;
    box.style.height = `${height}px`;
    svg.setAttribute('viewBox', `0 0 ${w} ${height}`);
    svg.setAttribute('width', String(w));
    svg.setAttribute('height', String(height));
    const pos = LESSONS.map((_, i) => {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const x = padX + (r % 2 ? cols - 1 - c : c) * cellW;
      return { x, y: 26 + r * rowH, r };
    });
    stations.forEach((b, i) => {
      b.style.left = `${pos[i].x}px`;
      b.style.top = `${pos[i].y}px`;
    });
    // The trace: straight runs along each row, a chamfered drop at the ends, like a PCB track.
    svg.innerHTML = '';
    const seg = (d: string, lit: boolean) => {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d);
      path.setAttribute('class', lit ? 'trace lit' : 'trace');
      svg.append(path);
    };
    for (let i = 0; i + 1 < pos.length; i++) {
      const a = pos[i];
      const b = pos[i + 1];
      const lit = i + 1 <= curIndex;
      if (a.r === b.r) seg(`M${a.x} ${a.y} H${b.x}`, lit);
      else {
        // Down the edge of the board: out, a 45° turn, down, back in.
        const side = a.r % 2 ? -1 : 1;
        const out = a.x + side * 20;
        const k = 12;
        seg(`M${a.x} ${a.y} H${out - side * k} L${out} ${a.y + k} V${b.y - k} L${out - side * k} ${b.y} H${b.x}`, lit);
      }
    }
  };
  const ro = new ResizeObserver(layout);
  ro.observe(box);
  arrowNav(box, '.station', ['ArrowLeft', 'ArrowRight']);
  return { el: box, destroy: () => ro.disconnect() };
}

/** The whole path: the circuit map, then every lesson in detail. */
export function renderPath(root: HTMLElement, app: App): () => void {
  const p = app.progress;
  const view = h('div', 'subpage');
  view.append(topBar(app, 'Path', () => app.go('#/')));
  const page = h('div', 'page wide path');
  const mastered = LESSONS.filter((l) => lessonDone(p, l)).length;
  const head = h('div', 'tech-head');
  head.append(h('h1', 'title', 'The path'), readout('Mastered', dm(`${pad2(mastered)}/${LESSONS.length}`)));
  page.append(
    head,
    h('p', 'sub', `${LESSONS.length} lessons, from C position to six-eight. A lesson is mastered after two good days: the next day counts as much as the first.`)
  );
  const cur = currentLesson(p);
  const map = pathMap(app, cur);
  const legend = h('p', 'pm-legend');
  legend.append(
    h('span', 'pm-key wait'),
    document.createTextNode(' reading'),
    h('span', 'pm-key rhythm'),
    document.createTextNode(' in time'),
    h('span', 'pm-key lit'),
    document.createTextNode(' mastered'),
    h('span', 'pm-key now'),
    document.createTextNode(' up next · ← → to move, Enter to open')
  );
  page.append(map.el, legend);

  page.append(h('h2', 'sect', 'Lessons'));
  const list = h('ol', 'lessons');
  for (const l of LESSONS) {
    const rec = p.lessons[l.id];
    const done = lessonDone(p, l);
    const li = h('li', `lesson${done ? ' mastered' : ''}${l === cur ? ' current' : ''}`);
    const meta = h('div', 'meta');
    meta.append(h('div', 't', l.title), h('div', 'd', l.goal));
    let st: string;
    if (rec?.mastered) st = 'Mastered';
    else if (rec?.acquired) st = 'Passed in the level test';
    else if (rec?.sessions.length) {
      const last = rec.sessions[rec.sessions.length - 1];
      st = `${validatedDays(rec)} / ${MASTERY.days} days passed · last run ${percent(last.accuracy)}`;
    } else st = l === cur ? 'Up next' : l.mode === 'rhythm' ? 'In time' : 'Reading';
    meta.append(h('div', 'st', st));
    li.append(h('div', 'num', done ? '■' : pad2(l.number)), meta, button(l === cur ? 'Play' : 'Open', l === cur ? 'btn primary' : 'btn', () => app.go(`#/lesson/${l.id}`)));
    list.append(li);
  }
  page.append(list);
  view.append(page);
  root.append(view);
  return () => {
    map.destroy();
    view.remove();
  };
}

/** The notes read least well, for the progress page. */
export function weakNotesLine(app: App): string {
  return weakestNotes(app.progress)
    .map((w) => `${nameOct(w.midi)} (${percent(w.stat.clean / w.stat.attempts)} right)`)
    .join(' · ');
}
