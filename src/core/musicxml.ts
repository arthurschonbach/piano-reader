/**
 * Reads a MusicXML score (uncompressed .musicxml/.xml, or compressed .mxl)
 * into the app's own model, so an imported piece plays like any other.
 *
 * Kept: notes, rests, chords, voices, ties, dots, tuplets (by their real
 * length), fingerings, key and time signatures, clefs, p/f dynamics, tempo,
 * repeats with 1st/2nd endings (written out). Dropped: grace notes,
 * ornaments, D.C./D.S. jumps, anything beyond two staves.
 */
import { makeNote, midiOf, type Dyn, type Measure, type NoteItem } from './model';

export interface ImportedScore {
  title: string;
  composer: string;
  bpm: number;
  keyFifths: number;
  time: [number, number];
  pickup: number;
  staves: 1 | 2;
  clefs: string[];
  measures: Measure[];
}

const STEPS: Record<string, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
const TYPE_BEATS: Record<string, number> = {
  breve: 8, whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25, '32nd': 0.125, '64th': 0.0625
};

const kids = (el: Element, name: string): Element[] => [...el.children].filter((c) => c.localName === name);
const kid = (el: Element | null | undefined, name: string): Element | undefined => (el ? kids(el, name)[0] : undefined);
const text = (el: Element | null | undefined, name: string): string | undefined => kid(el, name)?.textContent?.trim() || undefined;
const num = (el: Element | null | undefined, name: string): number | undefined => {
  const t = text(el, name);
  const v = t === undefined ? NaN : Number(t);
  return Number.isFinite(v) ? v : undefined;
};
const round = (x: number) => Math.round(x * 1e6) / 1e6;

/** One part's bars, before the parts (staves) are merged and repeats written out. */
interface RawBar {
  number: string;
  length: number;
  implicit: boolean;
  key?: number;
  time?: [number, number];
  dynamic?: Dyn;
  /** Notes with their onset inside the bar, staff 0 or 1 (within this part). */
  notes: { at: number; n: NoteItem }[];
  repeatStart: boolean;
  repeatEnd: number; // 0 = none, else how many times the section is played
  ending?: number[];
}

interface RawPart {
  staves: number;
  clefs: string[];
  bars: RawBar[];
  bpm?: number;
}

function readPart(part: Element): RawPart {
  let divisions = 1;
  let staves = 1;
  const clefs: string[] = ['G', 'F'];
  let bpm: number | undefined;
  const bars: RawBar[] = [];
  // Voices numbered per staff in order of appearance (MusicXML often uses 1-4 and 5-8).
  const voiceIds = [new Map<string, number>(), new Map<string, number>()];

  for (const m of kids(part, 'measure')) {
    const bar: RawBar = {
      number: m.getAttribute('number') ?? String(bars.length + 1),
      length: 0,
      implicit: m.getAttribute('implicit') === 'yes',
      notes: [],
      repeatStart: false,
      repeatEnd: 0
    };
    let cursor = 0;
    let maxPos = 0;
    let lastOnset = 0;
    for (const el of [...m.children]) {
      switch (el.localName) {
        case 'attributes': {
          divisions = num(el, 'divisions') ?? divisions;
          staves = num(el, 'staves') ?? staves;
          const fifths = num(kid(el, 'key'), 'fifths');
          if (fifths !== undefined) bar.key = fifths;
          const t = kid(el, 'time');
          const beats = Number(text(t, 'beats')?.split('+')[0]);
          const type = num(t, 'beat-type');
          if (t && Number.isFinite(beats) && type) bar.time = [beats, type];
          for (const c of kids(el, 'clef')) {
            const i = Number(c.getAttribute('number') ?? 1) - 1;
            const sign = text(c, 'sign');
            if (i >= 0 && i < 2 && (sign === 'G' || sign === 'F')) clefs[i] = sign;
          }
          break;
        }
        case 'backup':
          cursor -= (num(el, 'duration') ?? 0) / divisions;
          break;
        case 'forward':
          cursor += (num(el, 'duration') ?? 0) / divisions;
          maxPos = Math.max(maxPos, cursor);
          break;
        case 'direction': {
          const dyn = el.querySelector('dynamics');
          const d = dyn?.firstElementChild?.localName;
          if (d && /^(p+|mp)$/.test(d)) bar.dynamic ??= 'p';
          else if (d && /^(f+|mf|sf|sfz|fz)$/.test(d)) bar.dynamic ??= 'f';
          const tempo = Number(kid(el, 'sound')?.getAttribute('tempo'));
          if (tempo > 0) bpm ??= tempo;
          const pm = Number(el.querySelector('metronome per-minute')?.textContent);
          if (pm > 0) bpm ??= pm;
          break;
        }
        case 'sound': {
          const tempo = Number(el.getAttribute('tempo'));
          if (tempo > 0) bpm ??= tempo;
          break;
        }
        case 'barline': {
          const rep = kid(el, 'repeat');
          if (rep?.getAttribute('direction') === 'forward') bar.repeatStart = true;
          if (rep?.getAttribute('direction') === 'backward') bar.repeatEnd = Number(rep.getAttribute('times') ?? 2) || 2;
          const end = kid(el, 'ending');
          if (end && end.getAttribute('type') === 'start') {
            bar.ending = (end.getAttribute('number') ?? '1').split(/[,\s]+/).map(Number).filter((x) => x > 0);
          }
          break;
        }
        case 'note': {
          if (kid(el, 'grace') || kid(el, 'cue')) break;
          const chord = !!kid(el, 'chord');
          const dur = round((num(el, 'duration') ?? 0) / divisions);
          const at = round(chord ? lastOnset : cursor);
          if (!chord) {
            lastOnset = cursor;
            cursor += dur;
            maxPos = Math.max(maxPos, cursor);
          }
          const rest = kid(el, 'rest');
          if (rest && el.getAttribute('print-object') === 'no') break;
          if (dur <= 0) break;
          const staff = Math.min(1, Math.max(0, (num(el, 'staff') ?? 1) - 1));
          const vKey = text(el, 'voice') ?? '1';
          const vMap = voiceIds[staff];
          if (!vMap.has(vKey)) vMap.set(vKey, vMap.size + 1);
          const voice = vMap.get(vKey)!;
          const dots = kids(el, 'dot').length;
          const type = text(el, 'type');
          // A whole-bar rest has no type: drawn as a whole rest whatever the metre.
          const base = type && TYPE_BEATS[type] ? TYPE_BEATS[type] : rest ? 4 : dur;
          const finger = Number(el.querySelector('notations technical fingering')?.textContent);
          let n: NoteItem;
          if (rest) {
            n = makeNote({ beat: 0, dur, base, dots, staff, voice, rest: true, midi: 60 });
          } else {
            const p = kid(el, 'pitch');
            if (!p) break;
            const spell = { step: STEPS[text(p, 'step') ?? 'C'] ?? 0, alter: Math.round(num(p, 'alter') ?? 0), octave: num(p, 'octave') ?? 4 };
            n = makeNote({
              beat: 0, dur, base, dots, staff, voice, chord, spell, midi: midiOf(spell),
              printed: text(el, 'accidental') ?? null,
              finger: finger >= 1 && finger <= 5 ? finger : undefined
            });
            const ties = kids(el, 'tie').map((t) => t.getAttribute('type'));
            n.tieStart = ties.includes('start');
            n.tieStop = ties.includes('stop');
          }
          bar.notes.push({ at, n });
          break;
        }
      }
    }
    bar.length = round(maxPos);
    bars.push(bar);
  }
  return { staves: Math.min(2, staves), clefs, bars, bpm };
}

