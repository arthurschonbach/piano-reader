/** Piece library, piece page and the full-score sheet view. */
import { ScoreRenderer } from '../core/engraver';
import type { Score } from '../core/model';
import { currentPiece, duePieces } from '../curriculum/coach';
import { importedPieces, PIECES, PIECE_STAGES, pieceById, pieceScore, pieceTags, type Piece } from '../curriculum/pieces';
import { deleteImport, importFile } from '../progress/imports';
import type { App } from './app';
import { button, h, iconButton, topBar } from './dom';
import { dm, led, pad2, readout } from './kit';

export const LEVEL_NAMES = ['', 'Beginner', 'Easy', 'Medium', 'Intermediate', 'Advanced'];

/** Difficulty on five LEDs, lit up to the level. */
export function levelBadge(level: number): HTMLElement {
  const b = h('span', `level l${level}`);
  const dots = h('span', 'level-dots');
  for (let i = 1; i <= 5; i++) dots.append(h('i', i <= level ? 'on' : undefined));
  b.append(dots);
  b.setAttribute('role', 'img');
  b.setAttribute('aria-label', `Level ${level} of 5, ${LEVEL_NAMES[level]}`);
  b.title = `Level ${level} of 5`;
  return b;
}

/** "J. S. Bach" and "1722" out of a piece's origin line, when it says them. */
export function composerOf(pc: Piece): string {
  return pc.origin.split(/,| \(| · /)[0].trim();
}
export function yearOf(pc: Piece): string {
  return /\b(c\. )?1[5-9]\d\d\b|\d{1,2}th century/.exec(pc.origin)?.[0] ?? '';
}

function status(app: App, pc: Piece): { text: string; tone: '' | 'next' | 'done' } {
  const r = app.progress.pieces[pc.id];
  const stage = r?.stage ?? 0;
  if (stage >= PIECE_STAGES.length) {
    return duePieces(app.progress).some((x) => x.id === pc.id)
      ? { text: 'Review today', tone: 'next' }
      : { text: `Learnt · ${r?.due?.split('-').reverse().slice(0, 2).join('/') ?? ''}`, tone: 'done' };
  }
  if (currentPiece(app.progress) === pc) return { text: `Current · ${stage + 1}/${PIECE_STAGES.length}`, tone: 'next' };
  if (stage > 0) return { text: `Stage ${stage + 1}/${PIECE_STAGES.length}`, tone: '' };
  return { text: '', tone: '' };
}

/** One row of the browser: number, title, composer, level, tags, state. The whole row opens the piece. */
export function pieceRow(app: App, pc: Piece, n: number): HTMLElement {
  const cur = currentPiece(app.progress);
  const stage = app.progress.pieces[pc.id]?.stage ?? 0;
  const li = h('li', `piece${stage >= PIECE_STAGES.length ? ' learnt' : ''}${pc === cur ? ' current' : ''}`);
  const row = button('', 'lib-row', () => app.go(`#/piece/${pc.id}`));
  const st = status(app, pc);
  const title = h('span', 'lib-title');
  title.append(h('span', 't', pc.title), h('span', 'lib-by', [composerOf(pc), yearOf(pc)].filter(Boolean).join(' · ')));
  const tags = h('span', 'lib-tags');
  tags.textContent = pieceTags(pc).join(' · ');
  const state = h('span', `lib-state ${st.tone}`, st.text);
  row.append(dm(pad2(n), 'ink lib-n'), title, h('span', 'lib-composer', composerOf(pc)), pc.imported ? h('span', 'lib-level', 'own') : levelBadge(pc.level), tags, state);
  li.append(row);
  return li;
}

/** Arrow keys move along the rows, Enter opens: like a sample browser. */
function arrowNav(list: HTMLElement, selector: string, keys: [string, string] = ['ArrowUp', 'ArrowDown']): void {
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

function listHead(): HTMLElement {
  const head = h('div', 'lib-head');
  head.setAttribute('aria-hidden', 'true');
  for (const c of ['#', 'Title', 'Composer', 'Level', 'Tags', 'State']) head.append(h('span', undefined, c));
  return head;
}

export function renderLibrary(root: HTMLElement, app: App): () => void {
  const view = h('div', 'subpage');
  view.append(topBar(app, 'Library', () => app.go('#/')));
  const page = h('div', 'page wide library');
  page.append(
    h('h1', 'title', 'Library'),
    h('p', 'sub', `${PIECES.length} public-domain pieces, from the simplest to the most advanced. Each is learnt in ${PIECE_STAGES.length} stages, then comes back for spaced review. ↑ ↓ to move, Enter to open.`)
  );

  // --- The cartridge slot: drop a MusicXML file in, or tap to choose one ---
  const input = h('input');
  input.type = 'file';
  input.accept = '.musicxml,.xml,.mxl,application/vnd.recordare.musicxml+xml,application/vnd.recordare.musicxml';
  input.hidden = true;
  const msg = h('p', 'import-msg');
  msg.setAttribute('aria-live', 'polite');
  const load = async (file: File | undefined) => {
    if (!file) return;
    msg.textContent = 'Reading the score…';
    msg.dataset.tone = '';
    slot.classList.add('busy');
    try {
      const pc = await importFile(file);
      app.go(`#/piece/${pc.id}`);
    } catch (e) {
      msg.textContent = `Can’t import: ${e instanceof Error ? e.message : String(e)}`;
      msg.dataset.tone = 'bad';
    } finally {
      slot.classList.remove('busy');
    }
  };
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = '';
    void load(file);
  });
  const slot = h('div', 'slot import-btn');
  slot.tabIndex = 0;
  slot.setAttribute('role', 'button');
  slot.setAttribute('aria-label', 'Import a MusicXML score: drop a file here or choose one');
  slot.append(h('span', 'slot-mouth'), h('span', 'slot-label lbl-ss', 'Insert a score'), h('span', 'slot-hint', 'Drop a .musicxml, .xml or .mxl file here, or tap to choose'));
  slot.addEventListener('click', () => input.click());
  slot.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      input.click();
    }
  });
  slot.addEventListener('dragover', (e) => {
    e.preventDefault();
    slot.classList.add('over');
  });
  slot.addEventListener('dragleave', () => slot.classList.remove('over'));
  slot.addEventListener('drop', (e) => {
    e.preventDefault();
    slot.classList.remove('over');
    void load(e.dataTransfer?.files?.[0]);
  });

  page.append(h('h2', 'sect', 'My pieces'));
  const mine = h('ul', 'pieces mine lib-list');
  importedPieces().forEach((pc, i) => mine.append(pieceRow(app, pc, i + 1)));
  arrowNav(mine, '.lib-row');
  page.append(
    mine,
    slot,
    input,
    msg,
    h('p', 'hint', 'Exported from MuseScore, IMSLP, musescore.com… A piano part on two staves gives the right and left hands; repeats are played in full. The piece stays on this device.')
  );

  // --- The library: level tabs over one dense list ---
  page.append(h('h2', 'sect', 'Library'));
  const chips = h('div', 'chips');
  chips.setAttribute('role', 'tablist');
  chips.setAttribute('aria-label', 'Level');
  arrowNav(chips, '.chip', ['ArrowLeft', 'ArrowRight']);
  const list = h('ul', 'pieces lib-list');
  list.setAttribute('aria-label', 'Pieces');
  arrowNav(list, '.lib-row');
  let filter = 0;
  const draw = (focusTab = false) => {
    chips.innerHTML = '';
    for (const lv of [0, 1, 2, 3, 4, 5]) {
      const n = lv ? PIECES.filter((p) => p.level === lv).length : PIECES.length;
      if (lv && !n) continue;
      const b = button('', `chip${filter === lv ? ' on' : ''}`, () => {
        filter = lv;
        draw(true);
      });
      b.append(h('span', undefined, lv ? LEVEL_NAMES[lv] : 'All'), h('span', 'chip-n', pad2(n)));
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(filter === lv));
      b.tabIndex = filter === lv ? 0 : -1;
      chips.append(b);
      if (focusTab && filter === lv) requestAnimationFrame(() => b.focus());
    }
    list.innerHTML = '';
    PIECES.filter((p) => !filter || p.level === filter).forEach((pc) => list.append(pieceRow(app, pc, PIECES.indexOf(pc) + 1)));
  };
  draw();
  page.append(chips, listHead(), list);
  page.append(
    h('p', 'hint', 'Levels: 2 = well-known tunes, simple left hand · 3 = key signatures, 3/4 time, dotted notes · 4 = original pieces, both hands busy, sixteenths · 5 = minuets and études, the hand moves. Composers’ pieces are transcribed note for note from Mutopia Project editions (public domain).')
  );
  view.append(page);
  root.append(view);
  return () => view.remove();
}

