/**
 * MIDI → screen latency on the play screen, with a fake FP-10 behind Web MIDI.
 *
 * For each note: the time spent handling the MIDI message (synchronous work
 * between the message and the return of the handler), and the time until the
 * next frame has run its callbacks (the frame that paints the feedback), and
 * how much of that frame the app's own redraw took.
 *
 * Run with: npx tsx scripts/latency.mts [route]   (needs the Playwright chromium)
 */
import { chromium } from 'playwright';
import { createServer } from 'vite';

const route = process.argv[2] ?? '#/lesson/do-main-droite';
const server = await createServer({ root: process.cwd(), server: { port: 5198, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1180, height: 820 } });
// REDUCE=1: with prefers-reduced-motion (no sparks, no glitch, no moving scope).
if (process.env.REDUCE) await page.emulateMedia({ reducedMotion: 'reduce' });
await page.addInitScript({
  content: `
  const input = { id: 'fp10', name: 'FP-10', state: 'connected', onmidimessage: null };
  const access = { inputs: new Map([['fp10', input]]), onstatechange: null };
  Object.defineProperty(Navigator.prototype, 'requestMIDIAccess', { value: () => Promise.resolve(access), configurable: true });
  window.__midi = (s, n, v) => input.onmidimessage && input.onmidimessage({ data: new Uint8Array([s, n, v]), timeStamp: performance.now() });
`
});
await page.goto('http://localhost:5198/#/');
await page.click('text=/Connecter le piano|Connect the piano/');
await page.waitForTimeout(400);
await page.goto(`http://localhost:5198/${route}`);
await page.waitForSelector('.ex');
await page.waitForTimeout(800);
await page.click('.intro .btn.primary');
await page.waitForTimeout(500);

// A plain string: tsx would otherwise inject helpers the page doesn't have.
const rows: { sync: number; frame: number; work: number; wrong: boolean }[] = await page.evaluate(`(async () => {
  const raf = () => new Promise((r) => requestAnimationFrame((ts) => r([ts, performance.now()])));
  const out = [];
  for (let i = 0; i < 40; i++) {
    const ex = document.querySelector('.ex');
    if (ex.dataset.phase !== 'play') break;
    const want = Number((ex.dataset.expected || '60').split(',')[0]);
    const wrong = i % 4 === 3;
    const m = wrong ? want + 2 : want;
    await raf();
    // Land anywhere within a frame, like a real key press.
    await new Promise((r) => setTimeout(r, Math.random() * 14));
    const t0 = performance.now();
    window.__midi(0x90, m, 80);
    const t1 = performance.now();
    const [ts, t2] = await raf();
    // frame: until the frame that draws it has run its callbacks (the app's redraw included).
    out.push({ sync: t1 - t0, frame: t2 - t0, work: t2 - ts, wrong });
    window.__midi(0x80, m, 0);
    await new Promise((r) => setTimeout(r, wrong ? 700 : 260));
  }
  return out;
})()`);

const med = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : NaN;
};
const p95 = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * 0.95))] : NaN;
};
const f = (x: number) => x.toFixed(2).padStart(6);
for (const [label, set] of [['right', rows.filter((r) => !r.wrong)], ['wrong', rows.filter((r) => r.wrong)]] as const) {
  console.log(
    `${label.padEnd(5)} n=${String(set.length).padStart(2)}  handler median ${f(med(set.map((r) => r.sync)))} ms  p95 ${f(p95(set.map((r) => r.sync)))} ms` +
      `   drawn after median ${f(med(set.map((r) => r.frame)))} ms  p95 ${f(p95(set.map((r) => r.frame)))} ms` +
      `   frame work median ${f(med(set.map((r) => r.work)))} ms  p95 ${f(p95(set.map((r) => r.work)))} ms`
  );
}
await browser.close();
await server.close();
