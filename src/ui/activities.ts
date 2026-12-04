/**
 * Every kind of practice, ready to play: a lesson exercise, a stage of a piece,
 * the reading warm-up, sight-reading. Each records progress and shows results.
 */
import { blockPasses, flashLesson, lessonDone, passes, sightReadingLesson } from '../curriculum/coach';
import { generateExercise } from '../curriculum/generate';
import { LESSONS, MASTERY, type Lesson, type TouchReq } from '../curriculum/lessons';
import { excerptScore, loopRange, PIECE_STAGES, pieceScore, weakBars, type Piece } from '../curriculum/pieces';
import { buildSteps } from '../exercise/wait';
import type { Score } from '../core/model';
import { analyzeDrill, BPM_STEP, DRILL_PASS, drillPasses, drillScore, type Drill } from '../curriculum/technique';
import { recordDrill, recordLesson, recordPiece, recordPractice, setPieceWeak, validatedDays, weaknessMap } from '../progress/store';
import type { App } from './app';
import { percent, resultCard, seconds, type CardAction, type StatLine } from './dom';
import { mountPlayer, nameOf, type Outcome } from './player';

export interface Hooks {
  onExit: () => void;
  /** In a guided session: what comes next. */
  next?: { label: string; go: () => void };
  /** Outside a session: run the same activity again. */
  again?: () => void;
}

const seed = () => Math.floor(Math.random() * 1e9);

function confusionItems(o: Outcome): string[] {
  return o.metrics.confusions.slice(0, 3).map(([e, p, n]) => {
    const what = p % 12 === e % 12 ? `${nameOf(e)} played an octave too ${p > e ? 'high' : 'low'}` : `${nameOf(p)} played instead of ${nameOf(e)}`;
    return `${what}${n > 1 ? ` (${n}×)` : ''}`;
  });
}

/** What the piano's key releases and velocities say, as result lines. */
function touchStats(o: Outcome, req?: TouchReq): StatLine[] {
  const t = o.touch;
  const lines: StatLine[] = [];
  if (t.held !== undefined) lines.push({ value: percent(t.held), label: `notes held to the end (goal ${percent(MASTERY.rhythm.held)})`, ok: t.held >= MASTERY.rhythm.held });
  if (t.contrast !== undefined) {
    const ok = req?.contrast !== undefined ? t.contrast >= req.contrast && (t.dynAccuracy ?? 0) >= MASTERY.dynamics.accuracy : undefined;
    lines.push({
      value: `${t.contrast >= 0 ? '+' : ''}${Math.round(t.contrast)}`,
      label: `forte − piano gap (${Math.round(t.forte!)} vs ${Math.round(t.piano!)})${req?.contrast !== undefined ? `, goal +${req.contrast} and ${percent(MASTERY.dynamics.accuracy)} of notes on the right side (${percent(t.dynAccuracy ?? 0)})` : ''}`,
      ok
    });
  }
  if (t.balance !== undefined) {
    lines.push({
      value: `${t.balance >= 0 ? '+' : ''}${Math.round(t.balance)}`,
      label: `melody above the accompaniment${req?.balance !== undefined ? ` (goal +${req.balance})` : ''}`,
      ok: req?.balance !== undefined ? t.balance >= req.balance : undefined
    });
  }
  return lines;
}

/** Advice drawn from the touch: one line each, only when it's worth saying. */
function touchNotes(o: Outcome): string[] {
  const t = o.touch;
  const out: string[] = [];
  if (t.held !== undefined && t.held < MASTERY.rhythm.held && t.shortAt.length) {
    const bars = [...new Set(t.shortAt.map((b) => Math.floor(b / 4) + 1))].slice(0, 4);
    out.push(`Notes let go too early (bar${bars.length > 1 ? 's' : ''} ${bars.join(', ')}): keep the key down until the next beat, above all on half and whole notes.`);
  }
  if (t.longAt.length >= 2) {
    const bars = [...new Set(t.longAt.map((b) => Math.floor(b / 4) + 1))].slice(0, 4);
    out.push(`Notes held too long (bar${bars.length > 1 ? 's' : ''} ${bars.join(', ')}): they spill into the next one. Let go of the key as you play the following note.`);
  }
  if (t.legato !== undefined) {
    if (t.legato < 0.7) out.push(`Legato: ${percent(t.legato)} of the joins without a gap. Let go of a key at the exact moment you press the next.`);
    else if (t.legato >= 0.9) out.push(`Legato: ${percent(t.legato)} of the joins without a gap, well connected.`);
  }
  if (t.spread !== undefined && o.felt) {
    if (t.spread > 14) out.push(`Uneven touch (average spread ±${Math.round(t.spread)} out of 127): aim for an even sound from note to note.`);
    else if (t.spread <= 8) out.push(`Even touch: ±${Math.round(t.spread)} out of 127.`);
  }
  if (t.balance !== undefined && t.balance < 0) out.push('The accompaniment covers the melody: lighten the accompanying hand.');
  return out;
}

