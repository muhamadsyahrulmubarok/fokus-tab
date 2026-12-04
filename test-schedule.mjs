import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const lib = pathToFileURL(process.argv[2]).href;
const { shiftAfterDone } = await import(lib);

const T = (hhmm, day = 27) => {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2026, 10, day, h, m).getTime();
};
const hm = (ts) => new Date(ts).toTimeString().slice(0, 5);

const plan = () => [
  { id: 'cek', text: 'Cek', remindAt: T('08:30'), done: true },
  { id: '192', text: '#192', remindAt: T('08:45'), done: false },
  { id: '258', text: '↳ #258', remindAt: null, done: false },
  { id: '185', text: '#185', remindAt: T('10:15'), done: false },
  { id: '568', text: '#568', remindAt: T('13:00'), done: false },
  { id: '218', text: '#218', remindAt: T('14:30'), done: false },
  { id: '629', text: '#629', remindAt: T('15:30'), done: false },
  { id: 'buf', text: 'buffer', remindAt: T('16:00'), done: false },
  { id: 'upd', text: 'update', remindAt: T('16:30'), done: false, fixed: true },
  { id: 'rek', text: 'rekap', remindAt: T('16:45'), done: false, fixed: true },
  { id: '599', text: '#599', remindAt: null, done: false },
];
const finish = (list, id) => list.map((t) => (t.id === id ? { ...t, done: true } : t));
const times = (list) => Object.fromEntries(list.filter((t) => t.remindAt).map((t) => [t.id, hm(t.remindAt)]));

let r;

// 1. #192 finished at 09:30 → 45 min freed; afternoon blocks jump over the break.
r = shiftAfterDone(finish(plan(), '192'), '192', { now: T('09:30') });
assert.equal(r.minutes, 45);
assert.deepEqual(times(r.todos), { cek: '08:30', 192: '08:45', 185: '09:30', 568: '11:15', 218: '13:45', 629: '14:45', buf: '15:15', upd: '16:30', rek: '16:45' });
assert.equal(r.todos.find((t) => t.id === '258').remindAt, null);

// 2. Finished at 09:32 → start rounds up to 09:35 (40 min).
r = shiftAfterDone(finish(plan(), '192'), '192', { now: T('09:32') });
assert.equal(r.minutes, 40);
assert.equal(times(r.todos)['185'], '09:35');

// 3. Finished late (after the slot ended) → nothing moves.
r = shiftAfterDone(finish(plan(), '192'), '192', { now: T('10:20') });
assert.equal(r.minutes, 0);

// 4. Block right before the break: freed time ends at 12:00, not 13:00.
r = shiftAfterDone(finish(plan(), '185'), '185', { now: T('10:30') });
assert.equal(r.minutes, 90);
assert.deepEqual(times(r.todos), { cek: '08:30', 192: '08:45', 185: '10:15', 568: '10:30', 218: '13:00', 629: '14:00', buf: '14:30', upd: '16:30', rek: '16:45' });

// 5. A future block finished ahead of time frees its whole slot.
r = shiftAfterDone(finish(plan(), '218'), '218', { now: T('10:00') });
assert.equal(r.minutes, 60);
assert.equal(times(r.todos)['629'], '14:30');
assert.equal(times(r.todos)['568'], '13:00');

// 6. Only fixed blocks follow → nothing moves.
r = shiftAfterDone(finish(plan(), 'buf'), 'buf', { now: T('16:05') });
assert.equal(r.minutes, 0);

// 7. Untimed subtask, or a todo from another day → nothing moves.
assert.equal(shiftAfterDone(finish(plan(), '258'), '258', { now: T('09:00') }).minutes, 0);
assert.equal(shiftAfterDone(finish(plan(), '192'), '192', { now: T('09:30', 28) }).minutes, 0);

// 8. Moved todos get reminded:false so their alarm fires at the new time.
r = shiftAfterDone(finish(plan().map((t) => ({ ...t, reminded: true })), '192'), '192', { now: T('09:30') });
assert.ok(r.todos.filter((t) => r.moved.includes(t.id)).every((t) => t.reminded === false));

// 9. Custom break 11:30–12:30.
r = shiftAfterDone(finish(plan(), '185'), '185', { now: T('10:30'), breakStart: '11:30', breakEnd: '12:30' });
assert.equal(times(r.todos)['568'], '10:30');
assert.equal(r.minutes, 120 - 60 + 30); // 10:30→11:30 + 12:30→13:00

console.log('all schedule tests passed');
