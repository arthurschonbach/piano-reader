/** Guided session, level test, piece page, progress, settings. */
import { weakNotesLine } from './home';
import type { ThemeChoice } from '../core/settings';
import { blockPasses, dailyPlan, placementLessons, type Activity } from '../curriculum/coach';
import { concatScores, generateExercise } from '../curriculum/generate';
import { LESSONS, lessonById } from '../curriculum/lessons';
import { PIECES, PIECE_STAGES, pieceById } from '../curriculum/pieces';
import { buildSteps, type StepResult } from '../exercise/wait';
import {
  emptyProgress, exportProgress, importProgress, recordPlacement, recordPractice, streak, validatedDays, weaknessMap
} from '../progress/store';
import { playDrill, playFlash, playLesson, playLoop, playPieceStage, playSight, type Hooks } from './activities';
import { drillById } from '../curriculum/technique';
import { renderEar } from './ear';
import type { App } from './app';
import { button, h, percent, resultCard, topBar } from './dom';
import { mountPlayer, nameOct } from './player';
import { braille, dm, pad2, readout, setDm } from './kit';
import { AsciiTorus } from './ascii';
import { activityKey, doneToday, markDone } from './session-log';

// ---------------------------------------------------------------- session

export function renderSession(root: HTMLElement, app: App): () => void {
  const plan = dailyPlan(app.progress);
  let cleanup: () => void = () => undefined;
  const home = () => app.go('#/');

  const runAt = (i: number) => {
    cleanup();
    if (i >= plan.length) return finish();
    const a = plan[i];
    const nextLabel = i + 1 < plan.length ? `Next: ${plan[i + 1].label}` : 'Finish the session';
    const hooks: Hooks = {
      onExit: home,
      next: {
        label: nextLabel,
        go: () => {
          markDone(a);
          runAt(i + 1);
        }
      }
    };
    cleanup = start(a, hooks);
    const count = root.querySelector('.count');
    root.querySelector('.tb-title')?.append(h('span', 'tb-step', ` · ${i + 1}/${plan.length}`));
    void count;
  };

  const start = (a: Activity, hooks: Hooks): (() => void) => {
    switch (a.kind) {
      case 'flash':
        return playFlash(root, app, hooks);
      case 'technique':
        return playDrill(root, app, drillById(a.drillId)!, hooks);
      case 'ear':
        return renderEar(root, app, hooks);
      case 'loop': {
        const weak = app.progress.pieces[a.pieceId]?.weak;
        // Already sorted out since the plan was made: go straight on.
        if (!weak) {
          window.setTimeout(() => hooks.next?.go(), 0);
          return () => undefined;
        }
        return playLoop(root, app, pieceById(a.pieceId)!, weak.stage, weak.bars, hooks);
      }
      case 'sight':
        return playSight(root, app, hooks);
      case 'lesson':
        return playLesson(root, app, lessonById(a.lessonId)!, hooks, a.review);
      case 'piece':
        return playPieceStage(root, app, pieceById(a.pieceId)!, a.stage, hooks, a.review);
    }
  };

  const finish = () => {
    // Even a session made only of warm-ups counts as a day of practice.
    const p = recordPractice(app.progress, { mode: 'wait', accuracy: 1, attempts: [], confusions: [], assisted: false });
    app.setProgress(p);
    const s = streak(p);
    const wrap = h('div', 'ex');
    wrap.append(topBar(app, 'Today’s session', home));
    const ov = h('div', 'overlay');
    ov.append(
      resultCard({
        title: 'Session complete.',
        celebrate: s > 1 ? `${s} days in a row.` : 'Day one of your streak.',
        stats: [],
        notes: [
          'Tomorrow, the session will bring back what needs reviewing: spaced repetition is what makes things stick.',
          'For the rest of your piano time: a piece in progress, hands apart then together, slowly.'
        ],
        actions: [{ label: 'Back home', primary: true, onClick: home }]
      })
    );
    wrap.append(ov);
    root.append(wrap);
    // The ring of twelve notes lights all the way round: a session well spent.
    const card = ov.querySelector('.card-body');
    const stageEl = h('div', 'ascii-stage celebrate');
    card?.prepend(stageEl);
    const torus = new AsciiTorus(stageEl, { cell: 11 });
    torus.celebrate();
    const offTheme = app.onTheme(() => torus.refresh());
    cleanup = () => {
      offTheme();
      torus.destroy();
      wrap.remove();
    };
  };

  // Pick up where today's session stopped; once all done, a new one from the top.
  const done = doneToday();
  const first = plan.findIndex((a) => !done.has(activityKey(a)));
  runAt(first < 0 ? 0 : first);
  return () => cleanup();
}