function statsFor(o: Outcome, targetBpm?: number, req?: TouchReq): StatLine[] {
  if (o.metrics.mode === 'wait') {
    return [
      { value: percent(o.metrics.accuracy), label: `right first time (goal ${percent(MASTERY.wait.accuracy)})`, ok: o.metrics.accuracy >= MASTERY.wait.accuracy },
      { value: seconds(o.metrics.medianReactionMs ?? 0), label: `per note, without hesitating (goal < ${seconds(MASTERY.wait.medianReactionMs)})`, ok: (o.metrics.medianReactionMs ?? 0) <= MASTERY.wait.medianReactionMs },
      ...touchStats(o, req)
    ];
  }
  const r = o.rhythm!;
  const lines: StatLine[] = [
    { value: percent(r.accuracy), label: `notes right and on time (goal ${percent(MASTERY.rhythm.accuracy)})`, ok: r.accuracy >= MASTERY.rhythm.accuracy },
    { value: `${Math.round(r.timingMs)} ms`, label: `off the beat, median (goal < ${MASTERY.rhythm.timingMs} ms)`, ok: r.timingMs <= MASTERY.rhythm.timingMs }
  ];
  if (targetBpm) lines.push({ value: `${o.metrics.tempo} bpm`, label: `tempo (goal ${targetBpm})`, ok: (o.metrics.tempo ?? 0) >= targetBpm });
  return [...lines, ...touchStats(o, req)];
}

function rhythmNotes(o: Outcome): string[] {
  const r = o.rhythm;
  if (!r || r.hits < 4) return [];
  const out: string[] = [];
  if (r.biasMs < -40) out.push('You tend to rush: listen for the click and wait for it.');
  else if (r.biasMs > 40) out.push('You tend to play late: read a little further ahead.');
  if (r.missed > 0) out.push(`${r.missed} note${r.missed > 1 ? 's' : ''} not played. In sight-reading, you keep going even after a mistake.`);
  return out;
}

function actions(hooks: Hooks, again: () => void, extra: CardAction[] = []): CardAction[] {
  if (hooks.next) return [{ label: hooks.next.label, primary: true, onClick: hooks.next.go }, { label: 'Again', onClick: again }];
  return [...extra, { label: 'New run', primary: extra.length === 0, onClick: hooks.again ?? again }, { label: 'Back', onClick: hooks.onExit }];
}

const RELAX = 'Keep your shoulders low and your wrists loose.';

