import { get, set, update } from './js/lib/store.js';
import { hostMatches, sitePattern } from './js/lib/focus.js';
import { refreshCalendar, getCachedCalendar } from './js/lib/calendar.js';
import { importTodos } from './js/lib/todos.js';
import { shiftAfterDone } from './js/lib/schedule.js';
import { checkForUpdate } from './js/lib/update.js';

const BLOCKED_URL = chrome.runtime.getURL('blocked.html');
const NEWTAB_URL = chrome.runtime.getURL('newtab.html');
const ICON = 'icons/icon128.png';
const SNOOZE_MIN = 10;

// ---------- lifecycle ----------

chrome.runtime.onInstalled.addListener(init);
chrome.runtime.onStartup.addListener(init);

async function init() {
  chrome.alarms.create('calendar-refresh', { periodInMinutes: 15 });
  chrome.alarms.create('update-check', { periodInMinutes: 12 * 60 });
  await queue(() => applyFocus(false));
  await runImport();
  await syncTodoAlarms();
  await syncEventAlarms();
  await announceUpdate();
}

// ---------- new version on fokus.bytara.web.id ----------

async function announceUpdate() {
  const found = await checkForUpdate();
  if (!found?.isNew) return;
  chrome.notifications.create('update', {
    type: 'basic',
    iconUrl: ICON,
    title: `Fokus App ${found.version} tersedia`,
    message: 'Klik untuk melihat cara update. To-do dan pengaturanmu tetap aman.',
    priority: 0,
  });
}

// Serialize DNR updates so overlapping storage events can't race each other.
let chain = Promise.resolve();
function queue(fn) {
  chain = chain.then(fn, fn).catch((e) => console.warn('[fokus]', e));
  return chain;
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.focus) {
    const wasActive = !!changes.focus.oldValue?.active;
    const isActive = !!changes.focus.newValue?.active;
    queue(() => applyFocus(isActive && !wasActive));
  }
  if (changes.todos) {
    syncTodoAlarms();
    const finished = newlyDone(changes.todos.oldValue, changes.todos.newValue);
    if (finished.length) queue(() => autoShift(finished));
  }
  if (changes.calendarCache || changes.settings) syncEventAlarms();
});

// Site access granted/removed (e.g. right after "Mulai fokus") → rebuild the rules.
chrome.permissions.onAdded.addListener(() => queue(() => applyFocus(false)));
chrome.permissions.onRemoved.addListener(() => queue(() => applyFocus(false)));

// ---------- focus mode / site blocking ----------

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function applyFocus(redirectOpenTabs) {
  const focus = await get('focus');
  if (focus.active && focus.endsAt && focus.endsAt <= Date.now()) {
    await endFocusSession();
    return;
  }

  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const addRules = [];
  if (focus.active) {
    for (const [i, domain] of focus.sites.entries()) {
      // Redirecting to blocked.html needs host access (asked when focus starts);
      // without it the site is still blocked, just with the browser's error page.
      const canRedirect = await chrome.permissions.contains({ origins: [sitePattern(domain)] }).catch(() => false);
      addRules.push({
        id: i + 1,
        priority: 1,
        action: canRedirect
          ? { type: 'redirect', redirect: { regexSubstitution: `${BLOCKED_URL}#\\0` } }
          : { type: 'block' },
        condition: {
          regexFilter: `^https?://([^/?#]+\\.)?${escapeRe(domain)}([:/?#].*)?$`,
          resourceTypes: ['main_frame'],
        },
      });
    }
  }
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map((r) => r.id),
    addRules,
  });

  await chrome.alarms.clear('focus-end');
  if (focus.active && focus.endsAt) chrome.alarms.create('focus-end', { when: focus.endsAt });

  if (focus.active && redirectOpenTabs) {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      try {
        if (!tab.url) continue;
        const { hostname, protocol } = new URL(tab.url);
        if (!/^https?:$/.test(protocol)) continue;
        if (focus.sites.some((d) => hostMatches(hostname, d))) {
          chrome.tabs.update(tab.id, { url: `${BLOCKED_URL}#${tab.url}` });
        }
      } catch { /* ignore odd URLs */ }
    }
  }
}

async function endFocusSession() {
  const focus = await get('focus');
  if (!focus.active) return;
  const minutes = focus.startedAt ? Math.round((Date.now() - focus.startedAt) / 60_000) : 0;
  await update('focus', (f) => ({ ...f, active: false, startedAt: null, endsAt: null }));
  chrome.notifications.create('focus-done', {
    type: 'basic',
    iconUrl: ICON,
    title: 'Sesi fokus selesai',
    message: `Kerja bagus! ${minutes} menit fokus. Situs yang diblokir sudah dibuka lagi.`,
    priority: 1,
  });
}

// ---------- todo import (import/todos.json) ----------

// One at a time, so a new tab opening during startup can't import twice.
let importChain = Promise.resolve(0);
function runImport() {
  importChain = importChain
    .then(() => importTodos({ get, set }))
    .catch((e) => { console.warn('[fokus] import', e); return 0; });
  return importChain;
}

// ---------- auto-shift the day plan when a todo is finished early ----------

function newlyDone(before = [], after = []) {
  const open = new Set(before.filter((t) => !t.done).map((t) => t.id));
  return after.filter((t) => t.done && open.has(t.id)).map((t) => t.id);
}

