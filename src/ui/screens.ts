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
import { mountPlayer, nameOf } from './player';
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

function sparkline(values: number[]): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 100 28');
  svg.setAttribute('class', 'spark');
  svg.setAttribute('aria-hidden', 'true');
  const vs = values.slice(-12);
  if (vs.length > 1) {
    const pts = vs.map((v, i) => `${(i / (vs.length - 1)) * 100},${26 - v * 24}`).join(' ');
    const pl = document.createElementNS(ns, 'polyline');
    pl.setAttribute('points', pts);
    svg.append(pl);
  }
  return svg;
}

export function renderProgress(root: HTMLElement, app: App): () => void {
  const p = app.progress;
  const view = h('div', 'subpage');
  view.append(topBar(app, 'Progress', () => app.go('#/')));
  const page = h('div', 'page');
  page.append(h('h1', 'title', 'Progress'), h('p', 'sub', 'The traces your playing has left: days, notes, lessons and pieces.'));

  const s = streak(p);
  const totals = h('div', 'stats');
  const sessions = Object.values(p.lessons).reduce((a, r) => a + r.sessions.length, 0) + Object.values(p.pieces).reduce((a, r) => a + r.sessions.length, 0);
  for (const [v, l] of [
    [`${s}`, `day${s === 1 ? '' : 's'} in a row`],
    [`${p.days.length}`, `day${p.days.length === 1 ? '' : 's'} of practice`],
    [`${sessions}`, 'runs scored']
  ]) {
    const el = h('div', 'stat');
    el.append(h('div', 'v', v), h('div', 'l', l));
    totals.append(el);
  }
  page.append(totals);

  const weak = weakNotesLine(app);
  if (weak) page.append(h('h2', 'sect', 'Notes to work on'), h('p', 'weak', weak));

  // Last 28 days.
  page.append(h('h2', 'sect', 'Last 4 weeks'));
  const cal = h('div', 'cal');
  const set = new Set(p.days);
  for (let i = 27; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const c = h('span', `day${set.has(key) ? ' on' : ''}${i === 0 ? ' today' : ''}`);
    c.title = key.split('-').reverse().join('/');
    cal.append(c);
  }
  page.append(cal);

  // Note map on a keyboard.
  page.append(h('h2', 'sect', 'Your notes'), h('p', 'hint', 'Green: read without hesitating. Orange, red: needs work. Grey: not seen yet.'));
  const kb = h('div', 'notemap');
  for (let m = 36; m <= 84; m++) {
    if ([1, 3, 6, 8, 10].includes(m % 12)) continue;
    const st = p.notes[m];
    const k = h('span', 'nm-key');
    if (st && st.attempts > 0) {
      const d = Math.max(0, Math.min(1, st.difficulty));
      k.style.setProperty('--hue', String(Math.round(130 - 130 * d)));
      k.classList.add('seen');
      k.title = `${nameOf(m)}: ${percent(st.clean / st.attempts)} right (${st.attempts} times)`;
    } else k.title = nameOf(m);
    if (m % 12 === 0) k.append(h('span', 'nm-label', m === 60 ? 'C4' : `C${m / 12 - 1}`));
    kb.append(k);
  }
  page.append(kb);

  // Lessons.
  page.append(h('h2', 'sect', 'Lessons'));
  const ll = h('ul', 'prog-list');
  for (const l of LESSONS) {
    const r = p.lessons[l.id];
    const li = h('li');
    const label = r?.mastered ? 'mastered' : r?.acquired ? 'passed (test)' : r?.sessions.length ? `${validatedDays(r)} / 2 days` : '—';
    li.append(h('span', 'pl-t', `${l.number}. ${l.title}`), sparkline(r?.sessions.map((x) => x.accuracy) ?? []), h('span', 'pl-s', label));
    ll.append(li);
  }
  page.append(ll);

  // Confusions.
  const conf = Object.entries(p.confusions).sort((a, b) => b[1] - a[1]).slice(0, 6);
  if (conf.length) {
    page.append(h('h2', 'sect', 'Frequent mix-ups'));
    const ul = h('ul', 'conf');
    for (const [k, n] of conf) {
      const [e, pl] = k.split('>').map(Number);
      ul.append(h('li', undefined, `${nameOf(pl)} played instead of ${nameOf(e)}${Number(pl) % 12 === Number(e) % 12 ? ' (octave)' : ''} · ${n}×`));
    }
    page.append(ul);
  }

  // Pieces.
  page.append(h('h2', 'sect', 'Pieces'));
  const pl = h('ul', 'prog-list');
  for (const pc of PIECES) {
    const r = p.pieces[pc.id];
    const st = r?.stage ?? 0;
    const li = h('li');
    li.append(
      h('span', 'pl-t', pc.title),
      h('span', 'pl-s', st >= PIECE_STAGES.length ? `learnt · ${r?.reviews ?? 0} review${(r?.reviews ?? 0) === 1 ? '' : 's'}` : st ? `stage ${st + 1}/${PIECE_STAGES.length}` : '—')
    );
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
  const page = h('div', 'page');
  page.append(h('h1', 'title', 'Settings'));
  let stopCal: (() => void) | null = null;

  // Theme.
  page.append(h('h2', 'sect', 'Theme'));
  const seg = h('div', 'seg');
  const choices: [ThemeChoice, string][] = [['dark', 'Phosphor'], ['light', 'Print'], ['auto', 'Auto']];
  const drawSeg = () => {
    seg.innerHTML = '';
    for (const [v, l] of choices) {
      const b = button(l, `btn${app.settings.theme === v ? ' on' : ''}`, () => {
        app.setSettings({ ...app.settings, theme: v });
        drawSeg();
      });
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
  page.append(latText, h('p', 'hint', 'Check the sound first. To calibrate: 4 lead-in clicks, then play any key on the piano together with each of the next 8 clicks.'), btns, soundMsg, calBox);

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

/** Clicks at 80 bpm; the median gap between click and key is the latency. */
function calibrate(app: App, box: HTMLElement, done: (ms: number | null) => void): () => void {
  // One shared audio context: iOS limits how many a page may open.
  const metro = app.metronome;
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
  const gaps: number[] = [];
  box.textContent = 'Listen… play on each click after the first 4.';
  const off = app.bus.on((e) => {
    if (!e.on) return;
    const near = clickTimes.reduce((a, t) => (Math.abs(t - e.time) < Math.abs(a - e.time) ? t : a), Infinity);
    if (Math.abs(near - e.time) < 350) gaps.push(e.time - near);
    box.textContent = `${gaps.length} / 8`;
  });
  const timer = window.setTimeout(() => {
    off();
    if (gaps.length < 5) {
      box.textContent = 'Not enough notes caught. If you can’t hear the clicks, use “Test the sound”.';
      done(null);
      return;
    }
    const s = [...gaps].sort((a, b) => a - b);
    const med = s[s.length >> 1];
    box.textContent = `Measured latency: ${Math.round(med)} ms.`;
    done(med);
  }, t0 + 8 * spb + 600 - performance.now());
  return () => {
    window.clearTimeout(timer);
    off();
  };
}