export function playLesson(root: HTMLElement, app: App, lesson: Lesson, hooks: Hooks, review = false): () => void {
  const score = generateExercise(lesson, { seed: seed(), weakness: weaknessMap(app.progress) });
  const touchRule = [
    lesson.mode === 'rhythm' ? `${percent(MASTERY.rhythm.held)} of notes held to the end` : '',
    lesson.touch?.contrast !== undefined ? `forte at least ${lesson.touch.contrast} louder than piano` : '',
    lesson.touch?.balance !== undefined ? `melody at least ${lesson.touch.balance} above the accompaniment` : ''
  ].filter(Boolean);
  const criteria =
    (lesson.mode === 'wait'
      ? `Lesson passed with ${percent(MASTERY.wait.accuracy)} of notes right first time and under ${seconds(MASTERY.wait.medianReactionMs)} per note`
      : `Lesson passed with ${percent(MASTERY.rhythm.accuracy)} of notes right and on time (within ${MASTERY.rhythm.timingMs} ms) at ${lesson.bpm} bpm`) +
    (touchRule.length ? `, ${touchRule.join(', ')}` : '') +
    `, on ${MASTERY.days} different days.` +
    (lesson.touch ? ' Dynamics are measured with the piano connected over MIDI.' : '') +
    (lesson.mask ? ` A ${lesson.mask}-beat curtain is required.` : '');
  const melodyStaff = lesson.accomp ? (lesson.accomp.melody === 'rh' ? 0 : 1) : undefined;
  let cleanup = () => undefined as void;
  const again = () => {
    cleanup();
    cleanup = playLesson(root, app, lesson, hooks, review);
  };
  cleanup = mountPlayer(root, app, {
    title: `${review ? 'Review · ' : ''}Lesson ${lesson.number}`,
    score,
    mode: lesson.mode,
    bpm: lesson.bpm,
    targetBpm: lesson.bpm,
    melodyStaff,
    mask: lesson.mask,
    intro: { heading: lesson.title, paragraphs: review ? [lesson.goal] : [lesson.goal, ...lesson.theory], setup: lesson.setup, criteria },
    onExit: hooks.onExit,
    onFinish: (o, show) => {
      const ok = passes(lesson.mode, o.metrics, lesson.bpm, lesson.touch);
      const rec = recordLesson(app.progress, lesson.id, o.metrics, ok, MASTERY.days);
      app.setProgress(rec.progress);
      const days = validatedDays(rec.progress.lessons[lesson.id]);
      const notes: string[] = [];
      if (o.metrics.assisted) notes.push('Note names shown: this run doesn’t count towards passing.');
      if (!rec.progress.lessons[lesson.id].mastered) {
        notes.push(`Days passed: ${days} / ${MASTERY.days}.${ok && days < MASTERY.days ? ' Come back tomorrow: sleep fixes what you learnt.' : ''}`);
      }
      notes.push(...rhythmNotes(o), ...touchNotes(o));
      if (lesson.touch && !o.felt) notes.push('Without a MIDI piano, dynamics can’t be measured: run not passed.');
      if (!ok) notes.push(RELAX);
      show(
        resultCard({
          title: ok ? 'Run passed.' : 'Run finished.',
          celebrate: rec.newlyMastered ? `Lesson ${lesson.number} mastered.` : undefined,
          stats: statsFor(o, lesson.bpm, lesson.touch),
          notes,
          list: { heading: 'Your mix-ups', items: confusionItems(o) },
          actions: actions(hooks, again)
        })
      );
    }
  });
  return () => cleanup();
}

export function playFlash(root: HTMLElement, app: App, hooks: Hooks): () => void {
  const lesson = flashLesson(app.progress);
  const score = generateExercise(lesson, { seed: seed(), weakness: weaknessMap(app.progress), noHome: true });
  let cleanup = () => undefined as void;
  const again = () => {
    cleanup();
    cleanup = playFlash(root, app, hooks);
  };
  cleanup = mountPlayer(root, app, {
    title: 'Warm-up',
    score,
    mode: 'wait',
    intro: { heading: lesson.title, paragraphs: [lesson.goal, 'The notes you miss most come back more often.'] },
    onExit: hooks.onExit,
    onFinish: (o, show) => {
      app.setProgress(recordPractice(app.progress, o.metrics));
      show(resultCard({ title: 'Warm-up done', stats: statsFor(o), list: { heading: 'Your mix-ups', items: confusionItems(o) }, actions: actions(hooks, again) }));
    }
  });
  return () => cleanup();
}

export function playSight(root: HTMLElement, app: App, hooks: Hooks): () => void {
  const lesson = sightReadingLesson(app.progress);
  // Once reading ahead has been learnt, sight-reading keeps a one-beat curtain.
  const ahead = LESSONS.find((l) => l.id === 'lire-en-avance');
  const mask = ahead && lessonDone(app.progress, ahead) ? 1 : 0;
  const score = generateExercise(lesson, { seed: seed(), weakness: weaknessMap(app.progress), bars: 8 });
  let cleanup = () => undefined as void;
  const again = () => {
    cleanup();
    cleanup = playSight(root, app, hooks);
  };
  cleanup = mountPlayer(root, app, {
    title: 'Sight-reading',
    score,
    mode: 'rhythm',
    bpm: lesson.bpm,
    mask,
    intro: { heading: 'Sight-reading', paragraphs: [lesson.goal, ...lesson.theory, ...(mask ? ['A one-beat curtain makes you read ahead.'] : [])] },
    onExit: hooks.onExit,
    onFinish: (o, show) => {
      app.setProgress(recordPractice(app.progress, o.metrics));
      show(
        resultCard({
          title: 'Reading done',
          stats: statsFor(o),
          notes: ['A new page every time: in sight-reading you don’t repeat, you move on.', ...rhythmNotes(o)],
          list: { heading: 'Your mix-ups', items: confusionItems(o) },
          actions: actions(hooks, again)
        })
      );
    }
  });
  return () => cleanup();
}

