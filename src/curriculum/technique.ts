/**
 * Technique drills: scales, arpeggios and cadences, written out with their
 * fingering. Each one has its own tempo, which goes up a little after every
 * clean run. The MIDI piano tells whether the notes are even, whether the
 * thumb crossings bump, and whether chord notes land together.
 */
import { makeNote, spellOfMidi, type Measure, type NoteItem, type Score } from '../core/model';
import type { Target } from '../exercise/rhythm';

type Hand = 'rh' | 'lh';
/** One event of a line: notes struck together (low to high), their fingers, length in beats. */
interface Ev {
  midis: number[];
  fingers: number[];
  dur: number;
}

export interface Drill {
  id: string;
  group: 'Scales' | 'Arpeggios' | 'Chords';
  title: string;
  desc: string;
  setup: string;
  tips: string[];
  keyFifths: number;
  rh?: Ev[];
  lh?: Ev[];
  startBpm: number;
  goalBpm: number;
  /** Shown in the daily session once this lesson is done (or acquired). */
  after?: string;
  /** Judged on chord attacks rather than legato. */
  chords?: boolean;
}

/** Notes in eighths, the last one held to the end of its bar. */
function line(notes: number[], fingers: number[]): Ev[] {
  const out: Ev[] = notes.map((m, i) => ({ midis: [m], fingers: [fingers[i]], dur: 0.5 }));
  const used = (notes.length - 1) * 0.5;
  const left = 4 - (used % 4);
  out[out.length - 1].dur = left < 1 ? left + 4 : left;
  return out;
}

/** Up and back down: `up` lists the notes from bottom to top. */
function upDown(up: number[], fUp: number[], fDown: number[]): Ev[] {
  const down = up.slice(0, -1).reverse();
  return line([...up, ...down], [...fUp, ...fDown]);
}

/** Down and back up (left hand in contrary motion). */
function downUp(down: number[], fDown: number[], fUp: number[]): Ev[] {
  const up = down.slice(0, -1).reverse();
  return line([...down, ...up], [...fDown, ...fUp]);
}

/** Major scale degrees in semitones from the tonic, over one or two octaves. */
const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12];
const HARMONIC_MINOR = [0, 2, 3, 5, 7, 8, 11, 12];
const scaleNotes = (tonic: number, steps: number[], octaves = 1) => {
  const out: number[] = [];
  for (let o = 0; o < octaves; o++) out.push(...steps.slice(0, -1).map((s) => tonic + 12 * o + s));
  out.push(tonic + 12 * octaves);
  return out;
};

// Standard fingerings. RH up / down and LH up / down, one octave.
const RH_C = { up: [1, 2, 3, 1, 2, 3, 4, 5], down: [4, 3, 2, 1, 3, 2, 1] };
const LH_C = { up: [5, 4, 3, 2, 1, 3, 2, 1], down: [2, 3, 1, 2, 3, 4, 5] };
const RH_F = { up: [1, 2, 3, 4, 1, 2, 3, 4], down: [3, 2, 1, 4, 3, 2, 1] };

/** Broken chord over an octave and back: 1-2-3-5 (RH) or 5-3-2-1 (LH), one bar. */
function broken(root: number, third: number, hand: Hand): Ev[] {
  const ns = [root, root + third, root + 7, root + 12, root + 7, root + third];
  const f = hand === 'rh' ? [1, 2, 3, 5, 3, 2] : [5, 3, 2, 1, 2, 3];
  return [...ns.map((m, i) => ({ midis: [m], fingers: [f[i]], dur: 0.5 })), { midis: [root], fingers: [hand === 'rh' ? 1 : 5], dur: 1 }];
}

/** I-IV, V7-I, twice, in half notes: the left-hand voicings of the lessons. */
function cadence(I: number[], IV: number[], V: number[]): Ev[] {
  const ch = (midis: number[], fingers: number[]): Ev => ({ midis, fingers, dur: 2 });
  const bars = [ch(I, [5, 3, 1]), ch(IV, [5, 2, 1]), ch(V, [5, 2, 1]), ch(I, [5, 3, 1])];
  return [...bars, ...bars];
}

const C4 = 60;
const C3 = 48;

