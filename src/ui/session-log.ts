/**
 * Which parts of today's session are done, for the home screen's tracker
 * rows and to pick the session up where it stopped. Kept on its own key,
 * apart from the progress data (whose format doesn't change), and only for
 * the current day.
 */
import type { Activity } from '../curriculum/coach';
import { dayKey } from '../progress/store';

const KEY = 'piano-reader:session-log:v1';

/** The same activity gets the same key all day long, even if the plan is rebuilt. */
export function activityKey(a: Activity): string {
  switch (a.kind) {
    case 'lesson':
      return `lesson:${a.lessonId}:${a.review ? 'r' : 'n'}`;
    case 'piece':
      return `piece:${a.pieceId}:${a.stage}:${a.review ? 'r' : 'n'}`;
    case 'technique':
      return `technique:${a.drillId}`;
    case 'loop':
      return `loop:${a.pieceId}`;
    default:
      return a.kind;
  }
}

function read(now = Date.now()): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { day: string; done: string[] } | null;
    return raw && raw.day === dayKey(now) ? new Set(raw.done) : new Set();
  } catch {
    return new Set();
  }
}

export function doneToday(now = Date.now()): Set<string> {
  return read(now);
}

export function markDone(a: Activity, now = Date.now()): void {
  const done = read(now);
  done.add(activityKey(a));
  try {
    localStorage.setItem(KEY, JSON.stringify({ day: dayKey(now), done: [...done] }));
  } catch {
    // a nicety: without it the rows just don't show their state
  }
}

/** Rough minutes per part, for the tracker's duration column. */
export function minutesOf(a: Activity): number {
  switch (a.kind) {
    case 'flash':
      return 2;
    case 'technique':
    case 'sight':
    case 'loop':
    case 'ear':
      return 3;
    case 'lesson':
    case 'piece':
      return a.review ? 4 : 6;
  }
}

/** The short type shown in the tracker's second column. */
export function kindLabel(a: Activity): string {
  switch (a.kind) {
    case 'flash':
      return 'Warm-up';
    case 'technique':
      return 'Technique';
    case 'sight':
      return 'Sight';
    case 'loop':
      return 'Loop';
    case 'ear':
      return 'Ear';
    case 'lesson':
      return a.review ? 'Review' : 'Lesson';
    case 'piece':
      return a.review ? 'Review' : 'Piece';
  }
}