// ---------------------------------------------------------------- level test

const BLOCK_BARS = 2;

export function renderPlacement(root: HTMLElement, app: App): () => void {
  const lessons = placementLessons();
  const seed = Math.floor(Math.random() * 1e9);
  const blocks = lessons.map((l, i) =>
    generateExercise(l, { seed: seed + i, bars: BLOCK_BARS, noHome: true, grand: true, rhythms: [[[1, 1, 1, 1], 1]], weakness: weaknessMap(app.progress) })
  );
  const score = concatScores(blocks, 'Level test');
  // Which block each step belongs to.
  const steps = buildSteps(score);
  const blockOf = steps.map((s) => Math.floor(s.beat / (BLOCK_BARS * 4)));
  const sizes = lessons.map((_, b) => blockOf.filter((x) => x === b).length);

  const evalBlocks = (results: StepResult[]) => {
    const out: { passed: boolean; complete: boolean }[] = [];
    for (let b = 0; b < lessons.length; b++) {
      const rs = results.filter((_, i) => blockOf[i] === b);
      const complete = rs.length === sizes[b];
      const clean = rs.filter((r) => r.wrong.length === 0).length;
      const times = rs.map((r) => r.reactionMs).sort((x, y) => x - y);
      const med = times.length ? times[times.length >> 1] : Infinity;
      out.push({ passed: complete && blockPasses(clean, rs.length, med), complete });
    }
    return out;
  };

  return mountPlayer(root, app, {
    title: 'Level test',
    score,
    mode: 'wait',
    fingers: false,
    intro: {
      heading: 'Level test',
      paragraphs: [
        `A series of short ${BLOCK_BARS}-bar blocks, from the simplest (C position, right hand) to the most advanced (key signatures).`,
        'Play each ringed note, without rushing but without thinking too long. The test stops at the first hard block.',
        'No set fingering here, and nothing to lose: it only picks where to start.'
      ]
    },
    stopWhen: (results) => {
      const ev = evalBlocks(results);
      return ev.some((e) => e.complete && !e.passed);
    },
    onExit: () => app.go('#/'),
    onFinish: (o, show) => {
      const ev = evalBlocks(o.wait!.results);
      const passed: string[] = [];
      let stoppedAt: string | null = null;
      for (let b = 0; b < lessons.length; b++) {
        if (ev[b].passed) passed.push(lessons[b].id);
        else {
          stoppedAt = lessons[b].id;
          break;
        }
      }
      let p = recordPractice(app.progress, o.metrics);
      p = recordPlacement(p, passed, stoppedAt);
      app.setProgress(p);
      const start = LESSONS.find((l) => !p.lessons[l.id]?.acquired && !p.lessons[l.id]?.mastered);
      show(
        resultCard({
          title: 'Test complete',
          stats: [{ value: String(passed.length), label: `block${passed.length === 1 ? '' : 's'} passed out of ${lessons.length}` }],
          notes: [
            passed.length ? `Passed: ${passed.map((id) => `lesson ${lessonById(id)!.number}`).join(', ')}.` : 'Starting with the basics: that’s fine, they go fast.',
            start ? `Your path picks up at lesson ${start.number}: ${start.title}.` : 'The whole path is passed.',
            'The rhythm lessons (4 and 8) aren’t tested here: they are still to do.'
          ],
          actions: [{ label: 'See today’s session', primary: true, onClick: () => app.go('#/') }]
        })
      );
    }
  });
}