export const DRILLS: Drill[] = [
  // ------------------------------------------------------------------ scales
  {
    id: 'gamme-do-md',
    group: 'Scales',
    title: 'C major scale · right hand',
    desc: 'One octave, in eighths, with the thumb crossing.',
    setup: 'Right thumb on middle C.',
    tips: [
      'Going up, the thumb passes under the middle finger (3) to play F. Going down, the middle finger crosses over the thumb to play E.',
      'Prepare the crossing: the thumb slides under the hand while you play D and E, so it is already above F when it’s needed.',
      'Elbow and wrist follow the hand sideways, smoothly. The thumb crossing must not be heard.'
    ],
    keyFifths: 0,
    rh: upDown(scaleNotes(C4, MAJOR), RH_C.up, RH_C.down),
    startBpm: 50,
    goalBpm: 100
  },
  {
    id: 'gamme-do-mg',
    group: 'Scales',
    title: 'C major scale · left hand',
    desc: 'One octave, in eighths. The thumb crossing goes the other way.',
    setup: 'Left little finger on C3, an octave below middle C.',
    tips: [
      'Going up, the middle finger (3) crosses over the thumb to play A. Going down, the thumb passes under the middle finger to play G.',
      'The left hand is often less even: listen above all to fingers 4 and 5, which tend to play softer.'
    ],
    keyFifths: 0,
    lh: upDown(scaleNotes(C3, MAJOR), LH_C.up, LH_C.down),
    startBpm: 50,
    goalBpm: 100
  },
  {
    id: 'gamme-do-contraire',
    group: 'Scales',
    title: 'C scale · contrary motion',
    desc: 'Both hands start from the thumbs and move apart: same fingers in both hands.',
    setup: 'Right thumb on middle C, left thumb on C3 just below (an octave apart).',
    tips: [
      'In contrary motion both hands use the same fingers at the same moment: the two thumbs cross together.',
      'It’s the best way into hands-together scales: the symmetry helps the brain.'
    ],
    keyFifths: 0,
    rh: upDown(scaleNotes(C4, MAJOR), RH_C.up, RH_C.down),
    lh: downUp(scaleNotes(36, MAJOR).reverse(), RH_C.up, RH_C.down),
    startBpm: 50,
    goalBpm: 92,
    after: 'mouvement-contraire'
  },
  {
    id: 'gamme-sol-md',
    group: 'Scales',
    title: 'G major scale · right hand',
    desc: 'Same fingering as C, with F♯ played by finger 4.',
    setup: 'Right thumb on the G above middle C (G4).',
    tips: ['Finger 4 lands on F♯: the hand moves a little further into the keys to reach it without twisting.'],
    keyFifths: 1,
    rh: upDown(scaleNotes(67, MAJOR), RH_C.up, RH_C.down),
    startBpm: 50,
    goalBpm: 100,
    after: 'sol-majeur'
  },
  {
    id: 'gamme-sol-mg',
    group: 'Scales',
    title: 'G major scale · left hand',
    desc: 'Same left-hand fingering as C, F♯ played by finger 2.',
    setup: 'Left little finger on G2, on the bottom line of the bass clef.',
    tips: ['F♯ falls under the index (2), just after the middle finger crosses over the thumb.'],
    keyFifths: 1,
    lh: upDown(scaleNotes(43, MAJOR), LH_C.up, LH_C.down),
    startBpm: 50,
    goalBpm: 100,
    after: 'sol-majeur'
  },
  {
    id: 'gamme-fa-md',
    group: 'Scales',
    title: 'F major scale · right hand',
    desc: 'The fingering changes: 1-2-3-4, then the thumb passes under 4.',
    setup: 'Right thumb on the F above middle C (F4).',
    tips: [
      'F major isn’t fingered like C: finger 4 plays B♭, then the thumb passes under for C.',
      'Going down, finger 4 crosses over the thumb, from C to B♭.'
    ],
    keyFifths: -1,
    rh: upDown(scaleNotes(65, MAJOR), RH_F.up, RH_F.down),
    startBpm: 50,
    goalBpm: 100,
    after: 'fa-majeur'
  },
  {
    id: 'gamme-fa-mg',
    group: 'Scales',
    title: 'F major scale · left hand',
    desc: 'Same left-hand fingering as C, with B♭ under finger 4.',
    setup: 'Left little finger on F2.',
    tips: ['In the left hand, F major keeps the C fingering: 5-4-3-2-1, then 3 crosses over.'],
    keyFifths: -1,
    lh: upDown(scaleNotes(41, MAJOR), LH_C.up, LH_C.down),
    startBpm: 50,
    goalBpm: 100,
    after: 'fa-majeur'
  },
  {
    id: 'gamme-la-mineur-md',
    group: 'Scales',
    title: 'A harmonic minor scale · right hand',
    desc: 'The most played minor scale, with its G♯ and its step and a half.',
    setup: 'Right thumb on the A above middle C (A4).',
    tips: [
      'A minor has the same key signature as C (none), but the harmonic form raises G to G♯. The ♯ is written before every G.',
      'Between F and G♯ there is a step and a half: that leap gives the scale its colour. Same fingering as C.'
    ],
    keyFifths: 0,
    rh: upDown(scaleNotes(69, HARMONIC_MINOR), RH_C.up, RH_C.down),
    startBpm: 50,
    goalBpm: 100,
    after: 'fa-majeur'
  },
  {
    id: 'gamme-do-parallele',
    group: 'Scales',
    title: 'C scale · hands together an octave apart',
    desc: 'Both hands go up and down together. The thumbs don’t cross at the same moment.',
    setup: 'Right hand: thumb on middle C. Left hand: little finger on C3.',
    tips: [
      'The hard part: on the right the thumb crosses at F, on the left the middle finger crosses at A. Practise those two spots alone first, slowly.',
      'Listen whether both hands really sound together: the app measures the gap between them on every note.'
    ],
    keyFifths: 0,
    rh: upDown(scaleNotes(C4, MAJOR), RH_C.up, RH_C.down),
    lh: upDown(scaleNotes(C3, MAJOR), LH_C.up, LH_C.down),
    startBpm: 46,
    goalBpm: 92,
    after: 'independance-rythmique',
    chords: false
  },
  {
    id: 'gamme-do-2-octaves-md',
    group: 'Scales',
    title: 'C scale · two octaves, right hand',
    desc: 'Two thumb crossings going up, two coming down.',
    setup: 'Right thumb on middle C.',
    tips: [
      'Fingering: 1-2-3, 1-2-3-4, 1-2-3, 1-2-3-4-5. The thumb passes under 3, then under 4.',
      'Passing under 4 is the hardest: let the wrist move forward to make room for the thumb.'
    ],
    keyFifths: 0,
    rh: upDown(scaleNotes(C4, MAJOR, 2), [1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 5], [4, 3, 2, 1, 3, 2, 1, 4, 3, 2, 1, 3, 2, 1]),
    startBpm: 46,
    goalBpm: 100,
    after: 'basse-alberti'
  },
  // ---------------------------------------------------------------- arpeggios
  {
    id: 'arpege-brise-md',
    group: 'Arpeggios',
    title: 'Broken chords I-IV-V · right hand',
    desc: 'C, F and G arpeggiated over an octave, fingering 1-2-3-5.',
    setup: 'Right thumb on middle C. The hand moves as a block to F, then G.',
    tips: [
      'Keep the hand shape from one chord to the next: only the arm moves.',
      'Finger 5 on the top octave must sound as much as the thumb: no note gets swallowed.'
    ],
    keyFifths: 0,
    rh: [...broken(60, 4, 'rh'), ...broken(65, 4, 'rh'), ...broken(67, 4, 'rh'), ...broken(60, 4, 'rh')],
    startBpm: 50,
    goalBpm: 96,
    after: 'trois-accords'
  },
  {
    id: 'arpege-brise-mg',
    group: 'Arpeggios',
    title: 'Broken chords I-IV-V · left hand',
    desc: 'C, F and G arpeggiated over an octave, fingering 5-3-2-1.',
    setup: 'Left little finger on C3.',
    tips: ['The left hand drops to F2 then G2: move it during the quarter note at the end of the bar, without cutting the sound too early.'],
    keyFifths: 0,
    lh: [...broken(48, 4, 'lh'), ...broken(41, 4, 'lh'), ...broken(43, 4, 'lh'), ...broken(48, 4, 'lh')],
    startBpm: 50,
    goalBpm: 96,
    after: 'trois-accords'
  },
  {
    id: 'arpege-do-2-octaves-md',
    group: 'Arpeggios',
    title: 'C arpeggio · two octaves, right hand',
    desc: 'The real arpeggio: C-E-G over two octaves, with the thumb crossing.',
    setup: 'Right thumb on middle C.',
    tips: [
      'Fingering 1-2-3, 1-2-3-5. The thumb passes under 3 to catch the next C, a fourth away: much further than in a scale.',
      'The elbow moves slightly away from the body going up so the thumb arrives in time.'
    ],
    keyFifths: 0,
    rh: upDown([60, 64, 67, 72, 76, 79, 84], [1, 2, 3, 1, 2, 3, 5], [3, 2, 1, 3, 2, 1]),
    startBpm: 44,
    goalBpm: 88,
    after: 'basse-alberti'
  },
  {
    id: 'arpege-do-2-octaves-mg',
    group: 'Arpeggios',
    title: 'C arpeggio · two octaves, left hand',
    desc: 'C-E-G over two octaves, fingering 5-4-2-1-4-2-1.',
    setup: 'Left little finger on C2, two octaves below middle C.',
    tips: ['In the left hand, finger 4 crosses over the thumb going up, and the thumb passes under going down.'],
    keyFifths: 0,
    lh: upDown([36, 40, 43, 48, 52, 55, 60], [5, 4, 2, 1, 4, 2, 1], [2, 4, 1, 2, 4, 5]),
    startBpm: 44,
    goalBpm: 88,
    after: 'basse-alberti'
  },
  // ------------------------------------------------------------------ chords
  {
    id: 'cadence-do-mg',
    group: 'Chords',
    title: 'Cadence I-IV-V7-I in C · left hand',
    desc: 'The three block chords, all three notes exactly together.',
    setup: 'Left hand: little finger on C3.',
    tips: [
      'The app measures the gap between the first and the last note of each chord. Aim for under 30 ms: then you hear a single attack.',
      'Prepare the next chord’s shape while you hold the previous one, then put the three fingers down in one arm movement.'
    ],
    keyFifths: 0,
    lh: cadence([48, 52, 55], [48, 53, 57], [47, 53, 55]),
    startBpm: 60,
    goalBpm: 100,
    after: 'trois-accords',
    chords: true
  },
  {
    id: 'cadence-sol-mg',
    group: 'Chords',
    title: 'Cadence I-IV-V7-I in G · left hand',
    desc: 'The same hand shape, transposed to G: I = G-B-D, IV = G-C-E, V7 = F♯-C-D.',
    setup: 'Left hand: little finger on G2.',
    tips: ['Transposing means keeping the same movements somewhere else. Only the F♯ of V7 lands on a black key.'],
    keyFifths: 1,
    lh: cadence([43, 47, 50], [43, 48, 52], [42, 48, 50]),
    startBpm: 60,
    goalBpm: 100,
    after: 'trois-accords',
    chords: true
  },
  {
    id: 'cadence-fa-mg',
    group: 'Chords',
    title: 'Cadence I-IV-V7-I in F · left hand',
    desc: 'In F: I = F-A-C, IV = F-B♭-D, V7 = E-B♭-C.',
    setup: 'Left hand: little finger on F2.',
    tips: ['B♭ appears in IV and in V7: keep the index above the black key between the two chords.'],
    keyFifths: -1,
    lh: cadence([41, 45, 48], [41, 46, 50], [40, 46, 48]),
    startBpm: 60,
    goalBpm: 100,
    after: 'trois-accords',
    chords: true
  }
];

