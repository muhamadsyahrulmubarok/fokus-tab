import { uid, addDays, pad } from './util.js';

/** "Kirim laporan @14:30" → { text: "Kirim laporan", remindAt: <next 14:30> } */
export function parseQuickReminder(raw) {
  const m = /\s@(\d{1,2})[:.](\d{2})$/.exec(raw);
  if (!m || +m[1] > 23 || +m[2] > 59) return { text: raw, remindAt: null };
  const now = new Date();
  let at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), +m[1], +m[2]);
  if (at <= now) at = addDays(at, 1);
  return { text: raw.slice(0, m.index).trim(), remindAt: at.getTime() };
}

/** Builds a todo from user input, or null when there is no text. */
export function createTodo(raw) {
  const { text, remindAt } = parseQuickReminder(raw.trim());
  if (!text) return null;
  return { id: uid(), text, done: false, createdAt: Date.now(), doneAt: null, remindAt, reminded: false };
}

const localDay = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * Todos imported before `importKey` was stored can only be recognised by
 * having a `fixed` field (createTodo never sets one). Matches one to a plan
 * key by text, and by import day when the key starts with "YYYY-MM-DD/", so
 * yesterday's "↳ #258 …" isn't mistaken for today's.
 */
function legacyKey(todo, plan, claimed) {
  for (const [key, e] of plan) {
    if (claimed.has(key) || e.text !== todo.text) continue;
    const day = /^(\d{4}-\d{2}-\d{2})\//.exec(key)?.[1];
    if (!day || day === localDay(todo.createdAt)) return key;
  }
  return null;
}

/**
 * Syncs todos with the bundled import/todos.json (e.g. a Digitask day plan).
 * Entries: { key, text, at?: "YYYY-MM-DDTHH:MM" local, url?, fixed? }. `fixed`
 * keeps the time when the plan is shifted (see schedule.js).
 *
 * The file is the source of truth for imported todos: once a key is gone from
 * it (a new day's plan replaced it), its todo is removed, done or not. Todos
 * typed in by hand are never touched. Each key is imported once, so deleting
 * an imported todo doesn't bring it back while the key stays in the file.
 * Reminders already in the past are kept as a label but won't notify.
 * Returns the number of todos added.
 */
export async function importTodos({ get, set }) {
  let entries;
  try {
    const res = await fetch(chrome.runtime.getURL('import/todos.json'), { cache: 'no-store' });
    if (!res.ok) return 0;
    entries = await res.json();
  } catch {
    return 0; // no file or invalid JSON
  }
  if (!Array.isArray(entries)) return 0;

  const plan = new Map();
  for (const e of entries) {
    const text = typeof e?.text === 'string' ? e.text.trim() : '';
    if (typeof e?.key === 'string' && e.key && text && !plan.has(e.key)) plan.set(e.key, { ...e, text });
  }
  // An empty or unusable file leaves the current list alone.
  if (!plan.size) return 0;

  const todos = await get('todos');
  const claimed = new Set();
  const kept = [];
  let changed = false;
  for (const t of todos) {
    let key = t.importKey;
    if (!key) {
      if (!('fixed' in t)) { kept.push(t); continue; } // typed in by hand
      key = legacyKey(t, plan, claimed);
      changed = true;
    }
    if (!key || !plan.has(key) || claimed.has(key)) { changed = true; continue; } // old plan
    claimed.add(key);
    kept.push(t.importKey === key ? t : { ...t, importKey: key });
  }

  // Forget keys that left the file, so the list doesn't grow day after day.
  const seen = new Set([...(await get('importedTodoKeys'))].filter((k) => plan.has(k)));
  for (const k of claimed) seen.add(k);

  const now = Date.now();
  const fresh = [];
  for (const [key, e] of plan) {
    if (seen.has(key)) continue;
    const at = e.at ? new Date(e.at).getTime() : NaN;
    const remindAt = Number.isFinite(at) ? at : null;
    fresh.push({
      id: uid(), text: e.text, done: false, createdAt: now, doneAt: null,
      remindAt, reminded: remindAt !== null && remindAt <= now,
      url: typeof e.url === 'string' && /^https?:\/\//.test(e.url) ? e.url : null,
      fixed: e.fixed === true,
      importKey: key,
    });
    seen.add(key);
  }
  if (changed || fresh.length) await set('todos', [...kept, ...fresh]);
  await set('importedTodoKeys', [...seen]);
  return fresh.length;
}
