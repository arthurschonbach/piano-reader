import { computeTies, makeNote, spellOfMidi, type Measure, type NoteItem, type Score } from '../core/model';

/**
 * Real pieces, public domain. Folk tunes have a simple left hand written for
 * this app; the classical pieces are transcribed from Mutopia Project editions
 * (mutopiaproject.org), note for note. Notation per hand: bars split by "|",
 * notes like "E4q@3" = pitch + octave, length (w=4 h=2 q=1 e=½ s=¼ dq=1½ dh=3
 * de=¾, in quarter-note beats), optional @finger.
 * Rests: "rq", "rh", "rw", "re", "rdh". Sharps/flats: "F#4q", "Bb2h".
 * Chords: pitches joined by "+", the length on the last one: "B3+D4+F#4h".
 * A "~" at the end ties the note to the next one of that hand: "F#4dh~ | F#4dh".
 */
export interface Piece {
  id: string;
  title: string;
  origin: string;
  /** 1 = easiest … 5. */
  level: number;
  bpm: number;
  keyFifths: number;
  /** Time signature, default 4/4 (beats counted in quarter notes). */
  time?: [number, number];
  /** Pickup (anacrusis) length in beats: the first bar is incomplete. */
  pickup?: number;
  /** Clef of the left hand's staff (default bass). Some pieces keep it in treble. */
  lhClef?: 'G' | 'F';
  setup: string;
  tips: string[];
  rh: string;
  lh: string;
  /** A piece imported from a MusicXML file: its score, instead of rh/lh text. */
  imported?: { staves: 1 | 2; clefs: string[]; measures: Measure[]; file: string; added: string };
}

const C_BOTH = 'C position in both hands: right thumb on middle C (C4), left little finger on C3, an octave lower.';