export function drillById(id: string): Drill | undefined {
  return DRILLS.find((d) => d.id === id);
}

export interface DrillScore {
  score: Score;
  /** Notes right after a thumb crossing (thumb under, or a finger over the thumb). */
  crossings: Set<NoteItem>;
}

export function drillScore(d: Drill): DrillScore {
  const grand = !!d.rh && !!d.lh;
  const preferFlat = d.keyFifths < 0;
  const notes: NoteItem[] = [];
  const crossings = new Set<NoteItem>();
  let end = 0;
  for (const hand of ['rh', 'lh'] as Hand[]) {
    const evs = d[hand];
    if (!evs) continue;
    let t = 0;
    let prev: { midi: number; finger: number } | null = null;
    for (const e of evs) {
      e.midis.forEach((m, k) => {
        const n = makeNote({ beat: t, dur: e.dur, staff: grand && hand === 'lh' ? 1 : 0, midi: m, spell: spellOfMidi(m, preferFlat), finger: e.fingers[k], chord: k > 0 });
        notes.push(n);
        if (e.midis.length === 1 && prev) {
          // The fingers normally follow the pitch: right hand up = higher finger, left hand the reverse.
          const dp = Math.sign(m - prev.midi);
          const df = Math.sign(e.fingers[0] - prev.finger);
          if (dp && df && (hand === 'rh' ? dp !== df : dp === df)) crossings.add(n);
        }
      });
      prev = e.midis.length === 1 ? { midi: e.midis[0], finger: e.fingers[0] } : null;
      t += e.dur;
    }
    end = Math.max(end, t);
  }
  const measures: Measure[] = [];
  for (let b = 0; b * 4 < end; b++) {
    measures.push({
      number: b + 1,
      startBeat: b * 4,
      length: 4,
      key: d.keyFifths,
      keyChange: b === 0,
      time: b === 0 ? [4, 4] : null,
      notes: notes.filter((n) => n.beat >= b * 4 && n.beat < b * 4 + 4)
    });
  }
  return {
    score: { title: d.title, bpm: d.startBpm, measures, infinite: false, staves: grand ? 2 : 1, clefs: grand ? ['G', 'F'] : [d.lh ? 'F' : 'G'] },
    crossings
  };
}