// ---------------------------------------------------------------- piece stage

export function renderPieceStage(root: HTMLElement, app: App, id: string, stage: number): () => void {
  const piece = pieceById(id);
  if (!piece || !(stage >= 0 && stage < PIECE_STAGES.length)) {
    app.go('#/');
    return () => undefined;
  }
  const learnt = (app.progress.pieces[piece.id]?.stage ?? 0) >= PIECE_STAGES.length;
  return playPieceStage(root, app, piece, stage, { onExit: () => app.go(`#/piece/${piece.id}`) }, learnt && stage === PIECE_STAGES.length - 1);
}

export function renderPieceLoop(root: HTMLElement, app: App, id: string): () => void {
  const piece = pieceById(id);
  const weak = piece ? app.progress.pieces[piece.id]?.weak : undefined;
  if (!piece || !weak) {
    app.go(piece ? `#/piece/${id}` : '#/');
    return () => undefined;
  }
  return playLoop(root, app, piece, weak.stage, weak.bars, { onExit: () => app.go(`#/piece/${piece.id}`) });
}

// ---------------------------------------------------------------- progress

const BLACK_KEYS = new Set([1, 3, 6, 8, 10]);

/**
 * The notes on a keyboard, C2 to C6: each key filled up to its share of
 * right-first-time answers, coloured from green (easy lately) to red (hard
 * lately), grey when never asked. The fill says it without the colour.
 */
function noteHeatmap(app: App): HTMLElement {
  const p = app.progress;
  const kb = h('div', 'notemap');
  kb.setAttribute('role', 'img');
  const whites: number[] = [];
  for (let m = 36; m <= 84; m++) if (!BLACK_KEYS.has(m % 12)) whites.push(m);
  const ww = 100 / whites.length;
  let seen = 0;
  for (let m = 36; m <= 84; m++) {
    const black = BLACK_KEYS.has(m % 12);
    const st = p.notes[m];
    const k = h('span', `nm-key ${black ? 'black' : 'white'}`);
    if (black) {
      const i = whites.indexOf(m - 1);
      k.style.left = `${(i + 1) * ww - ww * 0.3}%`;
      k.style.width = `${ww * 0.6}%`;
    } else {
      const i = whites.indexOf(m);
      k.style.left = `${i * ww}%`;
      k.style.width = `${ww}%`;
    }
    if (st && st.attempts > 0) {
      seen++;
      const d = Math.max(0, Math.min(1, st.difficulty));
      const right = st.clean / st.attempts;
      const fill = h('span', 'nm-fill');
      fill.style.height = `${Math.max(8, Math.round(right * 100))}%`;
      fill.style.background = `color-mix(in srgb, var(--bad) ${Math.round(d * 100)}%, var(--good))`;
      k.append(fill);
      k.classList.add('seen');
      k.title = `${nameOct(m)}: ${percent(right)} right (${st.attempts} times)`;
    } else k.title = `${nameOct(m)}: not seen yet`;
    if (m % 12 === 0) k.append(h('span', 'nm-label', `C${m / 12 - 1}`));
    kb.append(k);
  }
  kb.setAttribute('aria-label', `${seen} notes played so far, from C2 to C6`);
  return kb;
}

/** The last four weeks as rows of a step sequencer: one pad per day, lit when practised. */
function weekGrid(app: App): HTMLElement {
  const set = new Set(app.progress.days);
  const grid = h('div', 'cal');
  for (const d of ['M', 'T', 'W', 'T', 'F', 'S', 'S']) grid.append(h('span', 'cal-head', d));
  const now = new Date();
  const dow = (now.getDay() + 6) % 7; // Monday = 0
  // Four rows, the last one this week, Monday to Sunday.
  for (let i = 27 - (6 - dow); i >= -(6 - dow); i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const c = h('span', `day${i < 0 ? ' future' : set.has(key) ? ' on' : ''}${i === 0 ? ' is-today' : ''}`);
    c.title = `${key.split('-').reverse().join('/')}${set.has(key) ? ' · practised' : ''}`;
    grid.append(c);
  }
  return grid;
}

