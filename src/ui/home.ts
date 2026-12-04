import { currentLesson, currentPiece, dailyPlan, lessonDone } from '../curriculum/coach';
import { LESSONS, MASTERY } from '../curriculum/lessons';
import { PIECE_STAGES, PIECES } from '../curriculum/pieces';
import { DRILLS } from '../curriculum/technique';
import { EAR_LEVELS } from '../curriculum/ear';
import type { MidiStatus } from '../input/midi';
import { practisedToday, streak, validatedDays, weakestNotes } from '../progress/store';
import type { App } from './app';
import { button, h, iconButton, navDock, percent, themeButton, topBar } from './dom';
import { iconSvg } from './icons';
import { nameOf } from './player';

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

/** "Thursday 4 December". */
function today(): string {
  const d = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  return d.charAt(0).toUpperCase() + d.slice(1);
}

/** A column of the home page: what it is, where you are, how far along. */
function tile(kicker: string, title: string, line: string, progress: number, go: () => void, cls = ''): HTMLElement {
  const t = button('', `tile ${cls}`, go);
  const k = h('span', 'tile-kicker');
  k.append(h('span', undefined, kicker));
  k.insertAdjacentHTML('beforeend', iconSvg('arrow', 18));
  const bar = h('span', 'tile-bar');
  const fill = h('span');
  fill.style.width = `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`;
  bar.append(fill);
  t.append(k, h('span', 'tile-title', title), h('span', 'tile-line', line), bar);
  return t;
}

export function renderHome(root: HTMLElement, app: App): () => void {
  const p = app.progress;
  const page = h('div', 'page home');
  const done = practisedToday(p);
  const plan = dailyPlan(p);

  // Nothing to tap up here: in full screen the iPad's top strip swallows taps.
  const head = h('header', 'home-head');
  head.append(h('span', 'kicker', today()));
  const s = streak(p);
  if (s) head.append(h('span', 'streak', s > 1 ? `${s} days in a row` : 'Day one'));
  const gear = iconButton('gear', 'Settings', 'btn', () => app.go('#/settings'), true);
  page.append(navDock(themeButton(app), gear), head);

  const hour = new Date().getHours();
  const greet = h('h1', 'greet');
  greet.append(hour >= 18 || hour < 4 ? 'Good evening' : hour < 12 ? 'Good morning' : 'Good afternoon', h('em', undefined, '.'));
  const n = plan.length;
  page.append(
    greet,
    h('p', 'greet-sub', done ? 'Today’s session is done. The rest of the time is yours, and your pieces’.' : `Today’s session has ${WORDS[n] ?? n} parts, about twenty minutes.`)
  );

  // --- First visit: find the right level ---
  if (!p.onboarded) {
    const card = h('section', 'card hero');
    card.append(
      h('h2', undefined, 'Find your level'),
      h('p', undefined, 'To start in the right place, take the level test: a few notes to read and play, harder and harder. About five minutes.'),
      button('Take the level test', 'btn primary big', () => app.go('#/test')),
      button('Start from the beginning', 'btn', () => {
        app.setProgress({ ...app.progress, onboarded: true });
        app.refresh();
      })
    );
    page.append(card);
  }

  // --- Today's session: the one thing to do ---
  const section = h('section', `today${done ? ' done' : ''}`);
  const steps = h('ol', 'plan-steps');
  plan.forEach((a, i) => {
    const cut = a.label.indexOf(' · ');
    const label = cut > 0 ? a.label.slice(0, cut) : a.label;
    const detail = cut > 0 ? a.label.slice(cut + 3) : '';
    const li = h('li', 'plan-step');
    li.append(h('span', 'step-num', String(i + 1).padStart(2, '0')), h('span', 'step-label', label), h('span', 'step-detail', detail));
    steps.append(li);
  });
  const go = h('div', 'today-go');
  go.append(button(done ? 'Another session' : 'Start the session', 'btn primary big', () => app.go('#/session')));
  // The piano, right where it's needed: before playing.
  const status = h('div', 'piano-status');
  const drawStatus = (st: MidiStatus) => pianoStatus(app, st, status);
  drawStatus(app.midi.status);
  const offMidi = app.midi.onChange(drawStatus);
  const offBus = app.bus.on((e) => {
    const t = status.querySelector('.ps-text');
    if (t && e.on && app.midi.connected && app.midi.status.state === 'ready') t.textContent = `${app.midi.status.devices[0]} connected · ${nameOf(e.midi)}`;
  });
  go.append(status);
  section.append(steps, go);
  page.append(section);

  // --- Everything else, one column each ---
  const tiles = h('section', 'tiles');
  const cur = currentLesson(p);
  const mastered = LESSONS.filter((l) => lessonDone(p, l)).length;
  const rec = cur ? p.lessons[cur.id] : undefined;
  tiles.append(
    tile(
      'Path',
      cur ? `Lesson ${cur.number}` : 'Complete',
      cur ? `${cur.title}${rec?.sessions.length ? ` · ${validatedDays(rec)} / ${MASTERY.days} days` : ''}` : `All ${LESSONS.length} lessons mastered.`,
      mastered / LESSONS.length,
      () => app.go('#/path'),
      'path'
    )
  );
  const piece = currentPiece(p);
  const stage = piece ? p.pieces[piece.id]?.stage ?? 0 : 0;
  tiles.append(
    tile(
      'Repertoire',
      piece ? `Stage ${Math.min(stage + 1, PIECE_STAGES.length)} / ${PIECE_STAGES.length}` : 'Pick one',
      piece ? `${piece.title} · ${PIECE_STAGES[stage]?.label ?? 'learnt'}` : `${PIECES.length} pieces waiting for you.`,
      piece ? stage / PIECE_STAGES.length : 0,
      () => app.go(piece ? `#/piece/${piece.id}` : '#/library'),
      'pieces-tile'
    )
  );
  const reached = Object.values(p.technique).filter((r) => r.reached).length;
  tiles.append(tile('Technique', `${reached} / ${DRILLS.length}`, 'scales, arpeggios and chords at full tempo', reached / DRILLS.length, () => app.go('#/technique')));
  tiles.append(
    tile('Ear', `Level ${p.ear.level}`, EAR_LEVELS[p.ear.level - 1]?.title ?? '', (p.ear.level - 1) / EAR_LEVELS.length, () => app.go('#/ear'))
  );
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
  return () => {
    offMidi();
    offBus();
    page.remove();
  };
}