export function playPieceStage(root: HTMLElement, app: App, piece: Piece, stageIndex: number, hooks: Hooks, review = false): () => void {
  const stage = PIECE_STAGES[stageIndex];
  const score = pieceScore(piece, stage.hands);
  const target = stage.tempo ? Math.round(piece.bpm * stage.tempo) : undefined;
  const criteria =
    stage.mode === 'wait'
      ? `Stage passed with ${percent(MASTERY.wait.accuracy)} of notes right first time and under ${seconds(MASTERY.wait.medianReactionMs)} per note.`
      : `Stage passed with ${percent(MASTERY.rhythm.accuracy)} of notes right and on time, at ${target} bpm or more, ${percent(MASTERY.rhythm.held)} of notes held to the end.`;
  let cleanup = () => undefined as void;
  const again = () => {
    cleanup();
    cleanup = playPieceStage(root, app, piece, stageIndex, hooks, review);
  };
  cleanup = mountPlayer(root, app, {
    title: `${review ? 'Review · ' : ''}${piece.title}`,
    score,
    mode: stage.mode,
    bpm: target,
    targetBpm: target,
    melodyStaff: 0,
    intro: {
      heading: review ? `Review · ${piece.title}` : stage.label,
      paragraphs: review
        ? ['Play the whole piece again, at tempo. Spaced reviews fix the piece for good.']
        : stageIndex === 0
          ? [`${piece.title} (${piece.origin}).`, ...piece.tips]
          : [stage.mode === 'wait' ? 'No tempo: aim for the right notes and the right fingering.' : 'With the metronome, without stopping. If it snags, go back to the previous stage.'],
      setup: piece.setup,
      criteria
    },
    onExit: hooks.onExit,
    onFinish: (o, show) => {
      const ok = passes(stage.mode, o.metrics, target);
      const rec = recordPiece(app.progress, piece.id, stageIndex, stage.id, PIECE_STAGES.length, o.metrics, ok);
      // Where it stumbled: kept for a loop on those bars, forgotten once the stage passes.
      const range = ok ? null : loopRange(score, weakBars(score, errorBeats(score, o)));
      app.setProgress(setPieceWeak(rec.progress, piece.id, range ? { stage: stageIndex, bars: range } : null));
      rec.progress = app.progress;
      const r = rec.progress.pieces[piece.id];
      const notes: string[] = [];
      if (o.metrics.assisted) notes.push('Note names shown: not counted.');
      if (review) notes.push(ok ? `Next review in ${r.interval} day${(r.interval ?? 1) > 1 ? 's' : ''}.` : 'Again tomorrow.');
      else if (rec.advanced && !rec.learnt) notes.push(`Next stage: ${PIECE_STAGES[r.stage].label}.`);
      notes.push(...rhythmNotes(o), ...touchNotes(o));
      if (!ok) notes.push(RELAX);
      const extra: CardAction[] =
        !hooks.next && rec.advanced && !rec.learnt
          ? [{ label: 'Next stage', primary: true, onClick: () => { cleanup(); cleanup = playPieceStage(root, app, piece, r.stage, hooks); } }]
          : [];
      if (range && !review) {
        const [a, b] = range.map((i) => score.measures[i].label ?? score.measures[i].number);
        notes.push(`It snags mostly in bars ${a} to ${b}: loop them, then go back to the whole piece.`);
        extra.unshift({
          label: `Loop bars ${a}–${b}`,
          primary: !hooks.next,
          onClick: () => {
            cleanup();
            cleanup = playLoop(root, app, piece, stageIndex, range, { ...hooks, next: undefined, onExit: () => { cleanup(); cleanup = playPieceStage(root, app, piece, stageIndex, hooks, review); } });
          }
        });
      }
      show(
        resultCard({
          title: ok ? 'Stage passed.' : 'Not yet.',
          celebrate: rec.learnt ? `${piece.title} is learnt. Review tomorrow, then further and further apart.` : undefined,
          stats: statsFor(o, target),
          notes,
          list: { heading: 'Your mix-ups', items: confusionItems(o) },
          actions: actions(hooks, again, extra)
        })
      );
    }
  });
  return () => cleanup();
}

