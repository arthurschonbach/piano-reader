/**
 * The learning path, as plain data. Each lesson says what notes each hand may
 * use, how the hands are arranged, which rhythms appear and how it's judged.
 */

export type Mode = 'wait' | 'rhythm';
export type Arrangement = 'rh' | 'lh' | 'alternate' | 'together' | 'mirror' | 'flash';

/** Chord functions used by the accompaniments. */
export type Fn = 'I' | 'IV' | 'V';
/**
 * One bar of accompaniment: which notes of the chord (indexes in its voicing,
 * low to high) are struck together, and for how many beats.
 */
export type Pattern = [number[], number][];

/** Hands together: one hand has the melody, the other plays the chords. */
export interface Accomp {
  melody: 'rh' | 'lh';
  /** Voicing of each chord for the accompanying hand, low to high. */
  chords: Record<Fn, number[]>;
  /** Accompaniment patterns and their weights. */
  patterns: [Pattern, number][];
}

export interface Hand {
  /** MIDI notes this hand may play, low to high. */
  notes: number[];
  /** Largest jump between two notes, counted in positions inside `notes`. */
  maxLeap: number;
  /** Resting note for the end of the exercise. */
  home?: number;
}

/** A bar rhythm in 4/4 (quarter = 1, negative = rest), with its weight. */
export type Rhythm = [number[], number];

export interface Lesson {
  id: string;
  number: number;
  title: string;
  goal: string;
  /** Where to put the hands before starting. */
  setup?: string;
  /** Short explanations shown before the first exercise. */
  theory: string[];
  mode: Mode;
  arrangement: Arrangement;
  rh?: Hand;
  lh?: Hand;
  keyFifths: number;
  rhythms: Rhythm[];
  /** Left-hand rhythms when both hands play together. */
  lhRhythms?: Rhythm[];
  /** Chord accompaniment (arrangement "together"): replaces lhRhythms. */
  accomp?: Accomp;
  /** Weight of each jump size (index = positions moved). */
  leapShape?: number[];
  bars: number;
  /** Target tempo for rhythm lessons. */
  bpm?: number;
  /** Part of the level test. */
  placement?: boolean;
  /** Mark piano and forte, two bars each. */
  dynamics?: boolean;
  /** Extra conditions on the touch (MIDI velocity) to pass. */
  touch?: TouchReq;
  /** Look-ahead: beats hidden in front of the cursor. */
  mask?: number;
  /** Time signature (default 4/4). Rhythms are in quarter-note beats either way. */
  time?: [number, number];
}

/** Bar length in quarter-note beats: 4 in 4/4, 3 in 3/4 and in 6/8. */
export function barLength(l: { time?: [number, number] }): number {
  const [n, d] = l.time ?? [4, 4];
  return (n * 4) / d;
}

export interface TouchReq {
  /** Forte must be at least this much louder than piano (velocity units). */
  contrast?: number;
  /** The melody must be at least this much louder than the accompaniment. */
  balance?: number;
}

export const MASTERY = {
  wait: { accuracy: 0.95, medianReactionMs: 1500 },
  rhythm: { accuracy: 0.9, timingMs: 120, held: 0.8 },
  /** Piano/forte notes on the right side of the midpoint between the two. */
  dynamics: { accuracy: 0.85 },
  days: 2
};

const C_RH: Hand = { notes: [60, 62, 64, 65, 67], maxLeap: 2, home: 60 };
const C_LH: Hand = { notes: [48, 50, 52, 53, 55], maxLeap: 2, home: 48 };

const SIMPLE: Rhythm[] = [
  [[4], 1],
  [[2, 2], 2],
  [[2, 1, 1], 2],
  [[1, 1, 2], 2],
  [[1, 2, 1], 1],
  [[1, 1, 1, 1], 4]
];

/** Accompaniment patterns, for a three-note voicing. */
const P = {
  wholeChord: [[[0, 1, 2], 4]] as Pattern,
  halfChords: [[[0, 1, 2], 2], [[0, 1, 2], 2]] as Pattern,
  broken: [[[0], 1], [[1], 1], [[2], 1], [[1], 1]] as Pattern,
  brokenUp: [[[0], 1], [[1], 1], [[2], 2]] as Pattern,
  bassChordHalf: [[[0], 2], [[1, 2], 2]] as Pattern,
  bassChord: [[[0], 1], [[1, 2], 1], [[0], 1], [[1, 2], 1]] as Pattern,
  alberti: [0, 2, 1, 2, 0, 2, 1, 2].map((i): [number[], number] => [[i], 0.5]),
  albertiHalf: [[[0], 0.5], [[2], 0.5], [[1], 0.5], [[2], 0.5], [[0, 1, 2], 2]] as Pattern
};