export interface DrillAnalysis {
  /** Spread of the timing (standard deviation around the player's own average), ms. */
  steadiness?: number;
  /** Crossing notes arrive this much later than the others (ms, + = late). */
  crossingLagMs?: number;
  /** Crossing notes are this much louder than the others (velocity). */
  crossingAccent?: number;
  /** Median gap between the first and last note of a chord or of two hands together, ms. */
  chordSpreadMs?: number;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export function analyzeDrill(targets: Target[], crossings: Set<NoteItem>): DrillAnalysis {
  const out: DrillAnalysis = {};
  const hits = targets.filter((t) => t.dtMs !== undefined && (t.grade === 'perfect' || t.grade === 'good'));
  if (hits.length >= 6) {
    const m = mean(hits.map((t) => t.dtMs!));
    out.steadiness = Math.sqrt(mean(hits.map((t) => (t.dtMs! - m) ** 2)));
  }
  const cross = hits.filter((t) => crossings.has(t.note));
  const rest = hits.filter((t) => !crossings.has(t.note));
  if (cross.length >= 2 && rest.length >= 4) {
    out.crossingLagMs = mean(cross.map((t) => t.dtMs!)) - mean(rest.map((t) => t.dtMs!));
    const cv = cross.filter((t) => t.velocity).map((t) => t.velocity!);
    const rv = rest.filter((t) => t.velocity).map((t) => t.velocity!);
    if (cv.length >= 2 && rv.length >= 4) out.crossingAccent = mean(cv) - mean(rv);
  }
  const byBeat = new Map<number, number[]>();
  for (const t of hits) byBeat.set(t.beat, [...(byBeat.get(t.beat) ?? []), t.dtMs!]);
  const spreads = [...byBeat.values()].filter((ds) => ds.length >= 2).map((ds) => Math.max(...ds) - Math.min(...ds)).sort((a, b) => a - b);
  if (spreads.length >= 3) out.chordSpreadMs = spreads[spreads.length >> 1];
  return out;
}

/** A clean run: right notes, even, and (when measured) legato scales or chords struck together. */
export const DRILL_PASS = { accuracy: 0.95, steadinessMs: 45, legato: 0.75, chordSpreadMs: 35 };
/** Tempo step after a clean run. */
export const BPM_STEP = 4;

export function drillPasses(
  d: Drill,
  r: { accuracy: number; assisted: boolean; legato?: number },
  a: DrillAnalysis
): boolean {
  if (r.assisted || r.accuracy < DRILL_PASS.accuracy) return false;
  if (a.steadiness === undefined || a.steadiness > DRILL_PASS.steadinessMs) return false;
  if (!d.chords && r.legato !== undefined && r.legato < DRILL_PASS.legato) return false;
  if ((d.chords || (d.rh && d.lh)) && a.chordSpreadMs !== undefined && a.chordSpreadMs > DRILL_PASS.chordSpreadMs) return false;
  return true;
}