/** One technique drill, at its own tempo, which rises after each clean run. */
export function playDrill(root: HTMLElement, app: App, drill: Drill, hooks: Hooks): () => void {
  const { score, crossings } = drillScore(drill);
  const rec = app.progress.technique[drill.id];
  const bpm = rec?.bpm ?? drill.startBpm;
  let cleanup = () => undefined as void;
  const again = () => {
    cleanup();
    cleanup = playDrill(root, app, drill, hooks);
  };
  const criteria =
    `Clean run: ${percent(DRILL_PASS.accuracy)} of notes right, steady within ±${DRILL_PASS.steadinessMs} ms` +
    (drill.chords ? `, chord notes together within ${DRILL_PASS.chordSpreadMs} ms` : `, ${percent(DRILL_PASS.legato)} of joins legato`) +
    (drill.rh && drill.lh ? `, hands together within ${DRILL_PASS.chordSpreadMs} ms` : '') +
    `. Each clean run raises the tempo by ${BPM_STEP} bpm, up to ${drill.goalBpm}.`;
  cleanup = mountPlayer(root, app, {
    title: `Technique · ${drill.title}`,
    score,
    mode: 'rhythm',
    pendulum: true,
    bpm,
    targetBpm: bpm,
    intro: { heading: drill.title, paragraphs: [drill.desc, ...drill.tips], setup: drill.setup, criteria },
    onExit: hooks.onExit,
    onFinish: (o, show) => {
      const a = analyzeDrill(o.targets ?? [], crossings);
      const played = o.metrics.tempo ?? bpm;
      const clean = drillPasses(drill, { accuracy: o.metrics.accuracy, assisted: o.metrics.assisted, legato: o.touch.legato }, a);
      const r = recordDrill(app.progress, drill.id, o.metrics, clean, played, drill.startBpm, drill.goalBpm, BPM_STEP);
      app.setProgress(r.progress);
      const stats: StatLine[] = [
        { value: percent(o.metrics.accuracy), label: `notes right and on time (goal ${percent(DRILL_PASS.accuracy)})`, ok: o.metrics.accuracy >= DRILL_PASS.accuracy }
      ];
      if (a.steadiness !== undefined) stats.push({ value: `±${Math.round(a.steadiness)} ms`, label: `rhythm steadiness (goal ±${DRILL_PASS.steadinessMs} ms)`, ok: a.steadiness <= DRILL_PASS.steadinessMs });
      if (!drill.chords && o.touch.legato !== undefined) stats.push({ value: percent(o.touch.legato), label: `legato joins (goal ${percent(DRILL_PASS.legato)})`, ok: o.touch.legato >= DRILL_PASS.legato });
      if (a.chordSpreadMs !== undefined && (drill.chords || (drill.rh && drill.lh))) {
        stats.push({ value: `${Math.round(a.chordSpreadMs)} ms`, label: `${drill.chords ? 'between the notes of a chord' : 'between the two hands'} (goal < ${DRILL_PASS.chordSpreadMs} ms)`, ok: a.chordSpreadMs <= DRILL_PASS.chordSpreadMs });
      }
      if (o.touch.spread !== undefined && o.felt) stats.push({ value: `±${Math.round(o.touch.spread)}`, label: 'touch evenness (out of 127)' });
      stats.push({ value: `${played} bpm`, label: `tempo (final goal ${drill.goalBpm})`, ok: played >= drill.goalBpm });

      const notes: string[] = [];
      if (r.raisedTo) notes.push(`Clean run: next try at ${r.raisedTo} bpm.`);
      else if (clean) notes.push(played >= drill.goalBpm ? 'Final tempo held cleanly.' : `Clean, but below the set tempo (${bpm} bpm): the tempo doesn’t go up.`);
      else notes.push(`Not clean yet: staying at ${r.progress.technique[drill.id].bpm} bpm. Slow and even beats fast and shaky.`);
      if (a.crossingLagMs !== undefined && Math.abs(a.crossingLagMs) > 25) {
        notes.push(a.crossingLagMs > 0
          ? `Thumb crossings ${Math.round(a.crossingLagMs)} ms late on average: get the thumb ready earlier, it must be over its key before it’s needed.`
          : `Thumb crossings ${Math.round(-a.crossingLagMs)} ms early: you rush the crossing, keep the pulse.`);
      }
      if (a.crossingAccent !== undefined && a.crossingAccent > 10) notes.push(`The thumb thumps as it crosses (+${Math.round(a.crossingAccent)} velocity): lighten it, it must sound no louder than the other fingers.`);
      notes.push(...touchNotes(o));
      show(
        resultCard({
          title: clean ? 'Clean run.' : 'Not quite.',
          celebrate: r.reachedNow ? `Final tempo reached: ${drill.goalBpm} bpm.` : undefined,
          stats,
          notes,
          list: { heading: 'Your mix-ups', items: confusionItems(o) },
          actions: actions(hooks, again)
        })
      );
    }
  });
  return () => cleanup();
}