/** The three main chords of C major, left hand: C-E-G, C-F-A, B-F-G. */
const C_LH_CHORDS: Record<Fn, number[]> = { I: [48, 52, 55], IV: [48, 53, 57], V: [47, 53, 55] };
const C_LH_CHORD_HAND: Hand = { notes: [47, 48, 52, 53, 55, 57], maxLeap: 5, home: 48 };
/** The same chords for the right hand, around middle C. */
const C_RH_CHORDS: Record<Fn, number[]> = { I: [60, 64, 67], IV: [60, 65, 69], V: [59, 65, 67] };
/** Melody over chords: a third or a fourth now and then, to reach the chord notes. */
const C_RH_MELODY: Hand = { ...C_RH, maxLeap: 3 };
const MELODY_SHAPE = [0.4, 3, 2, 0.8];

export const LESSONS: Lesson[] = [
  {
    id: 'do-main-droite',
    number: 1,
    title: 'C position · right hand',
    goal: 'Read C, D, E, F, G in the treble clef without counting lines.',
    setup: 'Right thumb on the C in the middle of the keyboard (C4), one finger per key up to G (fingers 1 to 5).',
    theory: [
      'The treble clef curls around the 2nd line from the bottom: the note on that line is a G (which is why it is also called the G clef).',
      'Middle C (C4) sits just below the staff, on a short extra line: a ledger line.',
      'Read by movement: if the next note is just above (from a line to the next space), it is the next note of the scale. No need to count up from the bottom again.',
      'Whole note = 4 beats, half note = 2 beats, quarter note = 1 beat. Rhythm doesn’t count yet here: the score waits for you.'
    ],
    mode: 'wait',
    arrangement: 'rh',
    rh: C_RH,
    keyFifths: 0,
    rhythms: SIMPLE,
    bars: 8,
    placement: true
  },
  {
    id: 'do-main-gauche',
    number: 2,
    title: 'C position · left hand',
    goal: 'Read C, D, E, F, G in the bass clef.',
    setup: 'Left little finger (finger 5) on C3, an octave below middle C, one finger per key up to G, played by the thumb.',
    theory: [
      'The bass clef has two dots around the 4th line: the note on that line is an F, the one just below middle C (which is why it is also called the F clef).',
      'In the bass clef, notes are not where they are in the treble clef. C3 is in the 2nd space from the bottom.',
      'Landmarks for this position: C in the 2nd space, D on the middle line, F on the 4th line, between the clef’s two dots.'
    ],
    mode: 'wait',
    arrangement: 'lh',
    lh: C_LH,
    keyFifths: 0,
    rhythms: SIMPLE,
    bars: 8,
    placement: true
  },
  {
    id: 'alternance',
    number: 3,
    title: 'Hands in turn',
    goal: 'Move from one staff to the other without losing the thread.',
    setup: 'Right hand in C position (thumb on middle C), left hand in C3 position (little finger an octave lower).',
    theory: [
      'The grand staff joins both clefs: treble clef on top for the right hand, bass clef below for the left hand.',
      'Before each note, look first at which staff it is on: that tells you which hand plays.',
      'Middle C sits on the border: below the treble staff on a ledger line, or above the bass staff.'
    ],
    mode: 'wait',
    arrangement: 'alternate',
    rh: C_RH,
    lh: C_LH,
    keyFifths: 0,
    rhythms: SIMPLE,
    bars: 8,
    placement: true
  },
  {
    id: 'en-rythme',
    number: 4,
    title: 'Playing in time',
    goal: 'Play at tempo: quarter notes, half notes, whole notes and rests.',
    setup: 'Right thumb on middle C, as in lesson 1.',
    theory: [
      'Now the score moves on by itself, at tempo. The metronome counts one bar of 4 clicks before it starts: the count-in.',
      'Count “1, 2, 3, 4” in your head in every bar: a quarter note lasts 1 click, a half note 2, a whole note 4.',
      'A quarter rest is a quarter note of silence: you play nothing, but you keep counting.',
      'A right, calm note beats a rushed one. Lower the tempo if needed: speed will come.'
    ],
    mode: 'rhythm',
    arrangement: 'rh',
    rh: C_RH,
    keyFifths: 0,
    rhythms: [
      [[4], 1],
      [[2, 2], 2],
      [[2, 1, 1], 2],
      [[1, 1, 2], 2],
      [[1, 1, 1, 1], 3],
      [[1, -1, 2], 1],
      [[2, -1, 1], 1]
    ],
    bars: 8,
    bpm: 60
  },
  {
    id: 'intervalles',
    number: 5,
    title: 'Reading by intervals',
    goal: 'Recognise 2nds, 3rds, 4ths and 5ths by their shape.',
    setup: 'Both hands in C position, as in lesson 3.',
    theory: [
      'An interval is the distance between two notes. 2nd: neighbouring notes. 3rd: skip one note. 4th: skip two. 5th: thumb to little finger.',
      'On the staff, a 2nd goes from a line to the space right next to it. A 3rd goes from a line to the next line (or from a space to the next space).',
      'A 5th goes from a line to the second line above. Read the shape rather than the name: if you know where you start, just measure the gap.'
    ],
    mode: 'wait',
    arrangement: 'alternate',
    rh: { ...C_RH, maxLeap: 4 },
    lh: { ...C_LH, maxLeap: 4 },
    leapShape: [0.2, 1, 2.5, 2, 1.5],
    keyFifths: 0,
    rhythms: SIMPLE,
    bars: 8,
    placement: true
  },
  {
    id: 'reperes',
    number: 6,
    title: 'Landmark notes',
    goal: 'Leave the five-finger position: read from C3 to C5 on both staves.',
    setup: 'Your hand moves: look at the note, find it on the keyboard. Fingering is free.',
    theory: [
      'Five landmark notes to know at a glance: middle C (the ledger line between the staves) and G4 (2nd line of the treble clef).',
      'Then C5 (3rd space of the treble clef), F3 (4th line of the bass clef) and C3 (2nd space of the bass clef).',
      'To read any other note, start from the nearest landmark and count one or two notes.'
    ],
    mode: 'wait',
    arrangement: 'alternate',
    rh: { notes: [60, 62, 64, 65, 67, 69, 71, 72], maxLeap: 3, home: 60 },
    lh: { notes: [48, 50, 52, 53, 55, 57, 59, 60], maxLeap: 3, home: 48 },
    leapShape: [0.3, 2, 2, 1.5],
    keyFifths: 0,
    rhythms: SIMPLE,
    bars: 12,
    placement: true
  },
  {
    id: 'deux-mains',
    number: 7,
    title: 'Hands together',
    goal: 'Play a melody on the right over long notes on the left.',
    setup: 'Both hands in C position. The left hand holds its notes while the right moves on.',
    theory: [
      'Notes lined up vertically are played together, even when they are on two different staves.',
      'The left hand plays few notes, but long ones: keep the key down while the right goes on.',
      'Read from the bottom up: first the left-hand note, then the right-hand one, and put them down together.'
    ],
    mode: 'wait',
    arrangement: 'together',
    rh: C_RH,
    lh: { notes: [48, 52, 53, 55], maxLeap: 3, home: 48 },
    keyFifths: 0,
    rhythms: [
      [[4], 1],
      [[2, 2], 3],
      [[2, 1, 1], 2],
      [[1, 1, 2], 2],
      [[1, 1, 1, 1], 1]
    ],
    lhRhythms: [
      [[4], 3],
      [[2, 2], 2]
    ],
    bars: 8,
    placement: true
  },
  {
    id: 'croches',
    number: 8,
    title: 'Eighth notes',
    goal: 'Play two even notes per beat.',
    setup: 'Right thumb on middle C.',
    theory: [
      'An eighth note lasts half a beat: two eighths make a quarter note. They are often joined by a beam.',
      'Count “1 and 2 and 3 and 4 and”: eighths fall on the number and on the “and”.',
      'The metronome only clicks the beats: the second eighth falls exactly between two clicks.'
    ],
    mode: 'rhythm',
    arrangement: 'rh',
    rh: C_RH,
    keyFifths: 0,
    rhythms: [
      [[1, 1, 1, 1], 2],
      [[0.5, 0.5, 1, 1, 1], 2],
      [[1, 0.5, 0.5, 1, 1], 2],
      [[1, 0.5, 0.5, 2], 2],
      [[0.5, 0.5, 0.5, 0.5, 2], 1],
      [[2, 0.5, 0.5, 1], 1]
    ],
    bars: 8,
    bpm: 60
  },
  {
    id: 'position-sol',
    number: 9,
    title: 'G position',
    goal: 'Same hand shape, new place on the keyboard.',
    setup: 'Right hand: thumb on G4 above middle C, up to D5. Left hand: little finger on G2 just below C3, up to D3.',
    theory: [
      'Right thumb on the G of the treble clef’s 2nd line. Left little finger on the G of the bass clef’s bottom line.',
      'The intervals don’t change: if you read by gaps, you can already play in this position.'
    ],
    mode: 'wait',
    arrangement: 'alternate',
    rh: { notes: [67, 69, 71, 72, 74], maxLeap: 2, home: 67 },
    lh: { notes: [43, 45, 47, 48, 50], maxLeap: 2, home: 43 },
    keyFifths: 0,
    rhythms: SIMPLE,
    bars: 8,
    placement: true
  },
  {
    id: 'sol-majeur',
    number: 10,
    title: 'G major and its F♯',
    goal: 'Read the key signature and play F sharp without a sign in front of the note.',
    setup: 'Right hand: thumb on D4 just above middle C, middle finger (3) on F♯ (a black key). Left hand in G position.',
    theory: [
      'A sharp (♯) raises a note by a half step: you play the key just to the right. F♯ is the black key between F and G.',
      'In G major, the key signature (the ♯ written after the clef, on the F line) means every F is sharp, even with no ♯ before the note.',
      'That’s the classic trap: the key signature is only written at the start of the line. Get into the habit of reading it before you play.'
    ],
    mode: 'wait',
    arrangement: 'alternate',
    rh: { notes: [62, 64, 66, 67, 69], maxLeap: 2, home: 67 },
    lh: { notes: [43, 45, 47, 48, 50], maxLeap: 2, home: 43 },
    keyFifths: 1,
    rhythms: SIMPLE,
    bars: 8,
    placement: true
  },
  {
    id: 'fa-majeur',
    number: 11,
    title: 'F major and its B♭',
    goal: 'Read a key signature with a flat.',
    setup: 'Right hand: thumb on F4 above middle C, ring finger (4) on B♭. Left hand: little finger on F2, thumb on C3.',
    theory: [
      'A flat (♭) lowers a note by a half step: you play the key just to the left. B♭ is the black key between A and B.',
      'In F major, the key signature has a ♭ on the B line: every B is flat.',
      'As with F♯, read the key signature before you start and keep saying “B flat” in your head.'
    ],
    mode: 'wait',
    arrangement: 'alternate',
    rh: { notes: [65, 67, 69, 70, 72], maxLeap: 2, home: 65 },
    lh: { notes: [41, 43, 45, 46, 48], maxLeap: 2, home: 41 },
    keyFifths: -1,
    rhythms: SIMPLE,
    bars: 8,
    placement: true
  },
  {
    id: 'mouvement-contraire',
    number: 12,
    title: 'Parallel and contrary motion',
    goal: 'Both hands play at once, each its own note, in the same rhythm.',
    setup: 'Right hand: thumb on middle C (C4). Left hand: little finger on C3, thumb on G3.',
    theory: [
      'Until now, one hand played while the other held a note. Now both move on every note: real hands together.',
      'Parallel motion: both hands go up or down together. Here they play the same notes an octave apart, but with different fingers (thumb on the right, little finger on the left, on C).',
      'Contrary motion: one hand goes up while the other goes down, like a mirror. Here both hands then use the same fingers: thumb with thumb, index with index.',
      'The motion changes every two bars. Before each pair of bars, check whether the two staves go the same way or opposite ways: that tells you how to play without reading every note separately.'
    ],
    mode: 'wait',
    arrangement: 'mirror',
    rh: C_RH,
    lh: C_LH,
    keyFifths: 0,
    rhythms: SIMPLE,
    bars: 8
  },
  {
    id: 'trois-accords',
    number: 13,
    title: 'The three chords of C major',
    goal: 'Melody on the right, block chords on the left: I, IV and V7.',
    setup: 'Right hand in C position. Left hand: little finger on C3, ready to drop to B2 just below.',
    theory: [
      'A chord is three or more notes played together. Almost all simple music in C major fits on three chords, numbered by their place in the scale: I (C), IV (F) and V7 (G7).',
      'I = C-E-G (fingers 5-3-1). It’s the home chord: a piece in C nearly always ends on it.',
      'IV = C-F-A (fingers 5-2-1). The C stays put, the two upper notes move up one key.',
      'V7 = B-F-G (fingers 5-2-1). From I, the little finger moves down one key (C → B), the index moves up (E → F) and the thumb stays. These are the notes of G7 in another order, so the hand moves as little as possible.',
      'Read the chord as a shape: I is stacked in 3rds (line-line-line or space-space-space). IV and V7 have two notes side by side at the top. The right-hand melody mostly lands on a chord note on beats 1 and 3.'
    ],
    mode: 'wait',
    arrangement: 'together',
    rh: C_RH_MELODY,
    lh: C_LH_CHORD_HAND,
    accomp: { melody: 'rh', chords: C_LH_CHORDS, patterns: [[P.wholeChord, 2], [P.halfChords, 2]] },
    leapShape: MELODY_SHAPE,
    keyFifths: 0,
    rhythms: SIMPLE,
    bars: 8
  },
  {
    id: 'accords-brises',
    number: 14,
    title: 'Broken chords and oom-pah',
    goal: 'The left hand moves on every beat while the right sings.',
    setup: 'As in lesson 13: right hand in C position, left hand on chords I, IV and V7.',
    theory: [
      'Broken chord: instead of playing the chord at once, the left hand plays its notes one after another (low, middle, high, middle). The fingers keep the chord shape: the hand doesn’t move.',
      'Oom-pah: the low note alone, then the two upper ones together, in turn. It’s the accompaniment of waltzes and songs.',
      'The left hand now plays more notes than the right. Let it run almost by itself: once the chord is found, the pattern is the same on every beat.',
      'First spot the chord change at the start of the bar, then read the right-hand melody.'
    ],
    mode: 'wait',
    arrangement: 'together',
    rh: C_RH_MELODY,
    lh: C_LH_CHORD_HAND,
    accomp: {
      melody: 'rh',
      chords: C_LH_CHORDS,
      patterns: [[P.broken, 3], [P.brokenUp, 2], [P.bassChord, 3], [P.bassChordHalf, 2]]
    },
    leapShape: MELODY_SHAPE,
    keyFifths: 0,
    rhythms: [
      [[4], 1],
      [[2, 2], 3],
      [[2, 1, 1], 2],
      [[1, 1, 2], 2],
      [[1, 1, 1, 1], 1]
    ],
    bars: 8
  },
  {
    id: 'basse-alberti',
    number: 15,
    title: 'Alberti bass',
    goal: 'The eighth-note accompaniment of Mozart and Clementi: low, high, middle, high.',
    setup: 'Right hand in C position. Left hand on chords I, IV and V7, fingers resting on the three notes.',
    theory: [
      'Alberti bass breaks the chord in the order low, high, middle, high, in eighth notes. For I: C-G-E-G, fingers 5-1-3-1.',
      'The thumb comes back every other note: it keeps things even. Keep the hand still, only the fingers move.',
      'It’s the accompaniment of Mozart’s Sonata facile and Clementi’s sonatinas. Once in place it becomes a reflex and frees your attention for the right hand.',
      'Here the score waits for you: take the time to place each right-hand note at the right spot in the left-hand pattern.'
    ],
    mode: 'wait',
    arrangement: 'together',
    rh: C_RH_MELODY,
    lh: C_LH_CHORD_HAND,
    accomp: { melody: 'rh', chords: C_LH_CHORDS, patterns: [[P.alberti, 4], [P.albertiHalf, 1]] },
    leapShape: MELODY_SHAPE,
    keyFifths: 0,
    rhythms: [
      [[4], 1],
      [[2, 2], 3],
      [[2, 1, 1], 2],
      [[1, 1, 2], 2]
    ],
    bars: 8
  },
  {
    id: 'melodie-main-gauche',
    number: 16,
    title: 'Melody in the left hand',
    goal: 'Swap roles: the left hand sings, the right accompanies.',
    setup: 'Left hand in C3 position (little finger on C3). Right hand around middle C, ready for C-E-G, C-F-A and B-F-G.',
    theory: [
      'The chords move to the right hand, same names, same shapes: I = C-E-G (1-3-5), IV = C-F-A (1-3-5), V7 = B-F-G (1-4-5).',
      'The melody is now in the bass clef. That is often where reading slows down: the right hand can hold its chord while you read the left.',
      'Play the left hand a little louder than the right. The melody must stand out, even when the weaker hand plays it.'
    ],
    mode: 'wait',
    arrangement: 'together',
    rh: { notes: [59, 60, 64, 65, 67, 69], maxLeap: 5, home: 60 },
    lh: { ...C_LH, maxLeap: 3 },
    accomp: { melody: 'lh', chords: C_RH_CHORDS, patterns: [[P.wholeChord, 2], [P.halfChords, 3], [P.bassChordHalf, 1]] },
    leapShape: MELODY_SHAPE,
    keyFifths: 0,
    rhythms: SIMPLE,
    bars: 8
  },
  {
    id: 'independance-rythmique',
    number: 17,
    title: 'Two rhythms at once',
    goal: 'At tempo: eighths and rests on the right, even broken chords on the left.',
    setup: 'Right hand in C position. Left hand on chords I, IV and V7.',
    theory: [
      'The hands no longer share a rhythm: the left moves in even quarter notes, the right plays eighths, half notes and rests on top.',
      'Count out loud “1 and 2 and 3 and 4 and”. The left hand’s quarter notes fall on the numbers, the right hand’s eighths on the numbers and on the “ands”.',
      'If a hand gets lost, don’t stop: the left keeps going, the right catches up on the next beat. Lower the tempo rather than stopping.'
    ],
    mode: 'rhythm',
    arrangement: 'together',
    rh: C_RH_MELODY,
    lh: C_LH_CHORD_HAND,
    accomp: { melody: 'rh', chords: C_LH_CHORDS, patterns: [[P.broken, 3], [P.bassChord, 3], [P.brokenUp, 1]] },
    leapShape: MELODY_SHAPE,
    keyFifths: 0,
    rhythms: [
      [[2, 2], 2],
      [[1, 1, 2], 2],
      [[0.5, 0.5, 1, 2], 2],
      [[1, 0.5, 0.5, 2], 2],
      [[2, 0.5, 0.5, 1], 1],
      [[1, -1, 2], 1],
      [[0.5, 0.5, 0.5, 0.5, 2], 1]
    ],
    bars: 8,
    bpm: 60
  },
  {
    id: 'alberti-au-tempo',
    number: 18,
    title: 'Alberti at tempo',
    goal: 'Non-stop Alberti bass, no waiting, under a simple melody.',
    setup: 'Right hand in C position. Left hand on chords I, IV and V7.',
    theory: [
      'The same accompaniment as lesson 15, but the score no longer waits: the left hand’s eighths must stay perfectly even.',
      'The right hand plays few notes: half and quarter notes. They always fall together with a left-hand note. Listen whether the two hands really sound together.',
      'Start slowly (50 bpm). The target tempo is 60.'
    ],
    mode: 'rhythm',
    arrangement: 'together',
    rh: C_RH_MELODY,
    lh: C_LH_CHORD_HAND,
    accomp: { melody: 'rh', chords: C_LH_CHORDS, patterns: [[P.alberti, 1]] },
    leapShape: MELODY_SHAPE,
    keyFifths: 0,
    rhythms: [
      [[4], 1],
      [[2, 2], 3],
      [[2, 1, 1], 2],
      [[1, 1, 2], 2]
    ],
    bars: 8,
    bpm: 60
  },
  {
    id: 'piano-forte',
    number: 19,
    title: 'Piano and forte',
    goal: 'Play soft, then loud, on cue: the piano measures how hard each note is played.',
    setup: 'Right hand in C position, thumb on middle C. No pedal.',
    theory: [
      'Dynamics are written under the staff: p (piano) = soft, f (forte) = loud. They last until the next dynamic.',
      'Your piano sends the speed of each key (velocity, from 1 to 127). The app compares the average of your p notes with that of your f notes: they must be at least 25 apart, and every note must be on the right side.',
      'Forte doesn’t mean hitting: let the weight of the arm drop into the key, wrist loose. Piano: fingers close to the keys, press them slowly but all the way down.',
      'Change dynamic right on the first note of the marked bar. And hold each note for its full length: the app also checks when you let go of the key.'
    ],
    mode: 'rhythm',
    arrangement: 'rh',
    rh: C_RH,
    keyFifths: 0,
    rhythms: [
      [[4], 1],
      [[2, 2], 3],
      [[2, 1, 1], 2],
      [[1, 1, 2], 2],
      [[1, 1, 1, 1], 2]
    ],
    bars: 8,
    bpm: 60,
    dynamics: true,
    touch: { contrast: 25 }
  },
  {
    id: 'melodie-chantante',
    number: 20,
    title: 'Making the melody sing',
    goal: 'Loud melody on the right, soft accompaniment on the left, at the same time.',
    setup: 'Right hand in C position. Left hand on chords I, IV and V7.',
    theory: [
      'In almost all music the melody must sit above the accompaniment. So the two hands play at two different dynamics at once: one of the hardest things on the piano.',
      'Right hand: arm weight, full sound. Left hand: light fingers, keys pressed without pushing.',
      'The app compares the average velocity of the two hands: the melody must be at least 10 above the accompaniment.',
      'A good warm-up: play a C chord very softly on the left and a loud C on the right at the same time. Repeat until you clearly hear the top note.'
    ],
    mode: 'rhythm',
    arrangement: 'together',
    rh: C_RH_MELODY,
    lh: C_LH_CHORD_HAND,
    accomp: { melody: 'rh', chords: C_LH_CHORDS, patterns: [[P.broken, 2], [P.bassChord, 2], [P.halfChords, 1]] },
    leapShape: MELODY_SHAPE,
    keyFifths: 0,
    rhythms: [
      [[4], 1],
      [[2, 2], 3],
      [[2, 1, 1], 2],
      [[1, 1, 2], 2]
    ],
    bars: 8,
    bpm: 60,
    touch: { balance: 10 }
  },
  {
    id: 'motifs',
    number: 21,
    title: 'Reading by motifs',
    goal: 'At tempo, from C3 to C5: spot what repeats instead of reading everything again.',
    setup: 'The hands move: fingering is free. Right hand around middle C, left hand around C3.',
    theory: [
      'Music nearly always repeats. The exercises are now built like real 4-bar phrases: a motif, then that motif repeated, moved or imitated, then the end of the phrase.',
      'Repetition: the bar is the same as one already played. Nothing to read again, play it again.',
      'Sequence: same shape, same rhythm, but a step higher or lower. Read only the first note, your fingers draw the same pattern.',
      'Imitation: the other hand takes up the motif, an octave lower or higher. On the staff, the shape is the same in the other clef.',
      'Cadence: the 4th bar of each phrase ends on a longer note. In the middle it stays in the air (on G or D). At the end it settles on C.',
      'While you play a bar, look at the next one and ask: “new, or seen before?”'
    ],
    mode: 'rhythm',
    arrangement: 'alternate',
    rh: { notes: [60, 62, 64, 65, 67, 69, 71, 72], maxLeap: 3, home: 60 },
    lh: { notes: [48, 50, 52, 53, 55, 57, 59, 60], maxLeap: 3, home: 48 },
    leapShape: [0.3, 2, 2, 1.2],
    keyFifths: 0,
    rhythms: [
      [[2, 2], 2],
      [[2, 1, 1], 2],
      [[1, 1, 2], 3],
      [[1, 1, 1, 1], 2],
      [[1, 0.5, 0.5, 2], 1]
    ],
    bars: 16,
    bpm: 60
  },
  {
    id: 'lire-en-avance',
    number: 22,
    title: 'Reading ahead',
    goal: 'Notes vanish behind a curtain just before they are played: read them before they get there.',
    setup: 'Right hand in C position, left hand in C3 position.',
    theory: [
      'A good reader never looks at the note being played: the eyes are already one or two notes ahead. That’s reading ahead, the first reflex of sight-reading.',
      'Here a curtain covers one beat in front of the cursor. When a note goes behind it, you must already know what it is: read it as it comes, keep it in mind, play it as it reaches the cursor.',
      'At first it feels dizzying, like playing “from memory”. That’s exactly the point. Keep the tempo slow, the music stays simple.',
      'The Curtain switch sets the curtain’s size on any exercise at tempo. Turning it off during this lesson makes the run not count.'
    ],
    mode: 'rhythm',
    arrangement: 'alternate',
    rh: C_RH,
    lh: C_LH,
    keyFifths: 0,
    rhythms: [
      [[4], 1],
      [[2, 2], 3],
      [[2, 1, 1], 2],
      [[1, 1, 2], 2],
      [[1, 1, 1, 1], 2]
    ],
    bars: 8,
    bpm: 60,
    mask: 1
  },
  {
    id: 'lire-une-demi-mesure-en-avance',
    number: 23,
    title: 'Half a bar ahead',
    goal: 'Melody and chords hidden two beats ahead.',
    setup: 'Right hand in C position. Left hand on chords I, IV and V7.',
    theory: [
      'The curtain now covers two beats, half a bar: you read a group of notes at once, not one note at a time.',
      'Look first at the start of the next bar: which left-hand chord (I, IV or V7), and which note the melody starts on. The rest of the bar often follows the previous pattern.',
      'If you get lost, don’t stop: find the first beat of the next bar.'
    ],
    mode: 'rhythm',
    arrangement: 'together',
    rh: C_RH_MELODY,
    lh: C_LH_CHORD_HAND,
    accomp: { melody: 'rh', chords: C_LH_CHORDS, patterns: [[P.wholeChord, 2], [P.halfChords, 3]] },
    leapShape: MELODY_SHAPE,
    keyFifths: 0,
    rhythms: [
      [[4], 1],
      [[2, 2], 3],
      [[2, 1, 1], 2],
      [[1, 1, 2], 2]
    ],
    bars: 8,
    bpm: 60,
    mask: 2
  },
  {
    id: 'noire-pointee',
    number: 24,
    title: 'The dotted quarter note',
    goal: 'Hold a quarter and a half, then put the eighth on the “and”.',
    setup: 'Right thumb on middle C.',
    theory: [
      'A dot after a note adds half its value. Dotted quarter = 1 beat + ½ beat = 1½ beats. Dotted half = 2 + 1 = 3 beats.',
      'A dotted quarter is nearly always followed by an eighth: together they make 2 beats. Count “1 — 2 and”: the dotted quarter lasts from 1 to 2, the eighth falls on the “and”.',
      'The trap: playing the eighth too early, on 2. Hold the dotted quarter right up to the “and”. The app also checks that you hold it to the end.'
    ],
    mode: 'rhythm',
    arrangement: 'rh',
    rh: C_RH,
    keyFifths: 0,
    rhythms: [
      [[1.5, 0.5, 2], 3],
      [[1.5, 0.5, 1, 1], 3],
      [[2, 1.5, 0.5], 2],
      [[1, 1.5, 0.5, 1], 2],
      [[3, 1], 2],
      [[2, 1, 1], 1]
    ],
    bars: 8,
    bpm: 60
  },
  {
    id: 'liaisons',
    number: 25,
    title: 'Ties',
    goal: 'One note for two tied values, even across the bar line.',
    setup: 'Right thumb on middle C.',
    theory: [
      'A tie is a small arc joining two notes of the same pitch. You play the first and hold it for both lengths, without playing the second again.',
      'It is mostly used to hold a note across the bar line: the note starts at the end of one bar and goes on into the next.',
      'Don’t mix it up with a slur, which joins different notes to be played legato: there, every note is played.',
      'Playing the tied note again counts as a mistake (an extra note), and so does letting it go too early: the app checks when you release the key.'
    ],
    mode: 'rhythm',
    arrangement: 'rh',
    rh: C_RH,
    keyFifths: 0,
    rhythms: [
      [[2, 2], 2],
      [[1, 1, 2], 2],
      [[2, 1, 1], 2],
      [[1, 1, 1, 1], 1],
      // Longer than the bar: the last note is tied into the next one.
      [[2, 1, 2], 3],
      [[1, 1, 1, 2], 3],
      [[3, 2], 2]
    ],
    bars: 8,
    bpm: 60
  },
  {
    id: 'trois-temps',
    number: 26,
    title: 'Three beats in a bar',
    goal: 'Read and play in 3/4: three beats per bar, the dotted half note.',
    setup: 'Right hand in C position, left hand in C3 position.',
    theory: [
      'The time signature 3/4 means three quarter notes per bar. It’s the metre of the waltz and the minuet.',
      'Count “1, 2, 3”: 1 is the strong beat, a little heavier. The metronome accents it.',
      'A whole bar is filled by a dotted half note (3 beats). There is no room left for a whole note.',
      'Drop the habit of 4: after 3, it’s already the next bar.'
    ],
    mode: 'rhythm',
    arrangement: 'alternate',
    rh: C_RH,
    lh: C_LH,
    keyFifths: 0,
    time: [3, 4],
    rhythms: [
      [[3], 1],
      [[2, 1], 3],
      [[1, 2], 2],
      [[1, 1, 1], 3],
      [[1.5, 0.5, 1], 2],
      [[1, 0.5, 0.5, 1], 1]
    ],
    bars: 12,
    bpm: 72
  },
  {
    id: 'syncopes',
    number: 27,
    title: 'Syncopation',
    goal: 'Play off the beat: notes that start on the “and” and carry over the beat.',
    setup: 'Right thumb on middle C.',
    theory: [
      'Syncopation is a note that starts between two beats and lasts over the next beat. It moves the accent: the music “pushes”.',
      'The most common pattern: eighth, quarter, eighth (“short-long-short”). Count “1 and 2 and” out loud: the quarter note starts on the first “and”.',
      'In 4/4, a note that crosses the middle of the bar is written as two tied notes, so you can see where beat 3 falls. One attack only, as in lesson 25.',
      'Keep the metronome: syncopation only exists against a steady pulse.'
    ],
    mode: 'rhythm',
    arrangement: 'rh',
    rh: C_RH,
    keyFifths: 0,
    rhythms: [
      [[0.5, 1, 0.5, 2], 3],
      [[1, 0.5, 1, 0.5, 1], 2],
      [[0.5, 1, 1, 1, 0.5], 1],
      [[2, 0.5, 1, 0.5], 2],
      [[1, 1, 0.5, 1.5], 1],
      [[1, 1, 2], 1]
    ],
    bars: 8,
    bpm: 60
  },
  {
    id: 'six-huit',
    number: 28,
    title: 'Six-eight time',
    goal: 'Six eighths per bar, grouped in threes: two big, swaying beats.',
    setup: 'Right thumb on middle C.',
    theory: [
      'In 6/8 the unit is the eighth note: six eighths per bar. They group in threes, and you feel two big beats of three eighths, like a sway.',
      'Count “1-2-3, 4-5-6”, leaning on 1 and 4. The metronome clicks all six eighths, with the accent on 1.',
      'Typical values: dotted quarter = 3 eighths (one big beat), quarter + eighth = “long-short” inside a big beat, dotted half = the whole bar.',
      'It’s the metre of lullabies, barcarolles and many sea shanties.'
    ],
    mode: 'rhythm',
    arrangement: 'rh',
    rh: C_RH,
    keyFifths: 0,
    time: [6, 8],
    rhythms: [
      [[1.5, 1.5], 3],
      [[1, 0.5, 1, 0.5], 3],
      [[0.5, 0.5, 0.5, 1.5], 2],
      [[1.5, 1, 0.5], 2],
      [[1, 0.5, 1.5], 2],
      [[3], 1],
      [[0.5, 0.5, 0.5, 0.5, 0.5, 0.5], 1]
    ],
    bars: 8,
    bpm: 66
  }
];

export function lessonById(id: string): Lesson | undefined {
  return LESSONS.find((l) => l.id === id);
}

/** Every note a lesson can ask for. */
export function lessonNotes(l: Lesson): number[] {
  return [...(l.lh?.notes ?? []), ...(l.rh?.notes ?? [])].sort((a, b) => a - b);
}