export function renderProgress(root: HTMLElement, app: App): () => void {
  const p = app.progress;
  const view = h('div', 'subpage');
  view.append(topBar(app, 'Progress', () => app.go('#/')));
  const page = h('div', 'page wide progress');
  page.append(h('h1', 'title', 'Progress'), h('p', 'sub', 'The traces your playing has left: days, notes, lessons and pieces.'));

  // --- The readouts ---
  const s = streak(p);
  const sessions = Object.values(p.lessons).reduce((a, r) => a + r.sessions.length, 0) + Object.values(p.pieces).reduce((a, r) => a + r.sessions.length, 0);
  const mastered = LESSONS.filter((l) => p.lessons[l.id]?.mastered || p.lessons[l.id]?.acquired).length;
  const learnt = PIECES.filter((pc) => (p.pieces[pc.id]?.stage ?? 0) >= PIECE_STAGES.length).length;
  const panel = h('div', 'prog-panel');
  const big = readout('Streak', dm(pad2(s), 'l'));
  big.append(h('span', 'lbl-ss', s === 1 ? 'day' : 'days'));
  panel.append(
    big,
    readout('Days', dm(String(p.days.length).padStart(3, '0'), 'ink')),
    readout('Runs', dm(String(sessions).padStart(3, '0'), 'ink')),
    readout('Lessons', dm(`${pad2(mastered)}/${LESSONS.length}`, 'ink')),
    readout('Pieces', dm(`${pad2(learnt)}/${pad2(PIECES.length)}`, 'ink'))
  );
  page.append(panel);

  page.append(h('h2', 'sect', 'Last 4 weeks'), weekGrid(app));

  page.append(h('h2', 'sect', 'Your notes'), noteHeatmap(app));
  page.append(h('p', 'hint', 'Each key fills up to its share of right-first-time answers; green has been easy lately, red hard; grey not seen yet.'));
  const weak = weakNotesLine(app);
  if (weak) page.append(h('p', 'weak', `To work on: ${weak}`));

  // Confusions.
  const conf = Object.entries(p.confusions).sort((a, b) => b[1] - a[1]).slice(0, 6);
  if (conf.length) {
    page.append(h('h2', 'sect', 'Frequent mix-ups'));
    const ul = h('ul', 'conf');
    for (const [k, n] of conf) {
      const [e, pl] = k.split('>').map(Number);
      const li = h('li');
      li.append(h('span', 'conf-pair', `${nameOct(pl)} ← ${nameOct(e)}`), h('span', undefined, `${nameOct(pl)} played instead of ${nameOct(e)}${pl % 12 === e % 12 ? ' (octave)' : ''}`), h('span', 'conf-n', `${n}×`));
      ul.append(li);
    }
    page.append(ul);
  }

  // Lessons: each with its last runs as a braille sparkline.
  page.append(h('h2', 'sect', 'Lessons'));
  const ll = h('ul', 'prog-list');
  for (const l of LESSONS) {
    const r = p.lessons[l.id];
    const li = h('li', r?.mastered || r?.acquired ? 'done' : '');
    const label = r?.mastered ? 'mastered' : r?.acquired ? 'passed (test)' : r?.sessions.length ? `${validatedDays(r)} / 2 days` : '—';
    const runs = r?.sessions.slice(-16).map((x) => x.accuracy) ?? [];
    const spark = h('span', 'pl-spark', runs.length ? braille(runs, 8) : '');
    spark.setAttribute('aria-label', runs.length ? `Last runs: ${runs.map((x) => percent(x)).join(', ')}` : 'No runs yet');
    li.append(dm(pad2(l.number), 'ink pl-n'), h('span', 'pl-t', l.title), spark, h('span', `pl-s${label === '—' ? ' none' : ''}`, label));
    ll.append(li);
  }
  page.append(ll);

  // Pieces: five little pads, one per stage.
  page.append(h('h2', 'sect', 'Pieces'));
  const pl = h('ul', 'prog-list pieces-prog');
  for (const pc of PIECES) {
    const r = p.pieces[pc.id];
    const st = r?.stage ?? 0;
    const li = h('li', st >= PIECE_STAGES.length ? 'done' : '');
    const pads = h('span', 'pl-pads');
    pads.setAttribute('aria-label', `${Math.min(st, PIECE_STAGES.length)} of ${PIECE_STAGES.length} stages passed`);
    for (let i = 0; i < PIECE_STAGES.length; i++) pads.append(h('i', i < st ? 'on' : undefined));
    li.append(dm(pad2(PIECES.indexOf(pc) + 1), 'ink pl-n'), h('span', 'pl-t', pc.title), pads, h('span', 'pl-s', st >= PIECE_STAGES.length ? `learnt · ${r?.reviews ?? 0} review${(r?.reviews ?? 0) === 1 ? '' : 's'}` : st ? `stage ${st + 1}/${PIECE_STAGES.length}` : '—'));
    pl.append(li);
  }
  page.append(pl);

  view.append(page);
  root.append(view);
  return () => view.remove();
}