/** Static full score, wrapped in lines that fit the width. */
export function mountSheet(container: HTMLElement, app: App, score: Score): () => void {
  const wrap = h('div', 'sheet');
  container.append(wrap);
  const renderers: { canvas: HTMLCanvasElement; r: ScoreRenderer; line: Score; beats: number }[] = [];

  const build = () => {
    wrap.innerHTML = '';
    renderers.length = 0;
    const width = wrap.clientWidth || 600;
    const per = width > 900 ? 4 : width > 560 ? 3 : 2;
    const ms = score.measures;
    for (let i = 0; i < ms.length; i += per) {
      const slice = ms.slice(i, i + per);
      const shift = slice[0].startBeat;
      const line: Score = {
        ...score,
        infinite: i + per < ms.length,
        measures: slice.map((m, k) => ({
          ...m,
          number: k + 1,
          label: m.number,
          startBeat: m.startBeat - shift,
          keyChange: k === 0,
          time: i === 0 && k === 0 ? m.time : null,
          notes: m.notes.map((n) => ({ ...n, beat: n.beat - shift, tieEnd: n.tieEnd - shift }))
        }))
      };
      const beats = slice.reduce((a, m) => a + m.length, 0);
      const canvas = h('canvas');
      canvas.className = 'sheet-line';
      canvas.style.height = `${score.staves > 1 ? 230 : 130}px`;
      wrap.append(canvas);
      renderers.push({ canvas, r: new ScoreRenderer(canvas), line, beats });
    }
    paint();
  };
  const paint = () => {
    for (const x of renderers) {
      const rect = x.canvas.getBoundingClientRect();
      x.r.resize(rect.width, rect.height);
      x.r.draw(x.line, { beat: 0, lookahead: 0, names: false, zoom: 1, fitBeats: x.beats, cursor: false });
    }
  };
  let lastW = 0;
  const ro = new ResizeObserver(() => {
    if (Math.abs(wrap.clientWidth - lastW) > 20) {
      lastW = wrap.clientWidth;
      build();
    }
  });
  ro.observe(wrap);
  const offTheme = app.onTheme(paint);
  return () => {
    ro.disconnect();
    offTheme();
    wrap.remove();
  };
}