export const PIECES: Piece[] = [
  // ---------------------------------------------------------------- level 2
  {
    id: 'nouveau-monde',
    title: 'New World Symphony (Largo)',
    origin: 'A. Dvořák, 1893 (simplified theme, “Goin’ Home”)',
    level: 2,
    bpm: 56,
    keyFifths: 0,
    setup: `${C_BOTH} Right middle finger (3) on E.`,
    tips: ['A slow, singing theme: dotted quarter then eighth, like “taaa-ta”.', 'Let the whole notes ring into the next bar.'],
    rh: 'E4dq@3 G4e@5 G4h | E4dq D4e C4h@1 | D4dq E4e G4dq E4e | D4w | E4dq G4e G4h | E4dq D4e C4h | D4q E4q D4dq C4e | C4w',
    lh: 'C3w@5 | C3w | G3w@1 | G3w | C3w | C3w | G3h C3h | C3w'
  },
  {
    id: 'hymne-joie',
    title: 'Ode to Joy',
    origin: 'L. van Beethoven, Symphony No. 9 (theme, first part)',
    level: 2,
    bpm: 66,
    keyFifths: 0,
    setup: `${C_BOTH} Right middle finger (3) on E to start.`,
    tips: [
      'Bars 4 and 8: a dotted quarter (1½ beats) then an eighth. Count “1 - and - 2”: the eighth falls on the “and”.',
      'Bars 5 to 7 repeat bars 1 to 3.'
    ],
    rh: 'E4q@3 E4q F4q G4q | G4q F4q E4q D4q | C4q C4q D4q E4q | E4dq D4e D4h | E4q E4q F4q G4q | G4q F4q E4q D4q | C4q C4q D4q E4q | D4dq C4e C4h',
    lh: 'C3w@5 | G3w@1 | E3w@3 | G3w | C3w | G3w | E3w | G3h C3h'
  },
  {
    id: 'ah-vous-dirai-je',
    title: 'Twinkle Twinkle Little Star',
    origin: 'French folk tune (Ah ! vous dirai-je, maman), varied by Mozart',
    level: 2,
    bpm: 72,
    keyFifths: 0,
    setup: `${C_BOTH} The right hand opens: thumb on C, finger 4 on G, finger 5 on A.`,
    tips: ['Bar 3: the hand goes back to C position (finger 4 on F).', 'Bars 9 to 12 repeat the beginning.'],
    rh:
      'C4q@1 C4q G4q@4 G4q | A4q@5 A4q G4h@4 | F4q@4 F4q E4q E4q | D4q D4q C4h | G4q@5 G4q F4q F4q | E4q E4q D4h | ' +
      'G4q G4q F4q F4q | E4q E4q D4h | C4q@1 C4q G4q@4 G4q | A4q@5 A4q G4h | F4q@4 F4q E4q E4q | D4q D4q C4h',
    lh: 'C3w@5 | F3h@2 C3h | F3h C3h | G3h@1 C3h | C3h F3h | C3h G3h | C3h F3h | C3h G3h | C3w | F3h C3h | F3h C3h | G3h C3h'
  },
  {
    id: 'london-bridge',
    title: 'London Bridge',
    origin: 'Traditional English nursery rhyme',
    level: 2,
    bpm: 72,
    keyFifths: 0,
    setup: `${C_BOTH} Right hand: finger 4 on G, finger 5 on A.`,
    tips: ['It starts with a dotted quarter and an eighth (“taa-ta”).', 'Bar 7: a leap from D to G, the hand stays in place.'],
    rh: 'G4dq@4 A4e@5 G4q F4q@3 | E4q@2 F4q G4h | D4q@1 E4q F4h | E4q F4q G4h | G4dq A4e G4q F4q | E4q F4q G4h | D4h@1 G4h@4 | E4q@3 C4dh@1',
    lh: 'C3w@5 | C3w | G3w@1 | C3w | C3w | C3w | G3w | C3w'
  },
  {
    id: 'old-macdonald',
    title: 'Old MacDonald',
    origin: 'American folk song',
    level: 2,
    bpm: 80,
    keyFifths: -1,
    setup: 'Right hand: thumb on C4, 2 on D, 3 on F, 4 on G, 5 on A (the hand skips E). Left hand: finger 2 on F3, little finger on C3.',
    tips: ['In F major the key signature has a B♭… but this piece has no B at all: a good chance to read the key signature with no trap.', 'Bar 4: a dotted half note (3 beats) then a quarter.'],
    rh: 'F4q@3 F4q F4q C4q@1 | D4q@2 D4q C4h | A4q@5 A4q G4q@4 G4q | F4dh@3 C4q@1 | F4q F4q F4q C4q | D4q D4q C4h | A4q A4q G4q G4q | F4w',
    lh: 'F3w@2 | F3w | F3h C3h@5 | F3w | F3w | F3w | F3h C3h | F3w'
  },
  // ---------------------------------------------------------------- level 3,
  // ---------------------------------------------------------------- level 3
  {
    id: 'jingle-bells',
    title: 'Jingle Bells (chorus)',
    origin: 'J. Pierpont, 1857',
    level: 3,
    bpm: 72,
    keyFifths: 0,
    setup: `${C_BOTH} Right middle finger (3) on E.`,
    tips: [
      'Bar 3: E, G then C: the hand doesn’t move, only the fingers change (3, 5, 1).',
      'Bars 9 to 12 repeat the beginning: only the ending changes.',
      'Bar 6: two eighths at the end, “4 and”.'
    ],
    rh:
      'E4q@3 E4q E4h | E4q E4q E4h | E4q G4q@5 C4dq@1 D4e | E4w | F4q F4q F4dq F4e | F4q E4q E4q E4e E4e | E4q D4q D4q E4q | D4h G4h | ' +
      'E4q E4q E4h | E4q E4q E4h | E4q G4q C4dq D4e | E4w | F4q F4q F4dq F4e | F4q E4q E4q E4e E4e | G4q G4q F4q D4q | C4w',
    lh: 'C3w@5 | C3w | C3w | C3w | F3w@2 | C3w | G3w@1 | G3w | C3w | C3w | C3w | C3w | F3w | C3w | G3w | C3w'
  },
  {
    id: 'joyeux-anniversaire',
    title: 'Happy Birthday',
    origin: 'M. and P. Hill, 1893 (public domain)',
    level: 3,
    bpm: 90,
    keyFifths: -1,
    time: [3, 4],
    pickup: 1,
    setup: 'Right hand: thumb on C4. Left hand: finger 2 on F3.',
    tips: [
      'Three beats in a bar (3/4): count “1, 2, 3”.',
      'It starts with a pickup: two eighths before the first bar line.',
      'Line 3: the right hand climbs to C5, then the key signature gives you a B♭.'
    ],
    rh: 'C4de@1 C4s | D4q@2 C4q F4q@4 | E4h@3 C4de@1 C4s | D4q C4q G4q@5 | F4h@4 C4de@1 C4s | C5q@5 A4q@3 F4q@1 | E4q D4q Bb4de@4 Bb4s | A4q@3 F4q@1 G4q@2 | F4dh@1',
    lh: 'rq | F3dh@2 | C3dh@5 | C3dh | F3dh@2 | F3dh | Bb2dh | C3dh | F3dh'
  },
  {
    id: 'canon-pachelbel',
    title: 'Pachelbel’s Canon (theme)',
    origin: 'J. Pachelbel, c. 1680 (simplified)',
    level: 3,
    bpm: 60,
    keyFifths: 2,
    setup: 'D major, two sharps: F♯ and C♯. Right hand around D5, left hand low (D2 to D3).',
    tips: [
      'The bass line goes down: D, A, B, F♯, G, D, G, A. The same 8 notes loop through the whole piece.',
      'Key signature with two sharps: every F and every C is sharp.',
      'The left hand makes wide leaps: look at the keys between two notes if you need to.'
    ],
    rh: 'F#5h@5 E5h@4 | D5h@3 C#5h@2 | B4h@2 A4h@1 | B4h@2 C#5h@3 | F#5h@5 E5h@4 | D5h@3 C#5h@2 | B4h@2 A4h@1 | B4h@2 C#5h@3 | D5w@4',
    lh: 'D3h@1 A2h@4 | B2h@3 F#2h@5 | G2h@4 D2h@5 | G2h@3 A2h@2 | D3h@1 A2h@4 | B2h@3 F#2h@5 | G2h@4 D2h@5 | G2h@3 A2h@2 | D3w@1'
  },
  {
    id: 'greensleeves',
    title: 'Greensleeves',
    origin: 'Traditional English song (16th century) · left hand written for the app',
    level: 3,
    bpm: 100,
    keyFifths: 0,
    time: [3, 4],
    pickup: 1,
    setup: 'A minor: no key signature, but G♯ and F♯ written before the notes. Right hand: thumb on A4 above middle C.',
    tips: [
      'The rhythm “dotted quarter, eighth, quarter” keeps coming back: count “1 — 2 and 3”.',
      'G is sometimes natural (bars 4 and 12), sometimes sharp (bars 6, 7 and 14): read every accidental.',
      'Left hand: one note per bar, the bass of the chord.'
    ],
    rh:
      'A4q@1 | C5h@2 D5q@3 | E5dq@4 F5e@5 E5q@4 | D5h B4q | G4dq A4e B4q | C5h A4q | A4dq G#4e A4q | B4h G#4q | E4h A4q | ' +
      'C5h D5q | E5dq F5e E5q | D5h B4q | G4dq A4e B4q | C5dq B4e A4q | G#4dq F#4e G#4q | A4dh',
    lh: 'rq | A2dh@5 | C3dh | G2dh | E2dh | A2dh | F2dh | E2dh | E2dh | A2dh | C3dh | G2dh | E2dh | A2dh | E2dh | A2dh'
  },
  {
    id: 'schumann-melodie',
    title: 'Melody (Album for the Young No. 1)',
    origin: 'R. Schumann, Op. 68 No. 1 · after the Mutopia Project edition, repeats written out',
    level: 3,
    bpm: 72,
    lhClef: 'G',
    keyFifths: 0,
    setup: 'C major. Both hands in the treble clef, as in the original: left hand around C4, right hand above.',
    tips: [
      'The right hand sings in quarter notes, legato; the left accompanies in even eighths, softer.',
      'The left hand is written in the treble clef: read it like the right, an octave lower.',
      'Bars 1-4 are played twice, then bars 9-16 twice.'
    ],
    rh:
      'E5q D5q C5q B4q | A4e C5e B4e D5e C5q G4q | G5q F5q E5q C5q | B4q F#4+A4q G4q rq | E5q D5q C5q B4q | A4e C5e B4e D5e C5q G4q | G5q F5q E5q C5q | B4q F#4+A4q G4q rq | ' +
      'D5q C5q B4q rq | F5q E5q D5q rq | A5q G5q F5q E5q | D5e F5e E5e G5e A4+F5e C5e B4e D5e | C5+E5q D5q C5q B4q | A4e C5e B4e D5e C5q G4q | A5q G5q B4+F5q C5+E5q | D5e F5e B4e D5e C5q rq | ' +
      'D5q C5q B4q rq | F5q E5q D5q rq | A5q G5q F5q E5q | D5e F5e E5e G5e A4+F5e C5e B4e D5e | C5+E5q D5q C5q B4q | A4e C5e B4e D5e C5q G4q | A5q G5q B4+F5q C5+E5q | D5e F5e B4e D5e C5q rq',
    lh:
      'C4e G4e F4e G4e E4e G4e C4e E4e | F4e D4e G4e F4e E4e F4e E4e D4e | E4e G4e D4e G4e C4e G4e E4e G4e | D4e G4e C4e D4e B3e D4e G3q | C4e G4e F4e G4e E4e G4e C4e E4e | F4e D4e G4e F4e E4e F4e E4e D4e | E4e G4e D4e G4e C4e G4e E4e G4e | D4e G4e C4e D4e B3e D4e G3q | ' +
      'F4e G4e E4e G4e D4e G4e F#4e G4e | D4e G4e C4e G4e B3e G4e F#4e G4e | F4e G4e E4e G4e D4e G4e C4e G4e | B3e G4e C4e C#4e D4q G4q | C4e G4e F4e G4e E4e G4e C4e E4e | F4e D4e G4e F4e E4e F4e E4e C4e | F4e C5e E4e C5e D4e G4e C4e G4e | F4e A4e G4e F4e E4e G4e C4e E4e | ' +
      'F4e G4e E4e G4e D4e G4e F#4e G4e | D4e G4e C4e G4e B3e G4e F#4e G4e | F4e G4e E4e G4e D4e G4e C4e G4e | B3e G4e C4e C#4e D4q G4q | C4e G4e F4e G4e E4e G4e C4e E4e | F4e D4e G4e F4e E4e F4e E4e C4e | F4e C5e E4e C5e D4e G4e C4e G4e | F4e A4e G4e F4e E4e G4e C4q'
  },
  // ---------------------------------------------------------------- level 4
  {
    id: 'hymne-joie-complet',
    title: 'Ode to Joy (complete)',
    origin: 'L. van Beethoven, Symphony No. 9',
    level: 4,
    bpm: 80,
    keyFifths: 0,
    setup: `${C_BOTH} Bar 12: the right hand drops to G3 below middle C.`,
    tips: [
      'Middle section (bars 9 to 12): eighths and a leap down.',
      'The left hand moves more than in the simple version: one half note per half bar.',
      'The last 4 bars are exactly the end of the first part.'
    ],
    rh:
      'E4q@3 E4q F4q G4q | G4q F4q E4q D4q | C4q C4q D4q E4q | E4dq D4e D4h | E4q E4q F4q G4q | G4q F4q E4q D4q | C4q C4q D4q E4q | D4dq C4e C4h | ' +
      'D4q@2 D4q E4q C4q@1 | D4q E4e F4e E4q C4q | D4q E4e F4e E4q D4q | C4q D4q G3h@1 | E4q@3 E4q F4q G4q | G4q F4q E4q D4q | C4q C4q D4q E4q | D4dq C4e C4h',
    lh:
      'C3h@5 E3h@3 | G3h@1 G3h | E3h C3h | G3h G3h | C3h E3h | G3h G3h | E3h C3h | G3h C3h | ' +
      'G3h C3h | G3h C3h | G3h C3h | E3h G3h | C3h E3h | G3h G3h | E3h C3h | G3h C3h'
  },
  // ---------------------------------------------------------------- level 5,
  {
    id: 'prelude-do-bach',
    title: 'Prelude in C (opening)',
    origin: 'J. S. Bach, Well-Tempered Clavier I, BWV 846 · first 4 bars, after the Mutopia Project edition',
    level: 4,
    bpm: 60,
    keyFifths: 0,
    setup: 'Left hand around middle C (read in the bass clef, above the staff), right hand: thumb on G4.',
    tips: [
      'Each half bar is a broken chord in sixteenths: the left hand plays the two low notes, the right hand the three high ones, twice.',
      'In the original the lowest note is held for the whole half bar: keep it down while the right hand plays.',
      'The chords: C, D minor over C, G7 over B, then C. Read each chord at a glance before the bar.'
    ],
    rh:
      're G4s C5s E5s G4s C5s E5s re G4s C5s E5s G4s C5s E5s | re A4s D5s F5s A4s D5s F5s re A4s D5s F5s A4s D5s F5s | re G4s D5s F5s G4s D5s F5s re G4s D5s F5s G4s D5s F5s | re G4s C5s E5s G4s C5s E5s re G4s C5s E5s G4s C5s E5s',
    lh:
      'C4s E4dq~ E4s C4s E4dq~ E4s | C4s D4dq~ D4s C4s D4dq~ D4s | B3s D4dq~ D4s B3s D4dq~ D4s | C4s E4dq~ E4s C4s E4dq~ E4s'
  },
  {
    id: 'lettre-a-elise',
    title: 'Für Elise (theme)',
    origin: 'L. van Beethoven, Für Elise, WoO 59 · after the Mutopia Project edition (last bar added to end on A)',
    level: 4,
    bpm: 63,
    keyFifths: 0,
    time: [3, 8],
    pickup: 0.5,
    setup: 'A minor. Right hand: E5 is the top space of the treble clef; D♯ is the black key just to the left.',
    tips: [
      '3/8 time: three eighths per bar, nearly all in sixteenths. Count “1 and 2 and 3 and”.',
      'It starts with a pickup of two sixteenths (E-D♯) before the first bar line.',
      'The hands hand over to each other: the left hand climbs the chord (A-E-A or E-E-G♯), the right carries on.',
      'In the original these 8 bars are played twice before the middle section.'
    ],
    rh:
      'E5s D#5s | E5s D#5s E5s B4s D5s C5s | A4e rs C4s E4s A4s | B4e rs E4s G#4s B4s | C5e rs E4s E5s D#5s | E5s D#5s E5s B4s D5s C5s | A4e rs C4s E4s A4s | B4e rs E4s C5s B4s | ' +
      'A4dq',
    lh:
      're | rdq | A2s E3s A3s rde | E2s E3s G#3s rde | A2s E3s A3s rde | rdq | A2s E3s A3s rde | E2s E3s G#3s rde | ' +
      'A2s E3s A3s rde'
  },
  {
    id: 'gymnopedie-1',
    title: 'Gymnopédie No. 1 (opening)',
    origin: 'E. Satie, 1888',
    level: 4,
    bpm: 66,
    keyFifths: 2,
    time: [3, 4],
    setup: 'D major key signature (F♯ and C♯). Left hand: little finger on G2, then a leap to the chord above C3.',
    tips: [
      'Four bars of introduction in the left hand alone: a low bass, then a chord. G, then D, in turn, from start to end.',
      'The left-hand leap is the heart of the piece: look at the next chord while you play the bass.',
      'The melody arrives in bar 5, very calm. The final F♯ is held for four bars: don’t play it again.',
      '“Slow and sorrowful”, says Satie: no rushing, let it ring.'
    ],
    rh: 'rdh | rdh | rdh | rdh | rq F#5q A5q | G5q F#5q C#5q | B4q C#5q D5q | A4dh | F#4dh~ | F#4dh~ | F#4dh~ | F#4dh',
    lh:
      'G2q@5 B3+D4+F#4h | D2q@5 A3+C#4+F#4h | G2q B3+D4+F#4h | D2q A3+C#4+F#4h | G2q B3+D4+F#4h | D2q A3+C#4+F#4h | ' +
      'G2q B3+D4+F#4h | D2q A3+C#4+F#4h | G2q B3+D4+F#4h | D2q A3+C#4+F#4h | G2q B3+D4+F#4h | D2q A3+C#4+F#4h'
  },
  {
    id: 'schumann-petite-piece',
    title: 'Little Piece (Album for the Young No. 5)',
    origin: 'R. Schumann, Op. 68 No. 5 · after the Mutopia Project edition',
    level: 4,
    bpm: 80,
    lhClef: 'G',
    keyFifths: 0,
    pickup: 3,
    setup: 'C major. Left hand in the treble clef (as in the original), around C4.',
    tips: [
      'It starts with a three-beat pickup.',
      'The left hand keeps alternating a low note and a high G: keep the thumb on G.',
      'The melody moves in quarter notes: bring it out above the eighths.'
    ],
    rh:
      'rq E5q F5q | G5q A5q D5q E5q | F5h C5q D5q | E5q E5q D5q A4q | C5q B4q E5q F5q | G5q A5q D5q E5q | F5h C5q D5q | E5q E5q D5q B4q | ' +
      'D5q C5q B4q C5q | D5q E5q C5q D5q | E5h C5q D5q | E5q F5q D5q E5q | F5q D5q E5q F5q | G5q A5q D5q E5q | F5h C5q D5q | E5q E5q D5q B4q | ' +
      'D5q C5q B4q C5q | D5q E5q C5q D5q | E5h C5q D5q | E5q F5q D5q E5q | F5q D5q E5q F5q | G5q A5q D5q E5q | F5h C5q D5q | E5q E5q D5q B4q | ' +
      'D5q C5q rh',
    lh:
      'rq C4e G4e D4e G4e | E4e G4e F4e G4e B3e G4e C4e G4e | D4e G4e D4e G4e A3e G4e B3e G4e | C4e G4e C4e G4e D4e F#4e D4e F#4e | G3e G4e G3e G4e C4e G4e D4e G4e | E4e G4e F4e G4e B3e G4e C4e G4e | D4e G4e D4e G4e A3e G4e B3e G4e | C4e G4e E4e G4e F3e F4e G3e D4e | ' +
      'C4+F4q E4q G3e G4e A3e G4e | B3e G4e C4e G4e A3e G4e B3e G4e | C4e G4e C4e G4e A3e G4e B3e G4e | C4e G4e D4e G4e B3e G4e C4e G4e | D4e G4e B3e G4e C4e G4e D4e G4e | E4e G4e F4e G4e B3e G4e C#4e G4e | D4e G4e D4e G4e A3e G4e B3e G4e | C4e G4e E4e G4e F3e F4e G3e D4e | ' +
      'C4+F4q E4q G3e G4e A3e G4e | B3e G4e C4e G4e A3e G4e B3e G4e | C4e G4e C4e G4e A3e G4e B3e G4e | C4e G4e D4e G4e B3e G4e C4e G4e | D4e G4e B3e G4e C4e G4e D4e G4e | E4e G4e F4e G4e B3e G4e C#4e G4e | D4e G4e D4e G4e A3e G4e B3e G4e | C4e G4e E4e G4e F3e F4e G3e D4e | ' +
      'C4+F4q E4q rh'
  },
  {
    id: 'schumann-marche',
    title: 'Soldier’s March (Album for the Young No. 2)',
    origin: 'R. Schumann, Op. 68 No. 2 · after the Mutopia Project edition, without the repeats',
    level: 4,
    bpm: 96,
    keyFifths: 1,
    time: [2, 4],
    setup: 'G major (one sharp, F♯). 2/4 time. Right hand on chords of two or three notes.',
    tips: [
      'Dotted rhythm: dotted eighth and sixteenth, then an eighth. Count “1 and 2 and”.',
      'Every chord is followed by an eighth rest: play short and crisp, like a march.',
      'The notes of each chord must land exactly together.'
    ],
    rh:
      'G4+B4de G4+C5s G4+D5e re | G4+E5e re G4+D5e re | F#4+C5e re G4+B4e re | F#4+A4e re G4e re | G4+B4de G4+C5s G4+D5e re | G4+E5e re G4+D5e re | E5+G5e re D5+F#5e re | C#5+E5e re D5e re | ' +
      'D4de E4s F#4q | E4q D4q | F#4+E5e re G4+D5e re | A4+C5e re G4+B4e re | D4+F#4+A4de E4s F#4q | E4q D4q | A4+C5e re G4+B4e re | F#4+A4e re G4+B4e re | ' +
      'G4+B4de G4+C5s G4+D5e re | G4+E5e re G4+D5e re | F#4+C5e re G4+B4e re | F#4+A4e re G4e re | C4de D4s E4q | D4q C4q | D4q A4+D5+F#5e re | B4+D5+G5e rdq',
    lh:
      'G3de A3s B3e re | C4e re B3e re | A3e re G3e re | D3+C4e re G3+B3e re | G3de A3s B3e re | C4e re B3e re | C#4e re D4e re | A3+G4e re D4+F#4e re | ' +
      'D3de E3s F#3q | E3q D3q | C4e re B3e re | F#3+D4e re G3+D4e re | D3de E3s F#3q | E3q D3q | F#3+D4e re G3+D4e re | D3+D4e re G3+D4e re | ' +
      'G3de A3s B3e re | C4e re B3e re | A3e re G3e re | D3+C4e re G3+B3e re | C3de D3s E3q | D3q C3q | D3q D4e re | G3e rdq'
  },
  // ---------------------------------------------------------------- level 5
  {
    id: 'menuet-sol',
    title: 'Minuet in G',
    origin: 'C. Petzold, c. 1725 (Anna Magdalena Bach Notebook, BWV Anh. 114) · after the Mutopia Project edition, ornaments left out',
    level: 5,
    bpm: 84,
    keyFifths: 1,
    time: [3, 4],
    setup: 'G major: one sharp, F♯. Right hand: finger 5 on D5 to start, thumb on G4.',
    tips: [
      'Three beats in a bar (3/4): a minuet is a dance, lean a little on the first beat.',
      'Eighth notes nearly everywhere: practise hands apart first, very slowly.',
      'Bar 3: the hand moves (finger 3 on E5, then thumb on C5).',
      'Bars 9 to 16: like 1 to 8, with a different ending.'
    ],
    rh:
      'D5q@5 G4e@1 A4e B4e C5e | D5q G4q G4q | E5q@3 C5e@1 D5e E5e F#5e | G5q@5 G4q G4q | C5q@4 D5e C5e B4e A4e | B4q@3 C5e B4e A4e G4e | F#4q@1 G4e A4e B4e G4e | A4dh | ' +
      'D5q@5 G4e@1 A4e B4e C5e | D5q G4q G4q | E5q@3 C5e@1 D5e E5e F#5e | G5q@5 G4q G4q | C5q@4 D5e C5e B4e A4e | B4q@3 C5e B4e A4e G4e | A4q B4e A4e G4e F#4e | G4dh',
    lh: 'G3+B3+D4h A3q | B3dh | C4dh | B3dh | A3dh | G3dh | D4q B3q G3q | D4q D3e C4e B3e A3e | B3h A3q | G3q B3q G3q | C4dh | B3q C4e B3e A3e G3e | A3h F#3q | G3h B3q | C4q D4q D3q | G3h G2q'
  },
  {
    id: 'menuet-sol-mineur',
    title: 'Minuet in G minor',
    origin: 'C. Petzold (Anna Magdalena Bach Notebook, BWV Anh. 115) · after the Mutopia Project edition, ornaments left out',
    level: 5,
    bpm: 84,
    keyFifths: -2,
    time: [3, 4],
    setup: 'G minor: two flats in the key signature, B♭ and E♭. Right hand above C5, left hand around G3.',
    tips: [
      'The minor companion of the famous Minuet in G: same form, two parts of 16 bars.',
      'F♯ (the leading note of G minor) is written before the notes: it isn’t in the key signature.',
      'The first part ends in B♭ major (bar 16), the second goes back to G minor.'
    ],
    rh:
      'Bb5q A5q G5q | A5q D5q D5q | G5q G4e A4e Bb4e C5e | D5dh | Eb5q F5e Eb5e D5e C5e | D5q Eb5e D5e C5e Bb4e | C5q D5e C5e Bb4e C5e | A4dh | ' +
      'Bb5q A5q G5q | A5q D5q D5q | G5q G4e A4e Bb4e C5e | D5dh | F5q G5e F5e Eb5e D5e | Eb5q F5e Eb5e D5e C5e | D5q G5q C5q | D4+F4+Bb4dh | ' +
      'D5q Bb4e C5e D5e E5e | F5q G5q A5q | Bb5q G5e A5e Bb5e G5e | A5q G5e A5e F5q | F4e G4e A4e Bb4e C5e D5e | Eb5q D5q C5q | F5q Bb4q A4q | Bb4dh | ' +
      'G4q D5e C5e D5q | G4q Eb5e D5e Eb5q | G4e D5e F#4e C5e G4e Bb4e | A4h rq | D4e E4e F#4e G4e A4e Bb4e | C5q Bb4q A4q | Bb4e C5s D5s G4q F#4q | Bb3+D4+G4dh',
    lh:
      'G3dh | F3dh | Eb3dh | D3q D4e C4e Bb3e A3e | G3+Bb3h A3q | Bb3h G3q | A3q F#3q G3q | D3q D4e C4e Bb3e A3e | ' +
      'G3dh | F3dh | Eb3dh | D3q D4e C4e B3e A3e | B3+D4h G3q | C4q A3q F3q | Bb3q Eb3q F3+A3q | Bb3q Bb2h | ' +
      'Bb3dh | A3q G3q F3q | G3q E3q C3q | F3h rq | A3q G3q F3q | G3q F3q Eb3q | D3q Eb3q F3q | Bb2q D4q C4q | ' +
      'B3+D4dh | C4dh | Bb3q A3q G3q | D4q A3e G3e F#3e E3e | D3h rq | Eb3q D3q C3q | Bb2q C3q D3q | G3q G2h'
  },
  {
    id: 'schumann-cavalier',
    title: 'The Wild Horseman (Album for the Young No. 8)',
    origin: 'R. Schumann, Op. 68 No. 8 · after the Mutopia Project edition, without the repeats',
    level: 5,
    bpm: 96,
    keyFifths: 0,
    time: [6, 8],
    pickup: 0.5,
    setup: 'A minor. 6/8 time. Right hand around A4, left hand an octave lower.',
    tips: [
      'Fast 6/8: feel two big beats per bar, at a gallop.',
      'It starts with a one-eighth pickup (E).',
      'In the middle (bars 17 to 24), the melody moves to the left hand while the right plays chords in F major.'
    ],
    rh:
      'E4e | A4e E4e A4e C5e A4e C5e | E5e C5e F5e E5e C5e A4e | B4e G#4e C5e B4e G#4e E4e | A4e E4e C5e B4e re E4e | A4e E4e A4e C5e A4e C5e | E5e C5e F5e E5e C5e A4e | B4e G#4e C5e B4e G#4e E4e | ' +
      'A4e E4e G#4e A4e rq | C4+F4+A4e rq C4+F4+A4e rq | F4+A4q F4+A4e F4+A4e rq | E4+G4+C5q E4+G4+C5e E4+G4+C5e rq | F4+A4+C5e A4e F4e E4+G4e rq | C4+F4+A4e rq C4+F4+A4e rq | F4+A4q F4+A4e F4+A4e rq | E4+G4+C5q E4+G4+C5e E4+G4+C5e rq | ' +
      'C4+F4+A4e re C4+G4e F4e re E4e | A4e E4e A4e C5e A4e C5e | E5e C5e F5e E5e C5e A4e | B4e G#4e C5e B4e G#4e E4e | A4e E4e C5e B4e re E4e | A4e E4e A4e C5e A4e C5e | E5e C5e F5e E5e C5e A4e | B4e G#4e C5e B4e G#4e E4e | ' +
      'A4e E4e G#4e A4e rq',
    lh:
      're | A3+C4e rq A3+C4+E4e rq | A3+C4+E4q A3+D4+F4e A3+C4+E4e rq | E3+G#3+B3q E3+A3+C4e E3+G#3+B3e rq | A3+C4e re A3+C4e E3+G#3+B3e rq | A3+C4e rq A3+C4+E4e rq | A3+C4+E4q A3+D4+F4e A3+C4+E4e rq | E3+G#3+B3q E3+A3+C4e E3+G#3+B3e rq | ' +
      'A3+C4e re E3+B3e A3+C4e re C3e | F3e C3e F3e A3e F3e A3e | C4e A3e D4e C4e A3e F3e | G3e E3e A3e G3e E3e C3e | F3e C3e A3e C3+G3e re C3e | F3e C3e F3e A3e F3e A3e | C4e A3e D4e C4e A3e F3e | G3e E3e A3e G3e E3e C3e | ' +
      'F3e C3e E3e F3e rq | A3+C4e rq A3+C4+E4e rq | A3+C4+E4q A3+D4+F4e A3+C4+E4e rq | E3+G#3+B3q E3+A3+C4e E3+G#3+B3e rq | A3+C4e re A3+C4e E3+G#3+B3e rq | A3+C4e rq A3+C4+E4e rq | A3+C4+E4q A3+D4+F4e A3+C4+E4e rq | E3+G#3+B3q E3+A3+C4e E3+G#3+B3e rq | ' +
      'A3+C4e re E3+B3e A3+C4e rq'
  },
  {
    id: 'burgmuller-arabesque',
    title: 'Arabesque (25 Études Op. 100 No. 2)',
    origin: 'F. Burgmüller, Op. 100 No. 2 · after the Mutopia Project edition, without the repeats',
    level: 5,
    bpm: 88,
    keyFifths: 0,
    time: [2, 4],
    setup: 'A minor. 2/4 time. Right hand: thumb on A4 for the first group of sixteenths.',
    tips: [
      'Two bars of introduction in the left hand alone, then the sixteenth-note runs on the right.',
      'Each group of four sixteenths ends on a short eighth: lift the hand slightly.',
      'In the middle, the runs move to the left hand.'
    ],
    rh:
      'rh | rh | A4s B4s C5s B4s A4e re | A4s B4s C5s D5s E5e re | D5s E5s F5s G5s A5e re | A5s B5s C6s D6s E6e re | re E5e E5e F5e | D5e re D5q~ | ' +
      'D5e G5e D5e E5e | C5q C6e re | E5dq B4e | C5dq A4e | E5dq B4e | C5dq A4e | A5dq E5e | F5dq E5e | ' +
      'D5e C5e B4e A4e | G#4q E5q | A4s B4s C5s B4s A4e re | A4s B4s C5s D5s E5e re | D5s E5s F5s G5s A5e re | A5s B5s C6s D6s E6e re | re B4e B4e C5e | A4q E5q~ | ' +
      'E5e B4e B4e C5e | A4s B4s C5s B4s A4e re | D5s E5s F5s G5s A5e re | A5s B5s C6s B5s A5e re | D6s E6s F6s G6s A6e re | E4s D4s C4s B3s A3e re | C5+A5h',
    lh:
      'A3+C4+E4q A3+C4+E4q | A3+C4+E4q A3+C4+E4q | A3+C4+E4q A3+C4+E4q | A3+C4+E4q A3+C4+E4q | A3+D4+F4q A3+D4+F4q | A3+C4+E4q A3+C4+E4q | G3+C4+E4q G3+C4+E4q | G3+B3+F4q G3+B3+F4q | ' +
      'G3+B3+F4q G3+B3+F4q | C4+E4dq re | G#3s A3s B3s A3s G#3e re | A3s B3s C4s D4s E4e re | G#3s A3s B3s A3s G#3e re | A3s B3s C4s D4s E4e re | C#4s D4s E4s D4s C#4e re | D4s E4s F4s G4s A4e G4e | ' +
      'F4e E4e D4e D#4e | E4e D4e C4e B3e | A3+C4+E4q A3+C4+E4q | A3+C4+E4q A3+C4+E4q | A3+D4+F4q A3+D4+F4q | A3+C4+E4q A3+C4+E4q | A3+D4+E4q A3+D4+E4q | A3+C4+E4q A3+C4+E4q | ' +
      'A3+D4+E4q A3+D4+E4q | A3+C4+E4q A3+C4+E4q | A3+D4+F4q A3+D4+F4q | A3+C4+E4q A3+C4+E4q | A3+D4+F4q A3+D4+F4q | E3s D3s C3s B2s A2e re | A3+E4h'
  },
  {
    id: 'burgmuller-progres',
    title: 'Progress (25 Études Op. 100 No. 6)',
    origin: 'F. Burgmüller, Op. 100 No. 6 · after the Mutopia Project edition, with the da capo',
    level: 5,
    bpm: 80,
    keyFifths: 0,
    setup: 'C major. Both hands start on E and C, in parallel scales.',
    tips: [
      'Sixteenth-note scales in both hands: thumb crossings as in the Technique section.',
      'After bar 16, go back to the start until “Fine” (bar 8): written out in full here.'
    ],
    rh:
      'E4e F4s G4s A4s B4s C5s D5s E5e B4e C5e A4e | G4e A4s B4s C5s D5s E5s F5s G5e F#5e G5e E5e | F5e D6e D5e B5e B4e G5e F5e D5e | C5+E5w | E4e F4s G4s A4s B4s C5s D5s E5e B4e C5e A4e | G4e A4s B4s C5s D5s E5s F5s G5e F#5e G5e E5e | F5e D6e D5e B5e B4e G5e F5e D5e | C5e D5s E5s F5s G5s A5s B5s C6q rq | ' +
      're C6e E6e A5e C6e E5e A5e C5e | D5+F5w | re B5e D6e G5e B5e D5e G5e B4e | C5+E5w | re E4e F4e E4e F#4e E4e G#4e E4e | A4e E4e B4e E4e C5e E4e A4e E4e | G#4e E5e B4e E5e C5e E5e A4e E5e | re E5q E5q E5q E5e | ' +
      'E4e F4s G4s A4s B4s C5s D5s E5e B4e C5e A4e | G4e A4s B4s C5s D5s E5s F5s G5e F#5e G5e E5e | F5e D6e D5e B5e B4e G5e F5e D5e | C5+E5w | E4e F4s G4s A4s B4s C5s D5s E5e B4e C5e A4e | G4e A4s B4s C5s D5s E5s F5s G5e F#5e G5e E5e | F5e D6e D5e B5e B4e G5e F5e D5e | C5e D5s E5s F5s G5s A5s B5s C6q rq',
    lh:
      'C3e D3s E3s F3s G3s A3s B3s C4e G#3e A3e F3e | E3e F3s G3s A3s B3s C4s D4s E4e D#4e E4e C4e | G3+D4w | C4e E4e A3e C4e G3e C4e E3e C4e | C3e D3s E3s F3s G3s A3s B3s C4e G#3e A3e F3e | E3e F3s G3s A3s B3s C4s D4s E4e D#4e E4e C4e | G3+D4dh G3+B3q | C4e B3s A3s G3s F3s E3s D3s C3q rq | ' +
      'A3+C4w | re D4e F4e A3e D4e F3e A3e D3e | G3+B3w | re C4e E4e G3e C4e E3e G3e C3e | E3h rq D4q | C4q G#3q A3q C4q | B3q G#3q A3q C4q | E4q E4q E4q E4q | ' +
      'C3e D3s E3s F3s G3s A3s B3s C4e G#3e A3e F3e | E3e F3s G3s A3s B3s C4s D4s E4e D#4e E4e C4e | G3+D4w | C4e E4e A3e C4e G3e C4e E3e C4e | C3e D3s E3s F3s G3s A3s B3s C4e G#3e A3e F3e | E3e F3s G3s A3s B3s C4s D4s E4e D#4e E4e C4e | G3+D4dh G3+B3q | C4e B3s A3s G3s F3s E3s D3s C3q rq'
  }
];