// ---------------------------------------------------------------- settings

export function renderSettings(root: HTMLElement, app: App): () => void {
  const view = h('div', 'subpage');
  view.append(topBar(app, 'Settings', () => app.go('#/')));
  const page = h('div', 'page settings');
  page.append(h('h1', 'title', 'Settings'));
  let stopCal: (() => void) | null = null;

  // Theme.
  page.append(h('h2', 'sect', 'Theme'));
  const seg = h('div', 'seg');
  const choices: [ThemeChoice, string][] = [['dark', 'Phosphor'], ['light', 'Print'], ['auto', 'Auto']];
  const drawSeg = () => {
    seg.innerHTML = '';
    for (const [v, l] of choices) {
      const b = button('', `btn${app.settings.theme === v ? ' on' : ''}`, () => {
        app.setSettings({ ...app.settings, theme: v });
        drawSeg();
      });
      // A swatch of each theme's paper and signal, next to its name.
      b.append(h('span', `theme-chip ${v}`), document.createTextNode(l));
      b.setAttribute('aria-pressed', String(app.settings.theme === v));
      seg.append(b);
    }
  };
  drawSeg();
  page.append(seg, h('p', 'hint', 'Phosphor glows in the dark, Print reads like paper in daylight. Auto follows your device.'));

  // Latency.
  page.append(h('h2', 'sect', 'Piano latency'));
  const latText = h('p');
  const syncLat = () => {
    latText.textContent = app.settings.calibrated ? `Measured: ${Math.round(app.settings.latencyMs)} ms (taken off before your rhythm is judged).` : 'Not measured yet. Recommended if your piano is on Bluetooth.';
  };
  syncLat();
  const calBox = h('div', 'cal-box');
  const calBtn = button('Calibrate', 'btn primary', () => {
    calBtn.disabled = true;
    stopCal = calibrate(app, calBox, (ms) => {
      if (ms !== null) app.setSettings({ ...app.settings, latencyMs: ms, calibrated: true });
      syncLat();
      calBtn.disabled = false;
      stopCal = null;
    });
  });
  const soundMsg = h('p', 'note');
  const testBtn = button('Test the sound', 'btn', () => {
    const ok = app.metronome.unlock();
    const now = performance.now() + 150;
    for (let i = 0; i < 4; i++) app.metronome.click(now + i * 500, i === 0);
    soundMsg.textContent = 'You should hear 4 clicks…';
    window.setTimeout(() => {
      const st = app.metronome.state;
      soundMsg.textContent = !ok || st !== 'running'
        ? `The browser is blocking sound (state: ${st}). Tap the button a second time.`
        : 'Heard nothing? Turn the device volume up and switch silent mode off (Control Centre, bell icon). If Bluetooth headphones are connected, the sound goes there.';
    }, 2300);
  });
  const btns = h('div', 'row-btns');
  btns.append(testBtn, calBtn);
  page.append(latText, h('p', 'hint', 'Check the sound first. To calibrate: four clicks to count in, then play any key on the piano together with each of the next eight. Needs the piano connected.'), btns, soundMsg, calBox);

  // Transfer.
  page.append(h('h2', 'sect', 'Move my progress'));
  page.append(h('p', 'hint', 'Your progress is saved on this device only. To copy it to another (phone ↔ iPad): copy the code here, paste it there.'));
  const area = h('textarea', 'code');
  area.rows = 3;
  area.placeholder = 'Paste a progress code here…';
  const msg = h('p', 'note');
  const tr = h('div', 'row-btns');
  tr.append(
    button('Copy my code', 'btn', async () => {
      const code = exportProgress(app.progress);
      area.value = code;
      try {
        await navigator.clipboard.writeText(code);
        msg.textContent = 'Code copied.';
      } catch {
        area.select();
        msg.textContent = 'Select the code and copy it.';
      }
    }),
    button('Import this code', 'btn', () => {
      const p = importProgress(area.value);
      if (!p) {
        msg.textContent = 'Unreadable code.';
        return;
      }
      if (!confirm('Replace this device’s progress with the one in the code?')) return;
      app.setProgress(p);
      msg.textContent = 'Progress imported.';
    })
  );
  page.append(area, tr, msg);

  // Reset.
  page.append(h('h2', 'sect', 'Reset'));
  page.append(
    button('Erase my progress', 'btn danger', () => {
      if (!confirm('Erase all your progress on this device? This can’t be undone.')) return;
      app.setProgress(emptyProgress());
      app.go('#/');
    })
  );

  view.append(page);
  root.append(view);
  return () => {
    stopCal?.();
    view.remove();
  };
}

