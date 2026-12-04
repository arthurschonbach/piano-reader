/**
 * The technique page: every drill as a row of a rack, with its tempo meter.
 * Each cell of the meter is one clean run: the tempo rises by BPM_STEP after
 * each, from the starting tempo to the goal, never before.
 */
import { availableDrills, drillOfTheDay } from '../curriculum/coach';
import { lessonById } from '../curriculum/lessons';
import { BPM_STEP, DRILLS, type Drill } from '../curriculum/technique';
import type { App } from './app';
import { button, h, topBar } from './dom';
import { arrowNav, dm, pad2, readout } from './kit';

/** The tempo as a segmented meter: lit up to the current tempo, the best clean run marked. */
function bpmMeter(d: Drill, bpm: number, best: number, reached: boolean): HTMLElement {
  const cells = Math.max(1, Math.ceil((d.goalBpm - d.startBpm) / BPM_STEP));
  const meter = h('span', `bpm-meter${reached ? ' reached' : ''}`);
  meter.setAttribute('role', 'meter');
  meter.setAttribute('aria-valuemin', String(d.startBpm));
  meter.setAttribute('aria-valuemax', String(d.goalBpm));
  meter.setAttribute('aria-valuenow', String(bpm));
  meter.setAttribute('aria-label', `Tempo ${bpm} of ${d.goalBpm} bpm`);
  const lit = reached ? cells : Math.max(0, Math.min(cells, Math.floor((bpm - d.startBpm) / BPM_STEP)));
  const bestCell = best ? Math.min(cells, Math.floor((best - d.startBpm) / BPM_STEP)) : -1;
  for (let i = 0; i < cells; i++) {
    const c = h('i', i < lit ? 'on' : i === lit && !reached ? 'now' : undefined);
    if (i === bestCell - 1 && bestCell > lit) c.classList.add('best');
    meter.append(c);
  }
  return meter;
}

function drillRow(app: App, d: Drill, n: number, today: Drill | null, open: boolean): HTMLElement {
  const rec = app.progress.technique[d.id];
  const reached = !!rec?.reached;
  const li = h('li', `piece drill${reached ? ' learnt' : ''}${d === today ? ' current' : ''}`);
  const row = button('', 'drill-row', () => app.go(`#/technique/${d.id}`));
  const bpm = rec?.bpm ?? d.startBpm;
  const title = h('span', 'drill-title');
  title.append(h('span', 't', d.title), h('span', 'd', d.desc));

  const tempo = h('span', 'drill-tempo');
  tempo.append(dm(String(bpm).padStart(3, '0'), reached ? 'ink' : ''), h('span', 'drill-arrow', '→'), dm(String(d.goalBpm).padStart(3, '0'), 'ink goal'));

  let state = '';
  let tone = '';
  if (reached) [state, tone] = ['Goal reached', 'done'];
  else if (d === today) [state, tone] = ['Today', 'next'];
  else if (!open && d.after) state = `After lesson ${lessonById(d.after)?.number ?? '?'}`;
  else if (rec?.sessions.length) state = `Best ${rec.best || '—'}`;
  const meta = h('span', 'drill-meta');
  meta.append(bpmMeter(d, bpm, rec?.best ?? 0, reached), h('span', `drill-state ${tone}`, state));

  row.append(dm(pad2(n), 'ink lib-n'), title, tempo, meta);
  row.setAttribute('aria-label', `${d.title}: ${bpm} of ${d.goalBpm} bpm${state ? `, ${state.toLowerCase()}` : ''}`);
  li.append(row);
  return li;
}

export function renderTechnique(root: HTMLElement, app: App): () => void {
  const view = h('div', 'subpage');
  view.append(topBar(app, 'Technique', () => app.go('#/')));
  const page = h('div', 'page wide technique');
  const reachedCount = Object.values(app.progress.technique).filter((r) => r.reached).length;
  const head = h('div', 'tech-head');
  head.append(h('h1', 'title', 'Technique'), readout('At goal', dm(`${pad2(reachedCount)}/${DRILLS.length}`)));
  page.append(
    head,
    h(
      'p',
      'sub',
      `Scales, arpeggios and chords, with their fingering. Each drill has its own tempo: it rises ${BPM_STEP} bpm after every clean run (right, even, legato), never before. Each lit cell of a meter is one clean run. Today’s session offers one a day.`
    )
  );
  const today = drillOfTheDay(app.progress);
  const avail = new Set(availableDrills(app.progress));
  let n = 0;
  for (const group of ['Scales', 'Arpeggios', 'Chords'] as const) {
    page.append(h('h2', 'sect', group));
    const ul = h('ul', 'pieces drills lib-list');
    for (const d of DRILLS.filter((x) => x.group === group)) ul.append(drillRow(app, d, ++n, today, avail.has(d)));
    page.append(ul);
  }
  // One run of arrow keys over every group.
  arrowNav(page, '.drill-row');
  page.append(h('p', 'hint', 'Drills marked “after lesson N” can be played right away; they join today’s session once that lesson is done. ↑ ↓ to move, Enter to play.'));
  view.append(page);
  root.append(view);
  return () => view.remove();
}
