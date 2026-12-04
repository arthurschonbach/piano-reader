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
      text.textContent = 'Pas de MIDI dans ce navigateur : clavier à l’écran. Sur iPad, ouvre le site dans MIDIWeb Browser.';
      break;
    case 'idle':
      text.textContent = 'Piano non connecté.';
      el.append(button('Connecter le piano', 'btn primary small', () => void app.midi.request()));
      break;
    case 'asking':
      text.textContent = 'Accepte l’accès aux appareils MIDI…';
      break;
    case 'denied':
      text.textContent = 'Accès MIDI refusé. Autorise « Appareils MIDI » dans les réglages du site, puis :';
      el.append(button('Réessayer', 'btn small', () => void app.midi.request()));
      break;
    case 'ready':
      text.textContent = s.devices.length
        ? `${s.devices.join(', ')} connecté`
        : 'Aucun piano détecté : vérifie le Bluetooth ou le câble. Clavier à l’écran en attendant.';
      break;
  }
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const WORDS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix'];

/** "Jeudi 4 décembre". */
function today(): string {
  const d = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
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
  if (s) head.append(h('span', 'streak', s > 1 ? `${s} jours de suite` : 'Premier jour'));
  const gear = iconButton('gear', 'Réglages', 'btn', () => app.go('#/reglages'), true);
  page.append(navDock(themeButton(app), gear), head);

  const hour = new Date().getHours();
  const greet = h('h1', 'greet');
  greet.append(hour >= 18 || hour < 4 ? 'Bonsoir' : 'Bonjour', h('em', undefined, '.'));
  const n = plan.length;
  page.append(
    greet,
    h('p', 'greet-sub', done ? 'La séance du jour est faite. Le reste du temps est à toi, et à tes morceaux.' : `Ta séance du jour tient en ${WORDS[n] ?? n} temps, une vingtaine de minutes.`)
  );

  // --- First visit: find the right level ---
  if (!p.onboarded) {
    const card = h('section', 'card hero');
    card.append(
      h('h2', undefined, 'Bienvenue.'),
      h('p', undefined, 'Pour commencer au bon endroit, fais le test de niveau : quelques notes à lire et à jouer, de plus en plus difficiles. Cinq minutes environ.'),
      button('Faire le test de niveau', 'btn primary big', () => app.go('#/test')),
      button('Commencer au début', 'btn', () => {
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
    li.append(h('span', 'step-num', ROMAN[i] ?? String(i + 1)), h('span', 'step-label', label), h('span', 'step-detail', detail));
    steps.append(li);
  });
  const go = h('div', 'today-go');
  go.append(button(done ? 'Refaire une séance' : 'Commencer la séance', 'btn primary big', () => app.go('#/seance')));
  // The piano, right where it's needed: before playing.
  const status = h('div', 'piano-status');
  const drawStatus = (st: MidiStatus) => pianoStatus(app, st, status);
  drawStatus(app.midi.status);
  const offMidi = app.midi.onChange(drawStatus);
  const offBus = app.bus.on((e) => {
    const t = status.querySelector('.ps-text');
    if (t && e.on && app.midi.connected && app.midi.status.state === 'ready') t.textContent = `${app.midi.status.devices[0]} connecté · ${nameOf(e.midi)}`;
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
      'Parcours',
      cur ? `Leçon ${cur.number}` : 'Terminé',
      cur ? `${cur.title}${rec?.sessions.length ? ` · ${validatedDays(rec)} / ${MASTERY.days} jours` : ''}` : `Les ${LESSONS.length} leçons sont maîtrisées.`,
      mastered / LESSONS.length,
      () => app.go('#/parcours'),
      'path'
    )
  );
  const piece = currentPiece(p);
  const stage = piece ? p.pieces[piece.id]?.stage ?? 0 : 0;
  tiles.append(
    tile(
      'Répertoire',
      piece ? `Étape ${Math.min(stage + 1, PIECE_STAGES.length)} / ${PIECE_STAGES.length}` : 'À choisir',
      piece ? `${piece.title} · ${PIECE_STAGES[stage]?.label ?? 'appris'}` : `${PIECES.length} morceaux t’attendent.`,
      piece ? stage / PIECE_STAGES.length : 0,
      () => app.go(piece ? `#/morceau/${piece.id}` : '#/bibliotheque'),
      'pieces-tile'
    )
  );
  const reached = Object.values(p.technique).filter((r) => r.reached).length;
  tiles.append(tile('Technique', `${reached} / ${DRILLS.length}`, 'gammes, arpèges et accords au tempo final', reached / DRILLS.length, () => app.go('#/technique')));
  tiles.append(
    tile('Oreille', `Niveau ${p.ear.level}`, EAR_LEVELS[p.ear.level - 1]?.title ?? '', (p.ear.level - 1) / EAR_LEVELS.length, () => app.go('#/oreille'))
  );
  page.append(tiles);

  // --- Quiet links ---
  const links = h('nav', 'links');
  links.append(
    button('Mes progrès', 'btn quiet', () => app.go('#/progres')),
    button('Bibliothèque', 'btn quiet', () => app.go('#/bibliotheque')),
    button('Lexique français ↔ anglais', 'btn quiet', () => app.go('#/lexique')),
    button(p.placement ? 'Refaire le test de niveau' : 'Test de niveau', 'btn quiet', () => app.go('#/test'))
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
  view.append(topBar(app, 'Parcours', () => app.go('#/')));
  const page = h('div', 'page');
  const mastered = LESSONS.filter((l) => lessonDone(p, l)).length;
  page.append(
    h('p', 'kicker', `${mastered} / ${LESSONS.length} maîtrisées`),
    h('h1', 'title', 'Le parcours'),
    h('p', 'sub', 'Vingt-huit leçons, de la position de C au six-huit. Une leçon est maîtrisée après deux jours réussis : le lendemain compte autant que le jour même.')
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
    if (rec?.mastered) st = 'Maîtrisée';
    else if (rec?.acquired) st = 'Acquise au test de niveau';
    else if (rec?.sessions.length) {
      const last = rec.sessions[rec.sessions.length - 1];
      st = `${validatedDays(rec)} / ${MASTERY.days} jours validés · dernier essai ${percent(last.accuracy)}`;
    } else st = l === cur ? 'À travailler maintenant' : l.mode === 'rhythm' ? 'En rythme' : 'Lecture';
    meta.append(h('div', 'st', st));
    li.append(h('div', 'num', done ? '✓' : String(l.number)), meta, button(l === cur ? 'Jouer' : 'Ouvrir', l === cur ? 'btn primary' : 'btn', () => app.go(`#/lecon/${l.id}`)));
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
    .map((w) => `${nameOf(w.midi)} (${percent(w.stat.clean / w.stat.attempts)} juste)`)
    .join(' · ');
}
