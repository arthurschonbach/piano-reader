/**
 * Ear training screen: listen, play it back, see it written.
 * The phrases are played by this device (a small synth in the browser).
 */
import { ScoreRenderer } from '../core/engraver';
import { mulberry32 } from '../core/random';
import {
  dictationScore, EAR_DOWN, EAR_ITEMS, EAR_LEVELS, EAR_REVEAL_AFTER, EAR_UP, EarTry, makeDictation, nextEarLevel, type Dictation
} from '../curriculum/ear';
import { mountKeyboard } from '../input/keyboard';
import { recordEar } from '../progress/store';
import type { Hooks } from './activities';
import type { App } from './app';
import { button, h, keepAwake, resultCard, topBar } from './dom';
import { nameOf } from './player';

/** Beat length when playing a melody, and a chord. */
const NOTE_MS = 650;
const CHORD_MS = 1100;

/** Play notes (one entry per beat); returns when the sound is over (ms from now). */
export function playBeats(app: App, beats: number[][], beatMs: number, startIn = 120): number {
  const t0 = performance.now() + startIn;
  beats.forEach((ms, i) => {
    for (const m of ms) app.metronome.tone(m, t0 + i * beatMs, beatMs * 0.92, ms.length > 1 ? 0.35 : 0.55);
  });
  return startIn + beats.length * beatMs;
}

