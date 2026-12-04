import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const root = process.argv[2];
const sample = [
  { key: '2026-11-27/cek', text: 'Cek email & rencana hari ini', at: '2026-11-27T08:30' },
  { key: '2026-11-27/192', text: '#192 Revisi form pendaftaran', at: '2026-11-27T08:45', url: 'https://tasks.example.com/t/192' },
  { key: '2026-11-27/258', text: '↳ #258 Validasi nomor telepon', url: 'https://tasks.example.com/t/258' },
  { key: '2026-11-27/185', text: '#185 Perbarui dependensi server', at: '2026-11-27T10:15', url: 'https://tasks.example.com/t/185' },
  { key: '2026-11-27/update', text: 'Update status tugas', at: '2026-11-27T16:30', fixed: true },
  { key: '2026-11-27/rekap', text: 'Rekap & catat progres', at: '2026-11-27T16:45', fixed: true },
  { key: '2026-11-27/599', text: '#599 Optimasi query laporan (belum terjadwal)', url: 'https://tasks.example.com/t/599' },
];
globalThis.chrome = { runtime: { getURL: (p) => 'x://' + p } };
globalThis.fetch = async () => ({ ok: true, json: async () => structuredClone(sample) });
const mem = { todos: [], importedTodoKeys: [] };
const store = { get: async (k) => structuredClone(mem[k]), set: async (k, v) => { mem[k] = v; } };
const { importTodos } = await import(pathToFileURL(root + '/js/lib/todos.js').href);
const { shiftAfterDone } = await import(pathToFileURL(root + '/js/lib/schedule.js').href);
assert.equal(await importTodos(store), 7);
assert.equal(await importTodos(store), 0, 'second import adds nothing');
const fixed = mem.todos.filter((t) => t.fixed).map((t) => t.text);
assert.deepEqual(fixed, ['Update status tugas', 'Rekap & catat progres']);
// #185 (10:15, next timed = 16:30 fixed) finished at 11:00 → nothing to pull forward but fixed blocks stay
const id185 = mem.todos.find((t) => t.text.startsWith('#185')).id;
const list = mem.todos.map((t) => (t.id === id185 ? { ...t, done: true } : t));
const r = shiftAfterDone(list, id185, { now: new Date(2026, 10, 27, 11, 0).getTime() });
assert.equal(r.minutes, 0);
// #192 finished 09:30 → #185 moves to 09:30, fixed blocks untouched
const id192 = mem.todos.find((t) => t.text.startsWith('#192')).id;
const r2 = shiftAfterDone(mem.todos.map((t) => (t.id === id192 ? { ...t, done: true } : t)), id192, { now: new Date(2026, 10, 27, 9, 30).getTime() });
const hm = (t) => new Date(t.remindAt).toTimeString().slice(0, 5);
assert.equal(hm(r2.todos.find((t) => t.text.startsWith('#185'))), '09:30');
assert.deepEqual(r2.todos.filter((t) => t.fixed).map(hm), ['16:30', '16:45']);
console.log('import + fixed tests passed');