/** "1♯", "2♭", "—": the key signature at a glance. */
function keySig(fifths: number): string {
  return fifths > 0 ? `${fifths}♯` : fifths < 0 ? `${-fifths}♭` : '—';
}

/** Short names for the five stages, printed under the sequencer pads. */
const STAGE_SHORT = ['R.H.', 'L.H.', 'Both', 'Slow', 'Tempo'];

export function renderPiece(root: HTMLElement, app: App, id: string): () => void {
  const piece = pieceById(id);
  if (!piece) {
    app.go('#/library');
    return () => undefined;
  }
  const r = app.progress.pieces[piece.id];
  const stage = r?.stage ?? 0;
  const view = h('div', 'subpage');
  view.append(topBar(app, piece.title, () => app.go('#/library')));
  const page = h('div', 'page wide piece-page');

  // --- The cartridge: what the piece is, at a glance ---
  const cart = h('section', 'cart');
  const n = PIECES.indexOf(piece);
  const label = h('div', 'cart-label');
  label.append(h('span', 'lbl-ss', piece.imported ? 'Own score' : 'Cartridge'), h('span', 'lbl-ss cart-no', piece.imported ? 'MusicXML' : `No. ${pad2(n + 1)}`));
  const specs = h('div', 'cart-specs');
  const lv = piece.imported ? null : levelBadge(piece.level);
  if (lv) specs.append(readout('Level', lv));
  const tempo = readout('Tempo', dm(String(piece.bpm).padStart(3, '0'), 'l'));
  tempo.append(h('span', 'lbl-ss', 'bpm'));
  specs.append(tempo, readout('Key', dm(keySig(piece.keyFifths), 'ink')), readout('Time', dm((piece.time ?? [4, 4]).join('/'), 'ink')));
  const badges = h('div', 'badges');
  for (const t of pieceTags(piece)) badges.append(h('span', 'tag', t));
  const by = [composerOf(piece), yearOf(piece)].filter(Boolean).join(' · ');
  cart.append(label, h('h1', 'title', piece.title), h('p', 'cart-by', by), specs, badges, h('p', 'sub', `${piece.origin} · target tempo ${piece.bpm} bpm`));
  page.append(cart);

  const isCurrent = currentPiece(app.progress) === piece;
  const acts = h('div', 'cart-actions');
  if (stage < PIECE_STAGES.length) {
    if (isCurrent) {
      const note = h('p', 'note current-note');
      note.append(led('on'), document.createTextNode(' This is your current piece: today’s session moves you forward on it.'));
      acts.append(note);
    } else {
      acts.append(
        button('Make it my current piece', 'btn primary', () => {
          app.setProgress({ ...app.progress, focusPiece: piece.id });
          app.refresh();
        })
      );
    }
  }
  if (piece.imported) {
    const del = button('Delete this piece', 'btn quiet small', () => {
      if (!confirm(`Delete “${piece.title}” from your pieces?`)) return;
      deleteImport(piece.id);
      app.go('#/library');
    });
    acts.append(h('p', 'note', `Imported on ${piece.imported.added.split('-').reverse().join('/')} from ${piece.imported.file}. Tempo read from the file (${piece.bpm} bpm): lower it at the start of each stage if needed.`), del);
  }
  if (acts.childNodes.length) page.append(acts);

  // --- The five stages, as linked steps of a sequencer ---
  page.append(h('h2', 'sect', 'Stages'));
  const steps = h('ol', 'stages seq');
  PIECE_STAGES.forEach((st, i) => {
    const done = i < stage;
    const state = done ? 'done' : i === stage ? 'current' : 'ahead';
    const li = h('li', 'seq-step');
    const pad = button('', `pstage ${state}`, () => app.go(`#/piece/${piece.id}/${i}`));
    const tempoText = st.tempo ? ` at ${Math.round(piece.bpm * st.tempo)} bpm` : '';
    pad.setAttribute('aria-label', `${i === stage ? 'Practise' : 'Play'} stage ${i + 1}: ${st.label}${tempoText}${done ? ', passed' : i === stage ? ', next' : ', not passed yet'}`);
    pad.title = st.label + tempoText;
    pad.append(h('span', 'pad-led'), dm(String(i + 1), 'ink pad-n'), h('span', 'pad-mark', done ? '■' : i === stage ? '▸' : '·'));
    li.append(pad, h('span', 'pad-lbl lbl-ss', STAGE_SHORT[i] ?? String(i + 1)), h('span', 'pad-sub', st.tempo ? `${Math.round(piece.bpm * st.tempo)} bpm` : st.mode === 'wait' ? 'no tempo' : ''));
    steps.append(li);
  });
  page.append(steps);
  const cur = PIECE_STAGES[stage];
  page.append(
    h(
      'p',
      'seq-now',
      cur ? `Next: stage ${stage + 1}, ${cur.label.toLowerCase()}${cur.tempo ? ` at ${Math.round(piece.bpm * cur.tempo)} bpm` : ''}.` : 'All five stages passed.'
    )
  );
  if (r?.weak) {
    const sc = pieceScore(piece, PIECE_STAGES[r.weak.stage].hands);
    const [a, b] = r.weak.bars.map((i) => sc.measures[i]?.label ?? sc.measures[i]?.number ?? i + 1);
    page.append(
      h('p', 'note', `Last run (${PIECE_STAGES[r.weak.stage].label.toLowerCase()}), bars ${a} to ${b} snagged.`),
      iconButton('loop', `Loop bars ${a}–${b}`, 'btn', () => app.go(`#/piece/${piece.id}/loop`))
    );
  }
  if (stage >= PIECE_STAGES.length) {
    page.append(h('p', 'note', `Learnt. ${r?.due ? `Next review on ${r.due.split('-').reverse().join('/')}` : ''} (${r?.reviews ?? 0} review${(r?.reviews ?? 0) === 1 ? '' : 's'} passed).`));
  }
  page.append(h('p', 'hint', 'Passing a stage unlocks the next. Don’t do them all on the same day: coming back the next day fixes the piece.'));

  // --- Where the hands go ---
  page.append(h('h2', 'sect', 'Position'));
  page.append(h('p', 'setup', piece.setup));
  const tips = h('ul', 'tips');
  for (const t of piece.tips) tips.append(h('li', undefined, t));
  page.append(tips);

  // --- The engraving ---
  page.append(h('h2', 'sect', 'Full score'), h('p', 'hint', 'To read ahead or practise on your own. The numbers are fingerings (1 = thumb).'));
  const offSheet = mountSheet(page, app, pieceScore(piece, 'both'));

  view.append(page);
  root.append(view);
  return () => {
    offSheet();
    view.remove();
  };
}