async function autoShift(ids) {
  const { schedule } = await get('settings');
  if (!schedule.autoShift) return;
  const opts = { breakStart: schedule.breakStart, breakEnd: schedule.breakEnd };

  for (const id of ids) {
    const result = shiftAfterDone(await get('todos'), id, { ...opts, now: Date.now() });
    if (!result.minutes) continue;
    await set('todos', result.todos);

    const first = result.todos
      .filter((t) => result.moved.includes(t.id))
      .sort((a, b) => a.remindAt - b.remindAt)[0];
    const at = new Date(first.remindAt);
    const hhmm = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
    chrome.notifications.create('todo-shift', {
      type: 'basic',
      iconUrl: ICON,
      title: `Jadwal dimajukan ${result.minutes} menit`,
      message: `Berikutnya: ${first.text} · ${hhmm}`,
      contextMessage: `${result.moved.length} tugas digeser`,
      priority: 1,
    });
  }
}

// ---------- todo reminders ----------

async function syncTodoAlarms() {
  const todos = await get('todos');
  const now = Date.now();
  const wanted = new Map();
  for (const t of todos) {
    if (t.done || t.reminded || !t.remindAt) continue;
    // Missed while the browser was closed → fire shortly; very old ones are dropped.
    if (t.remindAt < now - 24 * 3600_000) continue;
    wanted.set(`todo:${t.id}`, Math.max(t.remindAt, now + 1000));
  }
  const alarms = await chrome.alarms.getAll();
  for (const a of alarms) {
    if (a.name.startsWith('todo:') && !wanted.has(a.name)) chrome.alarms.clear(a.name);
  }
  for (const [name, when] of wanted) {
    const existing = alarms.find((a) => a.name === name);
    if (!existing || Math.abs(existing.scheduledTime - when) > 1000) chrome.alarms.create(name, { when });
  }
}

async function fireTodo(id) {
  const todos = await get('todos');
  const todo = todos.find((t) => t.id === id);
  if (!todo || todo.done || todo.reminded) return;
  await update('todos', (list) => list.map((t) => (t.id === id ? { ...t, reminded: true } : t)));
  chrome.notifications.create(`todo:${id}`, {
    type: 'basic',
    iconUrl: ICON,
    title: 'Pengingat tugas',
    message: todo.text,
    buttons: [{ title: 'Tandai selesai' }, { title: `Tunda ${SNOOZE_MIN} menit` }],
    requireInteraction: true,
    priority: 2,
  });
}

// ---------- calendar event reminders ----------

async function syncEventAlarms() {
  const settings = await get('settings');
  const cache = await getCachedCalendar();
  const alarms = await chrome.alarms.getAll();
  for (const a of alarms) if (a.name.startsWith('event:')) await chrome.alarms.clear(a.name);
  if (!settings.calendar.notify || !cache?.events) return;

  const lead = (settings.calendar.remindBefore || 0) * 60_000;
  const now = Date.now();
  for (const ev of cache.events) {
    if (ev.allDay) continue;
    const when = new Date(ev.start).getTime() - lead;
    if (when > now) chrome.alarms.create(`event:${ev.id}`, { when });
  }
}

async function fireEvent(id) {
  const cache = await getCachedCalendar();
  const ev = cache?.events?.find((e) => e.id === id);
  if (!ev) return;
  const start = new Date(ev.start);
  const mins = Math.max(0, Math.round((start - Date.now()) / 60_000));
  const hhmm = `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`;
  chrome.notifications.create(`event:${id}`, {
    type: 'basic',
    iconUrl: ICON,
    title: mins > 0 ? `Mulai ${mins} menit lagi` : 'Acara dimulai sekarang',
    message: `${ev.title} · ${hhmm}`,
    contextMessage: ev.location || ev.calendar || '',
    priority: 2,
  });
}

// ---------- alarms & notifications ----------

chrome.alarms.onAlarm.addListener(async (alarm) => {
  const name = alarm.name;
  if (name === 'focus-end') return queue(endFocusSession);
  if (name === 'update-check') return announceUpdate();
  if (name === 'calendar-refresh') {
    const settings = await get('settings');
    const c = settings.calendar;
    if (c.googleConnected || c.icsUrls.length) {
      await refreshCalendar({ interactive: false }).catch(() => {});
    }
    return;
  }
  if (name.startsWith('todo:')) return fireTodo(name.slice(5));
  if (name.startsWith('event:')) return fireEvent(name.slice(6));
});

chrome.notifications.onButtonClicked.addListener(async (notifId, index) => {
  if (!notifId.startsWith('todo:')) return;
  const id = notifId.slice(5);
  await update('todos', (list) => list.map((t) => {
    if (t.id !== id) return t;
    return index === 0
      ? { ...t, done: true, doneAt: Date.now() }
      : { ...t, remindAt: Date.now() + SNOOZE_MIN * 60_000, reminded: false };
  }));
  chrome.notifications.clear(notifId);
});

chrome.notifications.onClicked.addListener(async (notifId) => {
  chrome.notifications.clear(notifId);
  if (notifId === 'update') {
    const { updateInfo } = await chrome.storage.local.get('updateInfo');
    if (updateInfo?.url) return chrome.tabs.create({ url: updateInfo.url });
  }
  chrome.tabs.create({ url: NEWTAB_URL });
});

// Popup / pages can ask for an immediate calendar refresh or todo import.
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'todos:import') {
    runImport().then((added) => sendResponse({ added }));
    return true;
  }
  if (msg?.type === 'calendar:refresh') {
    refreshCalendar({ interactive: false }).then(sendResponse, (e) => sendResponse({ error: e.message }));
    return true;
  }
  return false;
});