/** The whole path, current lesson in view. */
export function renderPath(root: HTMLElement, app: App): () => void {
  const p = app.progress;
  const view = h('div', 'subpage');
  view.append(topBar(app, 'Path', () => app.go('#/')));
  const page = h('div', 'page');
  const mastered = LESSONS.filter((l) => lessonDone(p, l)).length;
  page.append(
    h('p', 'kicker', `${mastered} / ${LESSONS.length} mastered`),
    h('h1', 'title', 'The path'),
    h('p', 'sub', `${LESSONS.length} lessons, from C position to six-eight. A lesson is mastered after two good days: the next day counts as much as the first.`)
  );
  page.append(h('div', 'list-gap'));
  const cur = currentLesson(p);
  const list = h('ol', 'lessons');
  let curEl: HTMLElement | null = null;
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
    li.append(h('div', 'num', done ? '✓' : String(l.number)), meta, button(l === cur ? 'Play' : 'Open', l === cur ? 'btn primary' : 'btn', () => app.go(`#/lesson/${l.id}`)));
    if (l === cur) curEl = li;
    list.append(li);
  }
  page.append(list);
  view.append(page);
  root.append(view);
  // Open on the lesson in progress, not on lesson 1.
  requestAnimationFrame(() => curEl?.scrollIntoView({ block: 'center' }));
  return () => view.remove();
}

/** The notes read least well, for the progress page. */
export function weakNotesLine(app: App): string {
  return weakestNotes(app.progress)
    .map((w) => `${nameOf(w.midi)} (${percent(w.stat.clean / w.stat.attempts)} right)`)
    .join(' · ');
}
