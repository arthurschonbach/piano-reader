/**
 * End-to-end in a real browser with a fake FP-10 behind Web MIDI:
 * level test, a rhythm lesson played in time, the daily session, a piece stage,
 * the theme toggle, and an iPad-like browser without MIDI.
 *
 * Run with: npm run test:ui   (needs the Playwright chromium)
 */
import { chromium, type Page } from 'playwright';
import { createServer } from 'vite';

let fails = 0;
const ok = (cond: boolean, msg: string) => {
  if (!cond) {
    fails++;
    console.error('FAIL:', msg);
  } else console.log('ok:', msg);
};

const server = await createServer({ root: process.cwd(), server: { port: 5199, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();

/** Plain JS strings: tsx would otherwise inject helpers the page doesn't have. */
const FAKE_MIDI = `
  const input = { id: 'fp10', name: 'FP-10', state: 'connected', onmidimessage: null };
  const access = { inputs: new Map([['fp10', input]]), onstatechange: null };
  Object.defineProperty(Navigator.prototype, 'requestMIDIAccess', { value: () => Promise.resolve(access), configurable: true });
  window.__fp10 = input;
  window.__access = access;
  const q = navigator.permissions.query.bind(navigator.permissions);
  navigator.permissions.query = (d) => d.name === 'midi' ? Promise.resolve({ state: 'prompt' }) : q(d);
  window.__midi = (s, n, v) => input.onmidimessage && input.onmidimessage({ data: new Uint8Array([s, n, v]), timeStamp: performance.now() });
  // Play the rhythm-mode score exactly in time, from the page's own clock.
  window.__playInTime = () => {
    const ex = document.querySelector('.ex');
    const t0 = Number(ex.dataset.t0), spb = Number(ex.dataset.msPerBeat), lat = Number(ex.dataset.latency);
    for (const [beat, midi, len, dyn] of JSON.parse(ex.dataset.onsets)) {
      const at = t0 + beat * spb + lat - performance.now();
      const vel = dyn === 'p' ? 45 : dyn === 'f' ? 95 : 90;
      // Hold each key for its written length, released just before the next note.
      setTimeout(() => { window.__midi(0x90, midi, vel); setTimeout(() => window.__midi(0x80, midi, 0), len * spb - 40); }, Math.max(0, at));
    }
  };
`;
// Same, but long notes (2 beats or more) are let go after a third of their length.
const FAKE_EARLY = `
  window.__playEarly = () => {
    const ex = document.querySelector('.ex');
    const t0 = Number(ex.dataset.t0), spb = Number(ex.dataset.msPerBeat), lat = Number(ex.dataset.latency);
    for (const [beat, midi, len] of JSON.parse(ex.dataset.onsets)) {
      const at = t0 + beat * spb + lat - performance.now();
      const hold = len >= 2 ? len * spb / 3 : len * spb - 40;
      setTimeout(() => { window.__midi(0x90, midi, 80); setTimeout(() => window.__midi(0x80, midi, 0), hold); }, Math.max(0, at));
    }
  };
`;
// An iPad "Web MIDI browser" style bridge: open() returns nothing and the output list is a plain object.
const FAKE_BRIDGE = `
  const input = { id: 'fp10', name: 'FP-10', state: 'connected', onmidimessage: null };
  window.__sent = [];
  // Opening fires a state change every time (as the spec allows), and the output list only
  // offers values(), whose iterator never says it is done.
  const output = { id: 'fp10-out', name: 'FP-10', state: 'connected', send: (d) => window.__sent.push([...d]),
    open: () => { setTimeout(() => access.onstatechange && access.onstatechange({ port: output }), 0); return undefined; } };
  const endless = { values: () => ({ [Symbol.iterator]() { return this; }, next: () => ({ value: output, done: false }) }) };
  const access = { inputs: new Map([['fp10', input]]), outputs: endless, onstatechange: null };
  window.__refreshes = 0;
  Object.defineProperty(Navigator.prototype, 'requestMIDIAccess', { value: () => Promise.resolve(access), configurable: true });
  window.__midi = (s, n, v) => input.onmidimessage && input.onmidimessage({ data: new Uint8Array([s, n, v]), timeStamp: performance.now() });
`;
const NO_MIDI = `Object.defineProperty(Navigator.prototype, 'requestMIDIAccess', { value: undefined, configurable: true });`;

async function newPage(init: string, viewport = { width: 1024, height: 700 }): Promise<{ page: Page; errors: string[] }> {
  const page = await browser.newPage({ viewport, hasTouch: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => (errors.push(e.message), console.error('PAGEERROR', e.message, e.stack?.split('\n').slice(0, 4).join(' | '))));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.addInitScript({ content: init + FAKE_EARLY });
  return { page, errors };
}

/** Wait mode: play whatever is circled until the results card shows. */
async function playWait(page: Page, opts: { wrongFirst?: boolean } = {}): Promise<void> {
  await page.evaluate(async (wrongFirst) => {
    const w = window as unknown as { __midi: (s: number, n: number, v: number) => void };
    const ex = document.querySelector('.ex') as HTMLElement;
    let guard = 0;
    let first = true;
    while (ex.dataset.expected && ex.dataset.phase === 'play' && guard++ < 400) {
      const ms = ex.dataset.expected.split(',').map(Number);
      if (first && wrongFirst) w.__midi(0x90, ms[0] + 1, 80), w.__midi(0x80, ms[0] + 1, 0);
      first = false;
      for (const m of ms) w.__midi(0x90, m, 80);
      for (const m of ms) w.__midi(0x80, m, 0);
      await new Promise((r) => setTimeout(r, 15));
    }
  }, !!opts.wrongFirst);
  try {
    await page.waitForSelector('.results', { timeout: 5000 });
  } catch (e) {
    console.error('state:', await page.evaluate(() => {
      const ex = document.querySelector('.ex') as HTMLElement;
      return { phase: ex?.dataset.phase, expected: ex?.dataset.expected, count: document.querySelector('.count')?.textContent, fb: document.querySelector('.feedback')?.textContent };
    }));
    throw e;
  }
}

const startExercise = async (page: Page) => {
  await page.waitForSelector('.ex');
  await page.click('.intro .card-foot .btn.primary');
};

// ---------- Phone/iPad with the FP-10 ----------
{
  const { page, errors } = await newPage(FAKE_MIDI);
  await page.goto('http://localhost:5199/#/');
  await page.waitForSelector('.piano-status');
  await page.click('text=Connect the piano');
  await page.waitForSelector('.piano-status[data-state="connected"]');
  ok((await page.textContent('.ps-text'))!.includes('FP-10'), 'FP-10 connected');
  ok(await page.isVisible('.hero'), 'first visit: level test offered');

  // Theme toggle persists.
  const before = await page.getAttribute('html', 'data-theme');
  await page.click('.navdock .theme-toggle');
  const after = await page.getAttribute('html', 'data-theme');
  ok(before !== after, `theme toggles (${before} → ${after})`);
  await page.reload();
  await page.waitForSelector('.piano-status');
  ok((await page.getAttribute('html', 'data-theme')) === after, 'theme remembered after reload');
  await page.click('.navdock .theme-toggle');
  // The fake permission is never "granted", so connect again after the reload.
  await page.click('text=Connect the piano');
  await page.waitForSelector('.piano-status[data-state="connected"]');

  // Level test, all right: everything acquired, rhythm lesson becomes current.
  await page.click('button:has-text("Take the level test")');
  await startExercise(page);
  await playWait(page);
  const res = await page.textContent('.results');
  ok(!!res && res.includes('9') && res.includes('lesson 4'), 'level test: all blocks passed, path resumes at lesson 4');
  await page.click('text=See today’s session');
  await page.waitForSelector('.tiles');
  ok(!(await page.isVisible('.hero')), 'welcome card gone');
  ok((await page.textContent('.tile.path .tile-line'))!.includes('Playing in time'), 'home: the path tile shows the rhythm lesson');
  ok((await page.locator('.tracker .trk-row.plan-step').count()) >= 4 && (await page.locator('.tracker .trk-row.next').count()) === 1, 'home: today as tracker rows, one marked next');
  ok((await page.locator('.ascii-stage canvas.ascii').count()) === 1, 'home: the live ASCII ring is there');
  await page.evaluate(`window.__midi(0x90, 64, 100)`);
  await page.evaluate(`window.__midi(0x80, 64, 0)`);
  ok((await page.textContent('.ascii-caption'))!.includes('E4'), 'home: a note played shows on the ring readout');
  const homeH = (await page.evaluate(`document.documentElement.scrollHeight`)) as number;
  ok(homeH < 1800 && (await page.locator('.home .lessons').count()) === 0, `home: no long list, the path has its own page (${homeH}px)`);
  await page.click('.tile.path');
  await page.waitForSelector('.lessons');
  ok((await page.textContent('.lesson.current .t')) === 'Playing in time', 'path page: current lesson is the rhythm one');

  // The piano drops out in the middle of a lesson: reconnect right there, without leaving.
  await page.goto('http://localhost:5199/#/lesson/do-main-droite');
  await page.waitForSelector('.ex');
  ok(!(await page.isVisible('.tools .reconnect')), 'reconnect: hidden while the piano is there');
  await page.evaluate(`(() => { window.__fp10.state = 'disconnected'; window.__access.onstatechange && window.__access.onstatechange(); })()`);
  await page.waitForSelector('.tools .reconnect:not([hidden])');
  ok((await page.textContent('.tools .reconnect'))!.includes('Piano disconnected'), 'reconnect: offered in the exercise once the piano is gone');
  await page.evaluate(`window.__fp10.state = 'connected'`);
  await page.click('.tools .reconnect >> text=Reconnect');
  await page.waitForSelector('.tools .reconnect', { state: 'hidden' });
  ok((await page.evaluate(`location.hash`)) === '#/lesson/do-main-droite', 'reconnect: back on the piano, still in the same exercise');

  // Rhythm lesson played in time.
  await page.goto('http://localhost:5199/#/lesson/en-rythme');
  await startExercise(page);
  await page.evaluate(() => (window as unknown as { __playInTime: () => void }).__playInTime());
  // The score is moved by a compositor animation, not redrawn each frame.
  await page.waitForTimeout(5500);
  const scroll = (await page.evaluate(`(async () => {
    const strip = document.querySelector('.strip');
    const a = new DOMMatrix(getComputedStyle(strip).transform).m41;
    await new Promise((r) => setTimeout(r, 500));
    const b = new DOMMatrix(getComputedStyle(strip).transform).m41;
    const chunks = [...document.querySelectorAll('.stage .strip .strip-chunk')];
    return {
      anims: strip.getAnimations().length, moved: a - b, chunks: chunks.length, wide: strip.getBoundingClientRect().width > innerWidth,
      // Every painted piece at the screen's full pixel density: sharp however long the score.
      sharp: chunks.every((c) => Math.abs(c.width / parseFloat(c.style.width) - Math.min(3, devicePixelRatio)) < 0.01)
    };
  })()`)) as { anims: number; moved: number; chunks: number; wide: boolean; sharp: boolean };
  ok(scroll.anims === 1 && scroll.moved > 20 && scroll.chunks >= 1 && scroll.chunks <= 6 && scroll.wide && scroll.sharp, `rhythm: score painted in a few sharp pieces, slid by animation (${JSON.stringify(scroll)})`);
  await page.waitForSelector('.results', { timeout: 60000 });
  const rr = await page.textContent('.results');
  ok(!!rr && rr.includes('Run passed'), `rhythm lesson validated when played in time (${rr?.slice(0, 80)})`);
  ok(!!rr && rr.includes('notes held to the end'), 'rhythm: held notes reported');
  const meter = (await page.evaluate(`(() => {
    const lanes = [...document.querySelectorAll('.stage .meter')];
    const dots = lanes.flatMap((m) => [...m.querySelectorAll('.meter-dot')].map((d) => d.className.replace('meter-dot ', '').replace(' last', '')));
    return { lanes: lanes.length, shown: lanes.every((m) => !m.hidden), dots };
  })()`)) as { lanes: number; shown: boolean; dots: string[] };
  ok(meter.lanes >= 1 && meter.shown && meter.dots.length > 0 && meter.dots.every((c) => c === 'ok'), `meter: played in time, every dot in the green (${JSON.stringify(meter)})`);
  ok(meter.lanes === 1 && (await page.locator('.results .hands').count()) === 0, 'rhythm, one staff: one timing lane, no per-hand recap');

  // Piano and forte, played soft and loud where marked.
  await page.goto('http://localhost:5199/#/lesson/piano-forte');
  await startExercise(page);
  await page.evaluate(() => (window as unknown as { __playInTime: () => void }).__playInTime());
  await page.waitForSelector('.results', { timeout: 60000 });
  const pf = await page.textContent('.results');
  ok(!!pf && pf.includes('Run passed') && pf.includes('+50') && pf.includes('100%notes held'), `dynamics lesson validated with a clear contrast (${pf?.slice(0, 200)})`);

  // Reading ahead: a curtain hides the beat in front of the cursor.
  await page.goto('http://localhost:5199/#/lesson/lire-en-avance');
  await page.waitForSelector('.ex');
  // The run's options sit on the intro card, before playing.
  const label = await page.evaluate(`[...document.querySelectorAll('.ex-options .btn')].map((b) => b.textContent).find((t) => t.startsWith('Curtain'))`);
  ok(label === 'Curtain: 1 beat', `look-ahead: curtain on by default (${label})`);
  await startExercise(page);
  await page.waitForTimeout(300);
  const curtain = (await page.evaluate(`(() => {
    const v = document.querySelector('.strip-view');
    return { beats: v.dataset.veil, mask: v.style.maskImage || v.style.webkitMaskImage || '' };
  })()`)) as { beats: string; mask: string };
  ok(curtain.beats === '1' && curtain.mask.includes('transparent'), `look-ahead: the veil hides the next beat (${JSON.stringify(curtain)})`);
  await page.click('.tools .btn[aria-label="Restart"]');
  await page.click('.ex-options .btn:has-text("Curtain")'); // 2 beats: harder, still counted
  ok(!(await page.isVisible('.assisted')), 'look-ahead: a bigger curtain keeps the session counted');
  await page.click('.ex-options .btn:has-text("Curtain")'); // off
  ok(await page.isVisible('.assisted'), 'look-ahead: removing the curtain marks the session as not counted');
  await startExercise(page);
  ok((await page.evaluate(`document.querySelector('.strip-view').dataset.veil`)) === '0', 'look-ahead: curtain removed');

  // Technique: a scale played in time is a clean run, and the tempo goes up.
  await page.goto('http://localhost:5199/#/technique');
  ok((await page.locator('.pieces li').count()) >= 16, 'technique page lists the drills');
  await page.goto('http://localhost:5199/#/technique/gamme-do-md');
  await startExercise(page);
  await page.evaluate(() => (window as unknown as { __playInTime: () => void }).__playInTime());
  await page.waitForSelector('.results', { timeout: 60000 });
  const tr = await page.textContent('.results');
  ok(!!tr && tr.includes('Clean run') && tr.includes('next try at 54 bpm'), `technique: clean run raises the tempo (${tr?.slice(0, 200)})`);

  // Let go of long notes too early: told right away, line shown, and in the results.
  await page.goto('http://localhost:5199/#/lesson/en-rythme');
  await startExercise(page);
  await page.evaluate(() => (window as unknown as { __playEarly: () => void }).__playEarly());
  await page.waitForFunction(() => Number((document.querySelector('.ex') as HTMLElement | null)?.dataset.short ?? 0) > 0, null, { timeout: 30000 });
  ok(true, 'hold: early release shown on the note while playing');
  ok(!(await page.textContent('.tools .feedback'))?.trim(), 'rhythm: nothing to read while playing');
  await page.waitForSelector('.results', { timeout: 60000 });
  const er2 = await page.textContent('.results');
  ok(!!er2 && er2.includes('Notes let go too early'), `hold: early releases listed in the results (${er2?.slice(0, 300)})`);

  // Advanced rhythm: tied notes held across the barline, and 6/8, played in time.
  for (const id of ['liaisons', 'six-huit']) {
    await page.goto(`http://localhost:5199/#/lesson/${id}`);
    await startExercise(page);
    await page.evaluate(() => (window as unknown as { __playInTime: () => void }).__playInTime());
    await page.waitForSelector('.results', { timeout: 60000 });
    const rt = await page.textContent('.results');
    ok(!!rt && rt.includes('Run passed') && rt.includes('100%notes held'), `${id}: validated when played and held in time (${rt?.slice(0, 160)})`);
  }

  // Piece with mistakes in bar 3: the loop on bars 3-4 is offered and opens.
  await page.goto('http://localhost:5199/#/piece/hymne-joie/0');
  await startExercise(page);
  await page.evaluate(async () => {
    const w = window as unknown as { __midi: (s: number, n: number, v: number) => void };
    const ex = document.querySelector('.ex') as HTMLElement;
    let guard = 0;
    while (ex.dataset.expected && ex.dataset.phase === 'play' && guard++ < 400) {
      const ms = ex.dataset.expected.split(',').map(Number);
      const bar = Number(document.querySelector('.count')?.textContent?.split(' / ')[0] ?? 0);
      // Steps 8 to 11 are bar 3 of the melody (four quarter notes per bar): two wrong keys each.
      if (bar >= 8 && bar < 12) for (const k of [1, 2]) w.__midi(0x90, ms[0] + k, 80), w.__midi(0x80, ms[0] + k, 0);
      for (const m of ms) w.__midi(0x90, m, 80);
      for (const m of ms) w.__midi(0x80, m, 0);
      await new Promise((r) => setTimeout(r, 15));
    }
  });
  await page.waitForSelector('.results');
  const loopBtn = page.locator('.results .btn', { hasText: 'Loop bars 3–4' });
  ok((await loopBtn.count()) === 1, `piece: loop on the bars that went wrong is offered (${(await page.textContent('.results'))?.slice(0, 160)})`);
  await loopBtn.click();
  ok((await page.textContent('.card.intro h2')) === 'Loop · bars 3 to 4', 'piece: loop opens on those bars');
  await page.goto('http://localhost:5199/#/piece/hymne-joie');
  ok((await page.locator('.btn', { hasText: 'Loop bars 3–4' }).count()) === 1, 'piece page: pending loop shown');

  // Ear training: eight phrases played back right first time move the level up.
  await page.goto('http://localhost:5199/#/ear');
  await page.click('.ear button:has-text("Test the sound")');
  ok((await page.textContent('.ear .setup'))!.includes('this device'), 'ear: sound comes from the device, with a sound test');
  await page.click('.ear .btn.primary:has-text("Start")');
  for (let i = 0; i < 8; i++) {
    await page.waitForFunction(() => document.querySelector('.ear-status')?.textContent?.startsWith('Your turn'), null, { timeout: 15000 });
    const answer = JSON.parse((await page.evaluate(() => (document.querySelector('.ear') as HTMLElement).dataset.answer)) as string) as number[];
    for (const m of answer) await page.evaluate((n) => (window as unknown as { __midi: (s: number, n: number, v: number) => void }).__midi(0x90, n, 80), m);
    await page.waitForFunction(() => document.querySelector('.ear-status')?.textContent?.startsWith('First time'));
    await page.click('.ear .actions .btn.primary');
  }
  await page.waitForSelector('.results');
  const er = await page.textContent('.results');
  ok(!!er && er.includes('8 / 8') && er.includes('Next level unlocked'), `ear: eight right answers level up (${er?.slice(0, 120)})`);

  // Daily session: warm-up first, then "Next".
  await page.goto('http://localhost:5199/#/session');
  await startExercise(page);
  ok((await page.textContent('.tb-title'))!.includes('1/'), 'session shows its step count');
  await playWait(page, { wrongFirst: true });
  ok((await page.textContent('.results'))!.includes('Warm-up done'), 'warm-up done');
  ok(await page.isVisible('.results >> text=/Next:/'), 'session offers to continue');
  await page.click('.results >> text=/Next:/');
  await page.waitForSelector('.intro');
  ok((await page.textContent('.tb-title'))!.includes('2/'), 'session moves to step 2');

  // A piece: first stage, right hand alone.
  await page.goto('http://localhost:5199/#/piece/hymne-joie');
  await page.waitForSelector('.stages');
  ok((await page.locator('.pstage').count()) === 5, 'piece page lists 5 stages');
  await page.click('.pstage.current');
  await startExercise(page);
  ok((await page.getAttribute('.ex', 'data-mode')) === 'wait', 'stage 1 is in wait mode');
  await playWait(page);
  ok((await page.textContent('.results'))!.includes('Stage passed'), 'stage 1 validated');
  await page.click('.results button >> text=Next stage');
  await page.waitForSelector('.intro');
  ok((await page.textContent('.intro h2')) === 'Left hand alone', 'next stage: left hand');

  // Library, piece sheet, glossary.
  await page.goto('http://localhost:5199/#/library');
  await page.waitForSelector('.chips');
  const all = await page.locator('.pieces .piece').count();
  ok(all >= 15, `library lists ${all} pieces`);
  await page.locator('.lib-list:not(.mine) .lib-row').first().focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => location.hash === '#/piece/hymne-joie');
  ok(true, 'library: arrow keys move along the rows, Enter opens');
  await page.goto('http://localhost:5199/#/library');
  await page.waitForSelector('.chips');
  await page.click('.chip >> text=/Advanced/');
  ok((await page.locator('.pieces .piece').count()) < all, 'level filter narrows the list');
  await page.click('.chip >> text=/All/');
  await page.click('.lib-row:has(.t:text-is("Minuet in G"))');
  await page.waitForSelector('.sheet-line');
  ok((await page.locator('.sheet-line').count()) >= 4, 'piece page shows the full score in lines');
  await page.click('text=Make it my current piece');
  await page.waitForSelector('text=/your current piece/');
  ok(true, 'piece chosen as current');
  await page.goto('http://localhost:5199/#/');
  await page.waitForSelector('.tiles');
  ok((await page.textContent('.tile.pieces-tile .tile-line'))!.startsWith('Minuet in G'), 'home shows the chosen piece');
  // The lexicon is gone: its old address lands on the home screen.
  await page.goto('http://localhost:5199/#/lexique');
  await page.waitForSelector('.home');
  ok((await page.evaluate(`location.hash`)) === '#/', 'old lexicon address goes home');

  // A 3/4 piece with a pickup plays in rhythm mode.
  await page.goto('http://localhost:5199/#/piece/joyeux-anniversaire/4');
  await startExercise(page);
  await page.evaluate(() => (window as unknown as { __playInTime: () => void }).__playInTime());
  await page.waitForSelector('.results', { timeout: 60000 });
  ok((await page.textContent('.results'))!.includes('100%'), '3/4 piece with pickup: every note judged on time');

  // Progress and settings pages render.
  await page.goto('http://localhost:5199/#/progress');
  await page.waitForSelector('.notemap');
  ok((await page.locator('.nm-key.seen').count()) > 5, 'progress: played notes coloured on the keyboard');
  ok((await page.locator('.cal .day.on').count()) >= 1, 'progress: today marked');
  await page.goto('http://localhost:5199/#/settings');
  await page.waitForSelector('.seg');
  await page.click('.seg >> text=Print');
  ok((await page.getAttribute('html', 'data-theme')) === 'light', 'settings: Print theme');
  await page.click('.seg >> text=Phosphor');
  ok((await page.getAttribute('html', 'data-theme')) === 'dark', 'settings: Phosphor theme');
  await page.click('text=Copy my code');
  ok(((await page.inputValue('textarea.code')) ?? '').length > 50, 'settings: progress code exported');

  ok(errors.length === 0, `no page errors (${errors.join(' | ')})`);
  await page.close();
}

// ---------- iPad Web MIDI browser (a bridge with its own MIDI objects) ----------
{
  const { page, errors } = await newPage(FAKE_BRIDGE);
  await page.goto('http://localhost:5199/#/');
  await page.click('text=Connect the piano');
  const state = await page.waitForFunction(() => {
    const s = document.querySelector('.piano-status') as HTMLElement | null;
    return s && s.dataset.state !== 'asking' ? s.dataset.state : null;
  }, null, { timeout: 5000 }).then((h) => h.jsonValue()).catch(() => 'stuck');
  ok(state === 'connected', `bridge: the piano connects (${state}: ${await page.textContent('.piano-status')})`);
  // The page must still respond: a click elsewhere works within a second.
  const alive = await page.evaluate(() => new Promise((res) => { const t = performance.now(); setTimeout(() => res(performance.now() - t < 500), 50); }));
  ok(alive === true, 'bridge: the page does not freeze after connecting');
  ok(errors.length === 0, `bridge: no page errors (${errors.join(' | ')})`);
  await page.close();
}

// ---------- My own pieces, imported from MusicXML ----------
{
  const { page, errors } = await newPage(FAKE_MIDI);
  await page.goto('http://localhost:5199/#/library');
  await page.waitForSelector('.import-btn');
  await page.setInputFiles('.subpage input[type=file]', 'tests/fixtures/repeat-test.musicxml');
  await page.waitForFunction(() => location.hash.startsWith('#/piece/perso-'));
  ok((await page.textContent('h1.title')) === 'Essai d’import', 'import: title read from the file');
  ok((await page.textContent('.sub'))!.includes('72 bpm'), 'import: tempo read from the file');
  const stored = (await page.evaluate(`(() => {
    const p = JSON.parse(localStorage.getItem('piano-reader:imports:v1'))[0];
    return { bars: p.imported.measures.length, staves: p.imported.staves, top: p.imported.measures.map((m) => m.notes.filter((n) => n.staff === 0).map((n) => n.midi).join(' ')) };
  })()`)) as { bars: number; staves: number; top: string[] };
  ok(stored.staves === 2 && stored.bars === 5 && stored.top[3] === '79', `import: repeat written out with its 1st and 2nd endings (${JSON.stringify(stored)})`);
  await page.locator('.pstage').nth(2).click();
  await page.waitForSelector('.intro');
  await startExercise(page);
  const first = (await page.getAttribute('.ex', 'data-expected'))!.split(',').map(Number).sort((a, b) => a - b).join(',');
  ok(first === '48,55,72', `import: both hands, the chord and the melody note together (${first})`);
  await page.goto('http://localhost:5199/#/library');
  ok((await page.locator('.pieces.mine .piece').count()) === 1, 'import: listed under my pieces');
  await page.setInputFiles('.subpage input[type=file]', { name: 'bad.xml', mimeType: 'text/xml', buffer: Buffer.from('<html>nope</html>') });
  await page.waitForSelector('.import-msg[data-tone="bad"]');
  ok(true, `import: a non-score file is refused with a message (${await page.textContent('.import-msg')})`);
  ok(errors.length === 0, `import: no page errors (${errors.join(' | ')})`);
  await page.close();
}

// ---------- Browser without Web MIDI ----------
{
  const { page, errors } = await newPage(NO_MIDI, { width: 844, height: 390 });
  await page.goto('http://localhost:5199/#/lesson/do-main-droite');
  await page.waitForSelector('.kbd');
  ok((await page.locator('.key').count()) > 12, 'no MIDI: on-screen keyboard');
  await page.click('.intro .card-foot .btn.primary');
  const exp = Number(await page.getAttribute('.ex', 'data-expected'));
  await page.locator(`.key[data-midi="${exp}"]`).dispatchEvent('pointerdown', { pointerId: 1 });
  await page.locator(`.key[data-midi="${exp}"]`).dispatchEvent('pointerup', { pointerId: 1 });
  ok((await page.textContent('.count'))!.startsWith('1 /'), 'no MIDI: tapping the right key advances');
  await page.goto('http://localhost:5199/#/');
  await page.waitForSelector('.piano-status');
  ok((await page.getAttribute('.piano-status', 'data-state')) === 'unsupported', 'no MIDI: explained on home');
  ok(errors.length === 0, `no MIDI: no page errors (${errors.join(' | ')})`);
  await page.close();
}

await browser.close();
await server.close();
if (fails) {
  console.error(`\n${fails} failing check(s)`);
  process.exit(1);
}
console.log('\nUI OK.');