/** Beats where something went wrong in a run: wrong keys, hesitations, missed or late notes, notes let go early. */
export function errorBeats(score: Score, o: Outcome): number[] {
  if (o.wait) {
    const steps = buildSteps(score);
    return o.wait.results.flatMap((r, i) => (r.wrong.length || r.hinted || r.reactionMs > 2500 ? [steps[i].beat] : []));
  }
  const timing = (o.targets ?? []).filter((t) => t.grade === 'miss' || t.grade === 'good').map((t) => t.beat);
  return [...timing, ...o.touch.shortAt];
}

/** Loop passes needed: three clean ones in a row, the last at full tempo. */
export const LOOP_CLEAN = 3;

/**
 * A few bars of a piece, again and again. In rhythm stages the loop starts at
 * 70 % of the stage tempo and rises 10 % after each clean pass.
 */
export function playLoop(
  root: HTMLElement,
  app: App,
  piece: Piece,
  stageIndex: number,
  range: [number, number],
  hooks: Hooks,
  state = { streak: 0, bpm: 0 }
): () => void {
  const stage = PIECE_STAGES[stageIndex];
  const full = pieceScore(piece, stage.hands);
  const score = excerptScore(full, range[0], range[1]);
  const target = Math.round(piece.bpm * (stage.tempo ?? 1));
  if (!state.bpm) state.bpm = Math.round(target * 0.7);
  const [a, b] = range.map((i) => full.measures[i].label ?? full.measures[i].number);
  let cleanup = () => undefined as void;
  const again = () => {
    cleanup();
    cleanup = playLoop(root, app, piece, stageIndex, range, hooks, state);
  };
  cleanup = mountPlayer(root, app, {
    title: `${piece.title} · loop ${a}–${b}`,
    score,
    mode: stage.mode,
    bpm: state.bpm,
    targetBpm: stage.mode === 'rhythm' ? state.bpm : undefined,
    intro: {
      heading: `Loop · bars ${a} to ${b}`,
      paragraphs: [
        'The bars that snagged, and their neighbour to practise the join.',
        stage.mode === 'rhythm'
          ? `Starting slower (${state.bpm} bpm); each clean pass speeds up by 10%, up to ${target} bpm.`
          : 'No tempo: aim to be right first time, without hesitating.',
        `You need ${LOOP_CLEAN} clean passes in a row${stage.mode === 'rhythm' ? ', the last one at tempo' : ''}.`
      ],
      setup: piece.setup
    },
    onExit: hooks.onExit,
    onFinish: (o, show) => {
      app.setProgress(recordPractice(app.progress, o.metrics));
      const clean = passes(stage.mode, o.metrics, stage.mode === 'rhythm' ? state.bpm : undefined);
      const played = o.metrics.tempo ?? state.bpm;
      if (clean) state.streak++;
      else state.streak = 0;
      const atTempo = stage.mode === 'wait' || played >= target;
      const done = clean && state.streak >= LOOP_CLEAN && atTempo;
      if (clean && stage.mode === 'rhythm') state.bpm = Math.min(target, Math.max(state.bpm, played) + Math.round(target * 0.1));
      if (done) app.setProgress(setPieceWeak(app.progress, piece.id, null));
      const notes = [
        done
          ? 'These bars work now. Play the whole piece again: they must hold up in context.'
          : clean
            ? `Clean (${state.streak} / ${LOOP_CLEAN} in a row).${stage.mode === 'rhythm' ? ` Next pass at ${state.bpm} bpm.` : ''}`
            : 'Not clean yet: again at the same tempo. Slow down if needed.',
        ...rhythmNotes(o),
        ...touchNotes(o)
      ];
      show(
        resultCard({
          title: done ? 'Loop done.' : clean ? 'Clean pass.' : 'Once more.',
          stats: statsFor(o, stage.mode === 'rhythm' ? target : undefined),
          notes,
          list: { heading: 'Your mix-ups', items: confusionItems(o) },
          actions: done
            ? [{ label: 'Play the whole piece', primary: true, onClick: hooks.onExit }, ...(hooks.next ? [{ label: hooks.next.label, onClick: hooks.next.go }] : [])]
            : [{ label: 'Again', primary: true, onClick: again }, ...(hooks.next ? [{ label: hooks.next.label, onClick: hooks.next.go }] : []), { label: 'Stop looping', onClick: hooks.onExit }]
        })
      );
    }
  });
  return () => cleanup();
}

export { blockPasses };