const LEN: Record<string, number> = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25, dq: 1.5, dh: 3, de: 0.75 };
const STEP: Record<string, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
const SEMI = [0, 2, 4, 5, 7, 9, 11];

interface Tok {
  midi: number | null;
  step: number;
  alter: number;
  octave: number;
  dur: number;
  finger?: number;
  /** Other notes struck with this one (a chord), low to high. */
  with?: Tok[];
  /** Tied to the next note of the same hand. */
  tie?: boolean;
}

function parseTok(t: string): Tok {
  if (t.endsWith('~')) return { ...parseTok(t.slice(0, -1)), tie: true };
  if (t.includes('+')) {
    const parts = t.split('+');
    const last = parseTok(parts[parts.length - 1]);
    const others = parts.slice(0, -1).map((p) => parseTok(`${p}${Object.keys(LEN).find((k) => LEN[k] === last.dur)}`));
    const all = [...others, last].sort((a, b) => (a.midi ?? 0) - (b.midi ?? 0));
    return { ...all[0], dur: last.dur, finger: last.finger, with: all.slice(1) };
  }
  const rest = /^r(dq|dh|de|w|h|q|e|s)$/.exec(t);
  if (rest) return { midi: null, step: 0, alter: 0, octave: 4, dur: LEN[rest[1]] };
  const m = /^([A-G])([#b]?)(\d)(dq|dh|de|w|h|q|e|s)(?:@([1-5]))?$/.exec(t);
  if (!m) throw new Error(`Bad note token: ${t}`);
  const step = STEP[m[1]];
  const alter = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  const octave = Number(m[3]);
  return { midi: (octave + 1) * 12 + SEMI[step] + alter, step, alter, octave, dur: LEN[m[4]], finger: m[5] ? Number(m[5]) : undefined };
}

export function parseHand(src: string): Tok[][] {
  return src.split('|').map((bar) => bar.trim().split(/\s+/).filter(Boolean).map(parseTok));
}

export const beatsPerBar = (p: Piece): number => ((p.time ?? [4, 4])[0] * 4) / (p.time ?? [4, 4])[1];

export type PieceHands = 'rh' | 'lh' | 'both';

/** Build a score for one hand or both. One hand alone gets its own single staff. */
export function pieceScore(p: Piece, hands: PieceHands): Score {
  if (p.imported) return importedScore(p, hands);
  const rh = parseHand(p.rh);
  const lh = parseHand(p.lh);
  const grand = hands === 'both';
  const time = p.time ?? [4, 4];
  let start = 0;
  // A tie carries on from bar to bar, one flag per hand.
  const tied: Record<number, boolean> = {};
  const measures: Measure[] = rh.map((_, i) => {
    const notes: NoteItem[] = [];
    const length = Math.max(...[rh[i], lh[i]].map((bar) => (bar ?? []).reduce((a, t) => a + t.dur, 0)));
    const add = (bar: Tok[] | undefined, staff: number) => {
      let t = start;
      for (const k of bar ?? []) {
        const spell = k.midi === null ? spellOfMidi(60) : { step: k.step, alter: k.alter, octave: k.octave };
        const dotted = k.dur === 1.5 || k.dur === 3 || k.dur === 0.75;
        // A whole bar of silence is written as a whole rest, whatever the time signature.
        const fullBarRest = k.midi === null && Math.abs(k.dur - length) < 1e-9 && bar!.length === 1;
        const base = fullBarRest ? 4 : dotted ? (k.dur * 2) / 3 : k.dur;
        const dots = dotted && !fullBarRest ? 1 : 0;
        const n = makeNote({ beat: t, dur: k.dur, base, dots, staff, rest: k.midi === null, midi: k.midi ?? 60, spell, finger: k.finger });
        n.tieStop = !!tied[staff] && k.midi !== null;
        n.tieStart = !!k.tie && k.midi !== null;
        tied[staff] = n.tieStart;
        notes.push(n);
        for (const c of k.with ?? []) {
          notes.push(makeNote({ beat: t, dur: k.dur, base, dots, staff, midi: c.midi!, spell: { step: c.step, alter: c.alter, octave: c.octave }, chord: true }));
        }
        t += k.dur;
      }
    };
    if (hands !== 'lh') add(rh[i], 0);
    if (hands !== 'rh') add(lh[i], grand ? 1 : 0);
    const m: Measure = { number: i + 1, startBeat: start, length, key: p.keyFifths, keyChange: i === 0, time: i === 0 ? time : null, notes };
    start += length;
    return m;
  });
  const score: Score = {
    title: p.title,
    bpm: p.bpm,
    measures,
    infinite: false,
    staves: grand ? 2 : 1,
    clefs: grand ? ['G', p.lhClef ?? 'F'] : [hands === 'lh' ? p.lhClef ?? 'F' : 'G']
  };
  computeTies(score);
  return score;
}

/**
 * An imported piece for one hand or both. A one-staff file has only one hand:
 * every stage plays that staff.
 */
function importedScore(p: Piece, hands: PieceHands): Score {
  const src = p.imported!;
  const two = src.staves === 2;
  const keep = (staff: number) => !two || hands === 'both' || (hands === 'rh' ? staff === 0 : staff === 1);
  const grand = two && hands === 'both';
  const measures: Measure[] = src.measures.map((m) => ({
    ...m,
    notes: m.notes.filter((n) => keep(n.staff)).map((n) => ({ ...n, staff: grand ? n.staff : 0, tieTarget: null }))
  }));
  const clefs = grand ? src.clefs : [two ? src.clefs[hands === 'lh' ? 1 : 0] ?? 'G' : src.clefs[0] ?? 'G'];
  const score: Score = { title: p.title, bpm: p.bpm, measures, infinite: false, staves: grand ? 2 : 1, clefs };
  computeTies(score);
  return score;
}

/** Pieces imported by the user, kept in memory once loaded from storage. */
let IMPORTED: Piece[] = [];

export function setImportedPieces(list: Piece[]): void {
  IMPORTED = list;
}

export function importedPieces(): Piece[] {
  return IMPORTED;
}

/** The library and the user's own pieces. */
export function allPieces(): Piece[] {
  return [...PIECES, ...IMPORTED];
}

export function pieceById(id: string): Piece | undefined {
  return allPieces().find((p) => p.id === id);
}

const n16 = (ns: { base: number }[]) => ns.some((n) => n.base <= 0.25);

/** What makes a piece harder, as short labels for the library. */
export function pieceTags(p: Piece): string[] {
  if (p.imported) {
    const ns = p.imported.measures.flatMap((m) => m.notes).filter((n) => !n.rest);
    const out: string[] = [];
    if (p.keyFifths > 0) out.push(`${p.keyFifths} sharp${p.keyFifths > 1 ? 's' : ''}`);
    if (p.keyFifths < 0) out.push(`${-p.keyFifths} flat${p.keyFifths < -1 ? 's' : ''}`);
    if (p.time && p.time[0] !== 4) out.push(`${p.time[0]}/${p.time[1]}`);
    if (p.pickup) out.push('pickup');
    if (ns.some((n) => n.base <= 0.5)) out.push(n16(ns) ? 'sixteenths' : 'eighths');
    if (ns.some((n) => n.dots)) out.push('dotted notes');
    if (ns.some((n) => n.chord)) out.push('chords');
    if (ns.some((n) => n.tieStart)) out.push('ties');
    if (p.imported.staves === 1) out.push('one staff');
    return out;
  }
  const toks = [...parseHand(p.rh), ...parseHand(p.lh)].flat();
  const tags: string[] = [];
  if (p.keyFifths > 0) tags.push(`${p.keyFifths} sharp${p.keyFifths > 1 ? 's' : ''}`);
  if (p.keyFifths < 0) tags.push(`${-p.keyFifths} flat${p.keyFifths < -1 ? 's' : ''}`);
  if (p.time && p.time[0] !== 4) tags.push(`${p.time[0]}/${p.time[1]}`);
  if (p.pickup) tags.push('pickup');
  if (toks.some((t) => t.dur === 0.5)) tags.push('eighths');
  if (toks.some((t) => t.dur === 1.5 || t.dur === 3)) tags.push('dotted notes');
  if (toks.some((t) => t.with?.length)) tags.push('chords');
  if (toks.some((t) => t.tie)) tags.push('ties');
  const rhMidis = parseHand(p.rh).flat().map((t) => t.midi).filter((m): m is number => m !== null);
  const span = Math.max(...rhMidis) - Math.min(...rhMidis);
  if (span > 9) tags.push('hand moves');
  return tags;
}

/** The learning steps of a piece, from hands apart to full tempo. */
export interface PieceStage {
  id: string;
  label: string;
  hands: PieceHands;
  mode: 'wait' | 'rhythm';
  /** Fraction of the piece tempo (rhythm stages). */
  tempo?: number;
}

export const PIECE_STAGES: PieceStage[] = [
  { id: 'md', label: 'Right hand alone', hands: 'rh', mode: 'wait' },
  { id: 'mg', label: 'Left hand alone', hands: 'lh', mode: 'wait' },
  { id: 'ensemble', label: 'Hands together, no tempo', hands: 'both', mode: 'wait' },
  { id: 'lent', label: 'Hands together, slow tempo', hands: 'both', mode: 'rhythm', tempo: 0.75 },
  { id: 'tempo', label: 'Hands together, at tempo', hands: 'both', mode: 'rhythm', tempo: 1 }
];

/**
 * Bars that went wrong, worst first: `errorBeats` lists where something went
 * wrong (a wrong key, a hesitation, a missed or late note, a note let go early).
 */
export function weakBars(score: Score, errorBeats: number[]): number[] {
  const count = new Map<number, number>();
  for (const b of errorBeats) {
    const i = score.measures.findIndex((m) => b >= m.startBeat - 1e-9 && b < m.startBeat + m.length - 1e-9);
    if (i >= 0) count.set(i, (count.get(i) ?? 0) + 1);
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([i]) => i);
}

/**
 * The passage to loop: the worst bar, its weak neighbours (three bars at most),
 * and at least two bars so the way in or out of the hard spot is practised too.
 */
export function loopRange(score: Score, weak: number[]): [number, number] | null {
  if (!weak.length) return null;
  const set = new Set(weak);
  let a = weak[0];
  let b = weak[0];
  while (set.has(b + 1) && b - a < 2) b++;
  while (set.has(a - 1) && b - a < 2) a--;
  if (b === a) {
    if (b + 1 < score.measures.length) b++;
    else if (a > 0) a--;
  }
  return [a, b];
}

/** Bars a..b of a score as a score of their own, keeping the printed bar numbers. */
export function excerptScore(score: Score, a: number, b: number): Score {
  const time = score.measures.find((m) => m.time)?.time ?? [4, 4];
  const shift = score.measures[a].startBeat;
  const measures: Measure[] = score.measures.slice(a, b + 1).map((m, k) => ({
    ...m,
    number: k + 1,
    label: m.label ?? m.number,
    startBeat: m.startBeat - shift,
    keyChange: k === 0,
    time: k === 0 ? time : null,
    // A note tied in from before the excerpt is played, not held.
    notes: m.notes.map((n) => ({ ...n, beat: n.beat - shift, tieEnd: n.tieEnd - shift, tieTarget: null, tieStop: k === 0 && Math.abs(n.beat - m.startBeat) < 1e-9 ? false : n.tieStop }))
  }));
  const last = measures[measures.length - 1];
  for (const n of last.notes) if (n.tieStart && n.beat + n.dur >= last.startBeat + last.length - 1e-9) n.tieStart = false;
  const out: Score = { ...score, title: `${score.title} · bars ${measures[0].label}–${last.label}`, measures };
  computeTies(out);
  return out;
}