/** The bar order once repeats and 1st/2nd endings are written out. */
export function playOrder(bars: Pick<RawBar, 'repeatStart' | 'repeatEnd' | 'ending'>[]): number[] {
  const out: number[] = [];
  let start = 0;
  let pass = 1;
  let i = 0;
  let guard = 0;
  while (i < bars.length && guard++ < 10000) {
    const b = bars[i];
    if (b.repeatStart && pass === 1) start = i;
    // An ending for another pass: skip the bars until the next ending (or its end).
    if (b.ending && !b.ending.includes(pass)) {
      let j = i + 1;
      while (j < bars.length && !bars[j].ending && !bars[j - 1].repeatEnd) j++;
      i = j;
      continue;
    }
    out.push(i);
    // Past the last ending (2nd, 3rd…): the repeat is over.
    if (b.ending && pass > 1 && !b.ending.includes(1) && !b.repeatEnd) {
      pass = 1;
      start = i + 1;
      i++;
      continue;
    }
    if (b.repeatEnd && pass < b.repeatEnd) {
      pass++;
      i = start;
      continue;
    }
    if (b.repeatEnd) {
      pass = 1;
      start = i + 1;
    }
    i++;
  }
  return out;
}

export function parseMusicXml(xml: string, fileName = ''): ImportedScore {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Ce fichier n’est pas du XML lisible.');
  const root = doc.documentElement;
  if (root.localName === 'score-timewise') throw new Error('Format « timewise » non pris en charge : exporte la partition en MusicXML standard (partwise).');
  if (root.localName !== 'score-partwise') throw new Error('Ce n’est pas une partition MusicXML.');

  const parts = kids(root, 'part').map(readPart).filter((p) => p.bars.some((b) => b.notes.some((x) => !x.n.rest)));
  if (!parts.length) throw new Error('Aucune note trouvée dans ce fichier.');
  // A piano part on two staves; or two one-staff parts (right hand, left hand); or a lone melody.
  const piano = parts.find((p) => p.staves === 2);
  const used: { part: RawPart; staffShift: number }[] = piano
    ? [{ part: piano, staffShift: 0 }]
    : parts.length >= 2
      ? [{ part: parts[0], staffShift: 0 }, { part: parts[1], staffShift: 1 }]
      : [{ part: parts[0], staffShift: 0 }];
  const staves: 1 | 2 = piano || parts.length >= 2 ? 2 : 1;
  const clefs = piano ? piano.clefs.slice(0, 2) : staves === 2 ? [parts[0].clefs[0], parts[1].clefs[0]] : [parts[0].clefs[0]];

  const lead = used[0].part.bars;
  const order = playOrder(lead);
  const measures: Measure[] = [];
  let start = 0;
  let key = 0;
  let time: [number, number] = [4, 4];
  let firstTime: [number, number] | null = null;
  let firstKey: number | null = null;
  for (const bi of order) {
    const barsHere = used.map((u) => u.part.bars[bi]).filter(Boolean);
    const b0 = barsHere[0];
    const keyChanged = b0.key !== undefined && b0.key !== key;
    if (b0.key !== undefined) key = b0.key;
    const timeChanged = !!b0.time && (b0.time[0] !== time[0] || b0.time[1] !== time[1]);
    if (b0.time) time = b0.time;
    firstKey ??= key;
    firstTime ??= time;
    const length = Math.max(...barsHere.map((b) => b.length), 0) || (time[0] * 4) / time[1];
    const notes: NoteItem[] = [];
    for (const u of used) {
      const b = u.part.bars[bi];
      if (!b) continue;
      // Two one-staff parts: the second part is the left hand's staff.
      for (const { at, n } of b.notes) notes.push({ ...n, beat: round(start + at), tieEnd: round(start + at + n.dur), staff: piano ? n.staff : u.staffShift });
    }
    const first = measures.length === 0;
    const num = Number(b0.number);
    measures.push({
      number: measures.length + 1,
      label: Number.isFinite(num) && num !== measures.length + 1 ? num : undefined,
      startBeat: round(start),
      length,
      key,
      keyChange: first || keyChanged,
      time: first || timeChanged ? time : null,
      notes,
      dynamic: barsHere.map((b) => b.dynamic).find((d) => d)
    });
    start += length;
  }
  if (!measures.length) throw new Error('Aucune mesure trouvée dans ce fichier.');

  const full = ((firstTime ?? [4, 4])[0] * 4) / (firstTime ?? [4, 4])[1];
  const pickup = measures.length > 1 && measures[0].length < full - 1e-6 ? measures[0].length : 0;
  const work = root.querySelector('work > work-title')?.textContent?.trim();
  const movement = root.querySelector('movement-title')?.textContent?.trim();
  const credit = [...root.querySelectorAll('credit credit-words')].map((c) => c.textContent?.trim() ?? '').find((t) => t.length > 1);
  const composer = root.querySelector('identification > creator[type="composer"]')?.textContent?.trim() ?? '';
  const fallback = fileName.replace(/\.(mxl|musicxml|xml)$/i, '').replace(/[_-]+/g, ' ').trim();
  const bpm = Math.round(used[0].part.bpm ?? 80);
  return {
    title: movement || work || credit || fallback || 'Morceau importé',
    composer,
    bpm: Math.max(30, Math.min(200, bpm)),
    keyFifths: firstKey ?? 0,
    time: firstTime ?? [4, 4],
    pickup,
    staves,
    clefs,
    measures
  };
}