export function renderEar(root: HTMLElement, app: App, hooks: Hooks): () => void {
  const level = EAR_LEVELS[Math.min(EAR_LEVELS.length, Math.max(1, app.progress.ear.level)) - 1];
  const rng = mulberry32(Math.floor(Math.random() * 1e9));
  const view = h('div', 'subpage ear');
  view.append(topBar(app, `Ear · level ${level.n}`, hooks.onExit));
  const page = h('div', 'page');
  view.append(page);
  root.append(view);
  const release = keepAwake();

  const status = h('p', 'ear-status');
  const dots = h('div', 'ear-dots');
  const feedback = h('p', 'feedback');
  feedback.setAttribute('aria-live', 'polite');
  const sheet = h('div', 'ear-sheet');
  const canvas = h('canvas');
  sheet.append(canvas);
  sheet.hidden = true;
  const names = h('p', 'ear-names');
  const btns = h('div', 'actions');
  const kbdSlot = h('div', 'kbd-slot');

  let item = 0;
  let clean = 0;
  let current: EarTry | null = null;
  /** Notes played while the phrase is still sounding are ignored: listen first, then answer. */
  let busyUntil = 0;
  let finished = false;
  let waitingNext = false;
  let timers: number[] = [];
  const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));

  const drawDots = () => {
    dots.innerHTML = '';
    if (!current) return;
    current.d.answer.forEach((_, i) => dots.append(h('span', `dot${i < current!.pos ? ' on' : ''}`)));
  };
  const firstHint = (d: Dictation) =>
    d.level.kind === 'bass' ? 'The first chord is always I: its bass is C.' : `First note: ${nameOf(d.answer[0])}.`;

  const play = (d: Dictation) => {
    // A C major chord first, so the ear knows where "home" is.
    const anchor = d.level.kind === 'bass' ? 0 : playBeats(app, [[48, 60, 64, 67]], 900);
    later(anchor + (anchor ? 250 : 0), () => {
      const len = playBeats(app, d.sound, d.level.kind === 'bass' ? CHORD_MS : NOTE_MS);
      busyUntil = performance.now() + len + 150;
      // Ask only once the piano is listening again.
      later(len + 160, () => {
        if (current?.d === d && !current.done && !waitingNext) status.textContent = `Your turn. ${firstHint(d)}`;
      });
    });
    busyUntil = performance.now() + anchor + 400;
    status.textContent = 'Listen…';
  };

  const showAnswer = (d: Dictation) => {
    sheet.hidden = false;
    const r = new ScoreRenderer(canvas);
    const rect = sheet.getBoundingClientRect();
    r.resize(Math.max(200, rect.width), 150);
    const sc = dictationScore(d);
    r.draw(sc, { beat: 0, lookahead: 0, names: false, zoom: 1, fitBeats: sc.measures.length * 4, cursor: false });
    names.textContent = d.answer.map(nameOf).join(' · ');
  };

  const nextItem = () => {
    waitingNext = false;
    if (item >= EAR_ITEMS) return finish();
    item++;
    current = new EarTry(makeDictation(level, rng));
    // For the end-to-end test, like the exercise screen's onsets.
    view.dataset.answer = JSON.stringify(current.d.answer);
    sheet.hidden = true;
    names.textContent = '';
    feedback.textContent = '';
    feedback.dataset.tone = '';
    page.querySelector('.ear-count')!.textContent = `Dictation ${item} / ${EAR_ITEMS}`;
    drawDots();
    drawButtons();
    play(current.d);
  };

  const settle = (ok: boolean) => {
    if (!current) return;
    if (ok && current.wrongs === 0) clean++;
    waitingNext = true;
    showAnswer(current.d);
    status.textContent = ok ? (current.wrongs === 0 ? 'First time.' : 'Found it.') : 'Here’s the answer: listen to it while you read it.';
    if (!ok) later(300, () => {
      if (current) busyUntil = performance.now() + playBeats(app, current.d.sound, current.d.level.kind === 'bass' ? CHORD_MS : NOTE_MS) + 150;
    });
    drawButtons();
  };

  const drawButtons = () => {
    btns.innerHTML = '';
    if (waitingNext) {
      btns.append(button(item >= EAR_ITEMS ? 'See the result' : 'Next', 'btn primary big', nextItem));
      btns.append(h('p', 'hint', 'or play any note'));
    } else {
      btns.append(
        button('Listen again', 'btn', () => current && play(current.d)),
        button('I can’t find it', 'btn quiet', () => settle(false))
      );
    }
  };

  const finish = () => {
    finished = true;
    const before = app.progress.ear.level;
    const after = nextEarLevel(before, clean);
    app.setProgress(recordEar(app.progress, clean, EAR_ITEMS, after));
    page.innerHTML = '';
    unmountKbd?.();
    const notes = [
      after > before
        ? `Next level unlocked: ${EAR_LEVELS[after - 1].title}.`
        : after < before
          ? `Back to level ${after} to consolidate: ${EAR_LEVELS[after - 1].title}.`
          : `Same level next time: you need ${EAR_UP} / ${EAR_ITEMS} first time to move up.`,
      'Tip: sing the phrase (even in your head) before you play it. If you can sing it, you can find it.'
    ];
    page.append(
      resultCard({
        title: 'Ear',
        stats: [{ value: `${clean} / ${EAR_ITEMS}`, label: `dictations right first time (${EAR_UP} to move up, ${EAR_DOWN} or fewer to move down)`, ok: clean >= EAR_UP }],
        notes,
        actions: hooks.next
          ? [{ label: hooks.next.label, primary: true, onClick: hooks.next.go }]
          : [{ label: 'New set', primary: true, onClick: () => (hooks.again ?? app.refresh)() }, { label: 'Back', onClick: hooks.onExit }]
      })
    );
  };

  // ---------- intro ----------
  const intro = h('div', 'card intro');
  intro.append(
    h('h2', undefined, `Level ${level.n} · ${level.title}`),
    h('p', undefined, level.desc),
    h(
      'p',
      undefined,
      `Listen to the phrase, then play it back on the piano. A wrong note sends you back to the start of the phrase: listen again as often as you like. After ${EAR_REVEAL_AFTER} missed tries, the answer shows. ${EAR_ITEMS} dictations per set.`
    ),
  );
  // The sound comes from this device: a quick test to set the volume first.
  intro.append(
    h('p', 'setup', 'The sound comes from this device: turn the volume up and switch silent mode off.'),
    button('Test the sound', 'btn', () => {
      app.metronome.unlock();
      playBeats(app, [[60], [64], [67], [72]], 380);
    })
  );
  intro.append(
    button('Start', 'btn primary big', () => {
      app.metronome.unlock();
      intro.remove();
      page.append(h('p', 'ear-count', ''), status, dots, feedback, sheet, names, btns);
      nextItem();
    })
  );
  page.append(intro);

  // ---------- input ----------
  let unmountKbd: (() => void) | null = null;
  if (!app.midi.connected) {
    const lo = level.kind === 'bass' ? 47 : 57;
    unmountKbd = mountKeyboard(kbdSlot, app.bus, lo, lo + 19);
    view.append(kbdSlot);
    view.classList.add('has-kbd');
  }
  const offBus = app.bus.on((e) => {
    if (!e.on || finished || !current) return;
    if (performance.now() < busyUntil) return;
    if (waitingNext) return nextItem();
    const fb = current.noteOn(e.midi);
    if (!fb) return;
    if (fb.kind === 'ok') {
      drawDots();
      feedback.textContent = nameOf(e.midi);
      feedback.dataset.tone = 'good';
      if (fb.done) settle(true);
    } else {
      drawDots();
      feedback.dataset.tone = 'bad';
      if (fb.wrongs >= EAR_REVEAL_AFTER) {
        feedback.textContent = `${nameOf(fb.played)}, no.`;
        settle(false);
      } else feedback.textContent = `${nameOf(fb.played)}: start again from the beginning of the phrase.`;
    }
  });

  return () => {
    for (const t of timers) window.clearTimeout(t);
    timers = [];
    offBus();
    unmountKbd?.();
    release();
    view.remove();
  };
}