/** How far a key may land from its click and still count (ms). */
const CAL_WINDOW = 350;

/**
 * Clicks at 80 bpm; the median gap between click and key is the latency.
 * Shown as it happens: twelve pads light with the clicks (four to count in,
 * eight to play on), each key lands on a time line at its gap in ms, and
 * the median is marked once the run is over.
 */
function calibrate(app: App, box: HTMLElement, done: (ms: number | null) => void): () => void {
  // One shared audio context: iOS limits how many a page may open.
  const metro = app.metronome;
  box.innerHTML = '';
  if (!metro.unlock()) {
    box.textContent = 'Sound isn’t available on this device.';
    done(null);
    return () => undefined;
  }
  const spb = 750;
  const t0 = performance.now() + 4 * spb + 200;
  const clickTimes: number[] = [];
  for (let b = -4; b < 8; b++) {
    const t = t0 + b * spb;
    metro.click(t, b === -4 || b === 0);
    if (b >= 0) clickTimes.push(t);
  }

  // --- The run, drawn ---
  const run = h('div', 'cal-run');
  const pads = h('div', 'cal-steps');
  pads.setAttribute('aria-hidden', 'true');
  const padEls: HTMLElement[] = [];
  for (let b = -4; b < 8; b++) {
    const pad = h('span', `cal-pad${b < 0 ? ' lead' : ''}`, String(b < 0 ? b + 5 : b + 1));
    padEls.push(pad);
    pads.append(pad);
  }
  const axis = h('div', 'cal-axis');
  axis.setAttribute('role', 'img');
  axis.setAttribute('aria-label', 'Each key, placed by how long after its click it arrived');
  for (const ms of [-300, -200, -100, 0, 100, 200, 300]) {
    const t = h('span', `cal-tick${ms === 0 ? ' zero' : ''}`, ms > 0 ? `+${ms}` : String(ms));
    t.style.left = `${((ms + CAL_WINDOW) / (2 * CAL_WINDOW)) * 100}%`;
    axis.append(t);
  }
  const hitsFig = dm('0/8');
  const latFig = dm('----');
  const ro = h('div', 'cal-readout');
  const lat = readout('Latency', latFig);
  lat.append(h('span', 'lbl-ss', 'ms'));
  ro.append(readout('Keys', hitsFig), lat);
  const msg = h('p', 'cal-msg', 'Listen: four clicks to count in, then play any key on each of the next eight.');
  msg.setAttribute('aria-live', 'polite');
  // Every key's gap, in order: the marks above, as figures.
  const list = h('div', 'cal-gaps');
  run.append(pads, axis, list, ro, msg);
  box.append(run);
  const pos = (ms: number) => `${((Math.max(-CAL_WINDOW, Math.min(CAL_WINDOW, ms)) + CAL_WINDOW) / (2 * CAL_WINDOW)) * 100}%`;
  const fmt = (ms: number) => `${ms >= 0 ? '+' : '−'}${String(Math.abs(Math.round(ms))).padStart(3, '0')}`;

  const gaps: number[] = [];
  const off = app.bus.on((e) => {
    if (!e.on) return;
    const near = clickTimes.reduce((a, t) => (Math.abs(t - e.time) < Math.abs(a - e.time) ? t : a), Infinity);
    if (Math.abs(near - e.time) >= CAL_WINDOW) return;
    const gap = e.time - near;
    gaps.push(gap);
    setDm(hitsFig, `${Math.min(gaps.length, 8)}/8`);
    // A mark on the line (keys bunch up, so no label there), and the figure in the list below.
    const mark = h('span', 'cal-hit');
    mark.style.left = pos(gap);
    mark.title = `${fmt(gap)} ms`;
    axis.append(mark);
    const fig = h('span', 'cal-gap');
    fig.append(h('span', 'cal-gap-n', String(gaps.length)), document.createTextNode(fmt(gap)));
    list.append(fig);
    padEls[4 + clickTimes.indexOf(near)]?.classList.add('hit');
  });

  // The pads follow the clicks: the current one flashes, the past ones stay dimly lit.
  let raf = 0;
  let lastIdx = -1;
  const frame = () => {
    const now = performance.now();
    const idx = Math.floor((now - (t0 - 4 * spb)) / spb);
    const flash = (now - (t0 - 4 * spb)) % spb < 140;
    if (idx !== lastIdx && idx >= 0 && idx < padEls.length) {
      padEls[lastIdx]?.classList.remove('now');
      padEls[idx].classList.add('now', 'past');
      lastIdx = idx;
    }
    padEls[lastIdx]?.classList.toggle('flash', flash);
    if (idx < padEls.length + 1) raf = requestAnimationFrame(frame);
    else padEls[lastIdx]?.classList.remove('now', 'flash');
  };
  raf = requestAnimationFrame(frame);

  const timer = window.setTimeout(() => {
    off();
    cancelAnimationFrame(raf);
    padEls.forEach((p) => p.classList.remove('now', 'flash'));
    if (gaps.length < 5) {
      msg.textContent = 'Not enough keys caught. If you can’t hear the clicks, use “Test the sound”.';
      done(null);
      return;
    }
    const s = [...gaps].sort((a, b) => a - b);
    const med = s[s.length >> 1];
    setDm(latFig, fmt(med));
    const m = h('span', 'cal-median');
    m.style.left = pos(med);
    axis.append(m);
    msg.textContent = `Measured latency: ${Math.round(med)} ms. It is taken off every key before your rhythm is judged.`;
    done(med);
  }, t0 + 8 * spb + 600 - performance.now());
  return () => {
    window.clearTimeout(timer);
    cancelAnimationFrame(raf);
    off();
  };
}
