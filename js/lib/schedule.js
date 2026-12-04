import { sameDay } from './util.js';

const MIN = 60_000;
const STEP = 5 * MIN;

/** Timestamp for "HH:MM" on the same calendar day as `day`, or NaN. */
function atClock(day, hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || '');
  if (!m) return NaN;
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), +m[1], +m[2]).getTime();
}

/**
 * When a timed todo is finished before its slot ends, pull the later timed
 * todos of that day earlier into the freed time.
 *
 * - A todo's slot runs from its remindAt to the next timed todo of the day.
 * - Freed time starts at the later of the slot start and now (rounded up to
 *   5 minutes), so finishing a future block early frees its whole slot.
 * - The break (default 12:00–13:00) is skipped: time is shifted in working
 *   minutes, so a block never lands inside it.
 * - Todos marked `fixed` stay put, and so does everything after the first one.
 *
 * Returns { todos, minutes, moved } — `minutes` is 0 when nothing changed.
 */
export function shiftAfterDone(todos, doneId, { now = Date.now(), breakStart = '12:00', breakEnd = '13:00' } = {}) {
  const none = { todos, minutes: 0, moved: [] };
  const done = todos.find((t) => t.id === doneId);
  if (!done?.remindAt) return none;

  const day = new Date(done.remindAt);
  if (!sameDay(day, new Date(now))) return none;

  const timed = todos.filter((t) => t.remindAt && sameDay(new Date(t.remindAt), day));
  const later = timed.filter((t) => t.remindAt > done.remindAt).map((t) => t.remindAt);
  if (!later.length) return none;
  const slotEnd = Math.min(...later);

  const anchor = Math.max(done.remindAt, Math.ceil(now / STEP) * STEP);
  if (anchor >= slotEnd) return none;

  let bs = atClock(day, breakStart);
  let be = atClock(day, breakEnd);
  if (!(bs < be)) { bs = Infinity; be = Infinity; }
  const len = be - bs || 0;
  const work = (t) => t - Math.min(Math.max(Math.min(t, be) - bs, 0), len);
  const unwork = (w) => (w < bs ? w : w + len);

  const freed = work(slotEnd) - work(anchor);
  if (freed < STEP) return none;

  const fixedTimes = timed.filter((t) => t.fixed && t.remindAt >= slotEnd).map((t) => t.remindAt);
  const barrier = fixedTimes.length ? Math.min(...fixedTimes) : Infinity;

  const moved = [];
  const next = todos.map((t) => {
    if (t.done || t.fixed || !t.remindAt || !sameDay(new Date(t.remindAt), day)) return t;
    if (t.remindAt < slotEnd || t.remindAt >= barrier) return t;
    const remindAt = unwork(work(t.remindAt) - freed);
    moved.push(t.id);
    return { ...t, remindAt, reminded: false };
  });
  if (!moved.length) return none;
  return { todos: next, minutes: Math.round(freed / MIN), moved };
}