/** The MusicXML inside a compressed .mxl file (a zip). */
export async function unzipMxl(buf: ArrayBuffer): Promise<string> {
  const v = new DataView(buf);
  // End of central directory: the last 22+ bytes.
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Fichier .mxl illisible (zip invalide).');
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const entries: { name: string; method: number; size: number; offset: number }[] = [];
  const dec = new TextDecoder();
  for (let k = 0; k < count; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const offset = v.getUint32(p + 42, true);
    entries.push({ name: dec.decode(new Uint8Array(buf, p + 46, nameLen)), method, size, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  const read = async (e: (typeof entries)[number]): Promise<string> => {
    const lh = e.offset;
    const start = lh + 30 + v.getUint16(lh + 26, true) + v.getUint16(lh + 28, true);
    const data = new Uint8Array(buf, start, e.size);
    if (e.method === 0) return dec.decode(data);
    if (e.method !== 8) throw new Error('Compression .mxl non prise en charge.');
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(stream).text();
  };
  const container = entries.find((e) => e.name === 'META-INF/container.xml');
  let target: (typeof entries)[number] | undefined;
  if (container) {
    const path = /full-path="([^"]+)"/.exec(await read(container))?.[1];
    target = entries.find((e) => e.name === path);
  }
  target ??= entries.find((e) => !e.name.startsWith('META-INF/') && /\.(xml|musicxml)$/i.test(e.name));
  if (!target) throw new Error('Aucune partition dans ce fichier .mxl.');
  return read(target);
}

/** A picked file, whatever its kind, as MusicXML text. */
export async function readScoreFile(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  // "PK": a zip, i.e. a compressed .mxl.
  if (head[0] === 0x50 && head[1] === 0x4b) return unzipMxl(buf);
  return new TextDecoder().decode(buf);
}
